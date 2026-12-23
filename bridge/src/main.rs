//! Groove Link: a browser cannot speak Ableton Link (UDP multicast), so this small program does it for Groove.
//! It joins the Link session of the local network and talks to the page over a WebSocket on this computer only.
//! The messages are described in README.md.

use rusty_link::{AblLink, SessionState};
use serde_json::{json, Value};
use std::io::ErrorKind;
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tungstenite::http::StatusCode;
use tungstenite::{accept_hdr, Error, Message, WebSocket};

const PORT: u16 = 17420;
/// Beats in a bar: bars line up, not just beats.
const QUANTUM: f64 = 4.0;
/// How often the state is sent when nothing changes.
const EVERY: Duration = Duration::from_millis(200);
/// How soon a change made elsewhere is noticed.
const POLL: Duration = Duration::from_millis(5);
/// The published site, and where it was before it got its own domain.
const SITES: [&str; 2] = ["https://groovebox.online", "https://sourcingdenis.github.io"];

struct Bridge {
    link: AblLink,
    /// Pages connected now. The lock also keeps read-modify-write of the session in one piece.
    pages: Mutex<usize>,
    allowed: Vec<String>,
}

impl Bridge {
    fn pages(&self) -> MutexGuard<'_, usize> {
        self.pages.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn session(&self) -> SessionState {
        let mut s = SessionState::new();
        self.link.capture_app_session_state(&mut s);
        s
    }

    fn state(&self) -> Snapshot {
        let s = self.session();
        let at = self.link.clock_micros();
        Snapshot { bpm: s.tempo(), peers: self.link.num_peers(), playing: s.is_playing(), beat: s.beat_at_time(at, QUANTUM), at }
    }

    /// The first page brings its tempo; a session that is already there keeps its own.
    fn join(&self, bpm: Option<f64>) {
        let mut pages = self.pages();
        *pages += 1;
        if *pages > 1 {
            return;
        }
        let mut s = self.session();
        let now = self.link.clock_micros();
        if let Some(bpm) = bpm {
            s.set_tempo(bpm, now);
        }
        s.set_is_playing(false, now);
        self.link.commit_app_session_state(&s);
        self.link.enable(true);
    }

    fn leave(&self) {
        let mut pages = self.pages();
        *pages -= 1;
        if *pages == 0 {
            self.link.enable(false);
        }
    }

    fn tempo(&self, bpm: f64) {
        let _one = self.pages();
        let mut s = self.session();
        s.set_tempo(bpm, self.link.clock_micros());
        self.link.commit_app_session_state(&s);
    }

    /// The page starts at `at`. Nobody else listening: the bar starts right there. Otherwise the shared bars stay
    /// where they are and the page waits for the next one. `play`: the others are asked to start too.
    fn start(&self, at: i64, play: bool) {
        let pages = self.pages();
        let mut s = self.session();
        if self.link.num_peers() == 0 && *pages == 1 {
            s.request_beat_at_time(0.0, at, QUANTUM);
        }
        if play && !s.is_playing() {
            s.set_is_playing(true, at);
        }
        self.link.commit_app_session_state(&s);
    }

    fn stop(&self) {
        let _one = self.pages();
        let mut s = self.session();
        s.set_is_playing(false, self.link.clock_micros());
        self.link.commit_app_session_state(&s);
    }
}

#[derive(Clone, Copy)]
struct Snapshot {
    bpm: f64,
    peers: u64,
    playing: bool,
    beat: f64,
    at: i64,
}

impl Snapshot {
    /// More than time passing happened since `old`.
    fn differs(&self, old: &Snapshot) -> bool {
        let expected = old.beat + (self.at - old.at) as f64 * old.bpm / 60e6;
        self.bpm != old.bpm || self.peers != old.peers || self.playing != old.playing || (self.beat - expected).abs() > 0.001
    }

    /// `ack`: the number of the page's last command this state already includes.
    fn message(&self, ack: u64) -> Message {
        let v = json!({ "t": "state", "bpm": self.bpm, "peers": self.peers, "playing": self.playing, "beat": self.beat, "at": self.at, "ack": ack });
        Message::text(v.to_string())
    }
}

/// Any site could reach a port on this computer, so only Groove may: the published site and pages served from here.
fn origin_allowed(origin: &str, extra: &[String]) -> bool {
    if SITES.contains(&origin) || extra.iter().any(|o| o == origin) {
        return true;
    }
    let Some(host) = origin.strip_prefix("http://").or_else(|| origin.strip_prefix("https://")) else { return false };
    let name = match host.rsplit_once(':') {
        Some((name, port)) if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => name,
        _ => host,
    };
    matches!(name, "localhost" | "127.0.0.1" | "[::1]")
}

fn finite(v: &Value) -> Option<f64> {
    v.as_f64().filter(|n| n.is_finite())
}

fn tempo_of(v: &Value) -> Option<f64> {
    finite(&v["bpm"]).filter(|b| (20.0..=999.0).contains(b))
}

/// Leaves the session however the connection ends.
struct Seat<'a>(&'a Bridge);
impl Drop for Seat<'_> {
    fn drop(&mut self) {
        self.0.leave();
    }
}

fn serve(bridge: &Bridge, ws: &mut WebSocket<TcpStream>) -> Result<(), Error> {
    let mut seat: Option<Seat> = None;
    let mut ack = 0;
    let mut last: Option<(Snapshot, Instant)> = None;
    loop {
        let text = match ws.read() {
            Ok(Message::Text(t)) => Some(t),
            Ok(_) => None,
            Err(Error::Io(e)) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => None,
            Err(e) => return Err(e),
        };
        // the page's clock is set by this answer: read the time before anything else
        let now = bridge.link.clock_micros();
        if let Some(v) = text.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            match v["t"].as_str() {
                Some("ping") => ws.send(Message::text(json!({ "t": "pong", "c": v["c"], "at": now }).to_string()))?,
                Some("hello") if seat.is_none() => {
                    bridge.join(tempo_of(&v));
                    seat = Some(Seat(bridge));
                }
                Some(cmd @ ("tempo" | "start" | "stop")) if seat.is_some() => {
                    match cmd {
                        "tempo" => {
                            if let Some(bpm) = tempo_of(&v) {
                                bridge.tempo(bpm);
                            }
                        }
                        "start" => {
                            // never far from now, whatever the page's clock says
                            let at = finite(&v["at"]).map_or(now, |a| a as i64).clamp(now, now + 1_000_000);
                            bridge.start(at, v["play"] == true);
                        }
                        _ => bridge.stop(),
                    }
                    // answered at once, with the state it led to
                    ack = v["n"].as_u64().unwrap_or(ack);
                    last = None;
                }
                _ => {}
            }
        }
        if seat.is_some() {
            let s = bridge.state();
            if last.as_ref().is_none_or(|(old, when)| when.elapsed() >= EVERY || s.differs(old)) {
                ws.send(s.message(ack))?;
                last = Some((s, Instant::now()));
            }
        }
    }
}

// the error is a whole HTTP response because tungstenite's callback says so
#[allow(clippy::result_large_err)]
fn client(bridge: &Bridge, stream: TcpStream) -> Result<(), Error> {
    stream.set_nodelay(true)?;
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;
    let check = |req: &Request, res: Response| -> Result<Response, ErrorResponse> {
        // no Origin: not a web page but a program on this computer, which can use Link by itself anyway
        let ok = req.headers().get("origin").is_none_or(|o| o.to_str().is_ok_and(|o| origin_allowed(o, &bridge.allowed)));
        if ok {
            return Ok(res);
        }
        println!("Refused a page that is not Groove: {:?}", req.headers().get("origin"));
        let mut no = ErrorResponse::new(None);
        *no.status_mut() = StatusCode::FORBIDDEN;
        Err(no)
    };
    let Ok(mut ws) = accept_hdr(stream, check) else { return Ok(()) };
    ws.get_ref().set_read_timeout(Some(POLL))?;
    println!("Groove connected");
    let end = serve(bridge, &mut ws);
    println!("Groove disconnected");
    end
}

const USAGE: &str = "groove-link [--port N] [--allow ORIGIN]...

  --port N        port to listen on (17420; Groove expects that one)
  --allow ORIGIN  one more page that may connect, e.g. https://groove.example.com";

fn options() -> Result<(u16, Vec<String>), String> {
    let mut port = PORT;
    let mut allowed = Vec::new();
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--port" => port = args.next().and_then(|p| p.parse().ok()).ok_or("--port needs a number")?,
            "--allow" => allowed.push(args.next().ok_or("--allow needs an address")?.trim_end_matches('/').to_string()),
            _ => return Err(USAGE.into()),
        }
    }
    Ok((port, allowed))
}

fn run() -> Result<(), String> {
    let (port, allowed) = options()?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))
        .map_err(|e| format!("Port {port} is not free ({e}). Is Groove Link already running?"))?;
    let link = AblLink::new(120.0);
    link.enable_start_stop_sync(true);
    let bridge = Arc::new(Bridge { link, pages: Mutex::new(0), allowed });
    println!("Groove Link is running. In Groove: Settings > Ableton Link > Connect. Close this window to stop.");
    for stream in listener.incoming().flatten() {
        let bridge = bridge.clone();
        std::thread::spawn(move || {
            let _ = client(&bridge, stream);
        });
    }
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        // started with a double click on Windows, the window would vanish with the message
        if cfg!(windows) {
            let _ = std::io::stdin().read_line(&mut String::new());
        }
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_groove_may_connect() {
        let extra = ["https://groove.example.com".to_string()];
        for ok in [SITES[0], SITES[1], "http://localhost:5173", "http://127.0.0.1:4173", "http://[::1]:5173", "http://localhost", "https://groove.example.com"] {
            assert!(origin_allowed(ok, &extra), "{ok}");
        }
        for no in ["https://evil.com", "http://groovebox.online", "https://groovebox.online.evil.com", "https://sourcingdenis.github.io.evil.com", "http://localhost.evil.com", "http://localhost:80.evil.com", "http://evil.com:5173", "null", ""] {
            assert!(!origin_allowed(no, &extra), "{no}");
        }
    }

    #[test]
    fn time_passing_is_not_a_change() {
        let a = Snapshot { bpm: 120.0, peers: 1, playing: false, beat: 10.0, at: 0 };
        assert!(!Snapshot { beat: 11.0, at: 500_000, ..a }.differs(&a));
        assert!(Snapshot { beat: 11.5, at: 500_000, ..a }.differs(&a));
        assert!(Snapshot { playing: true, ..a }.differs(&a));
    }

    #[test]
    fn nonsense_tempos_are_refused() {
        assert_eq!(tempo_of(&json!({ "bpm": 123.4 })), Some(123.4));
        for v in [json!({ "bpm": 0 }), json!({ "bpm": 5000 }), json!({ "bpm": "120" }), json!({})] {
            assert_eq!(tempo_of(&v), None);
        }
    }
}
