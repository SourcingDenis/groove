//! Groove Link: what a browser cannot do for Groove, this small program does.
//! - A browser cannot speak Ableton Link (UDP multicast): the program joins the Link session of the local network and talks to
//!   Groove over a WebSocket on this computer only.
//! - On a Mac it is also a controller for Live: it serves a page to a phone on the same network and passes what is played on it
//!   to a MIDI port of its own (`pad.rs`, `midi.rs`), and shows Live's clips with the help of a script in Live (`live.rs`).
//! - Into the same port it plays Groove's own notes, sent ahead of time over the WebSocket (`play.rs`).
//!
//! The messages are described in README.md.

mod live;
mod midi;
mod pad;
mod play;

use midi::{How, Midi};
use play::Player;
use rusty_link::{AblLink, SessionState};
use serde_json::{json, Value};
use std::io::ErrorKind;
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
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
    /// plays Groove's notes; None without a MIDI port
    player: Option<Arc<Player>>,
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

    /// `ack`: the number of the page's last command this state already includes. `midi`: where Groove's notes go, if anywhere.
    fn message(&self, ack: u64, midi: Option<How>) -> Message {
        let v = json!({ "t": "state", "bpm": self.bpm, "peers": self.peers, "playing": self.playing, "beat": self.beat, "at": self.at, "ack": ack, "midi": midi.map(How::name) });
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

/// Lets go of what a page was playing however the connection ends.
struct Quiet<'a>(&'a Player, u64);
impl Drop for Quiet<'_> {
    fn drop(&mut self) {
        self.0.quiet(self.1);
    }
}

fn serve(bridge: &Bridge, ws: &mut WebSocket<TcpStream>) -> Result<(), Error> {
    static PAGES: AtomicU64 = AtomicU64::new(1);
    let page = PAGES.fetch_add(1, Ordering::Relaxed);
    let notes = bridge.player.as_deref().map(|p| Quiet(p, page));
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
                Some("note" | "off") if seat.is_some() => {
                    if let Some(Quiet(player, _)) = notes {
                        player.take(page, &v, now);
                    }
                }
                Some("quiet") if seat.is_some() => {
                    if let Some(Quiet(player, _)) = notes {
                        player.quiet(page);
                    }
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
                ws.send(s.message(ack, bridge.player.as_ref().map(|p| p.how())))?;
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

const USAGE: &str = "groove-link [--port N] [--allow ORIGIN]... [--pad-port N] [--iac | --print-midi] [--no-pad] [--no-open]

  --port N        port Groove connects to on this computer (17420; Groove expects that one)
  --allow ORIGIN  one more page that may connect, e.g. https://groove.example.com

Into Live (a Mac), from Groove and from a phone:
  --iac           send into the IAC bus of macOS, for a Live that does not list the “Groove” port
  --print-midi    print the notes instead of sending them, to try it anywhere

The controller for Live on a phone:
  --pad-port N    port the phone connects to (17421)
  --no-pad        no controller; Groove's notes still go to Live
  --no-open       do not open the page with the code
  --user-library DIR
                  Live's User Library, if it is not in Music/Ableton (for the script that shows Live's clips)";

/// Where the notes go.
#[derive(Debug, PartialEq, Eq)]
enum Output {
    Port,
    Iac,
    Print,
}

#[derive(Debug)]
struct Options {
    port: u16,
    allowed: Vec<String>,
    pad_port: u16,
    /// None: nothing to play into
    output: Option<Output>,
    /// the phone's controller
    pad: bool,
    open: bool,
    library: Option<PathBuf>,
}

fn options(mut args: impl Iterator<Item = String>) -> Result<Options, String> {
    // only a Mac gets a port Live can see
    let output = cfg!(target_os = "macos").then_some(Output::Port);
    let mut o = Options { port: PORT, allowed: Vec::new(), pad_port: pad::PORT, output, pad: true, open: true, library: live::user_library() };
    let number = |v: Option<String>, name: &str| v.and_then(|p| p.parse().ok()).ok_or(format!("{name} needs a number"));
    while let Some(a) = args.next() {
        match a.as_str() {
            "--port" => o.port = number(args.next(), "--port")?,
            "--allow" => o.allowed.push(args.next().ok_or("--allow needs an address")?.trim_end_matches('/').to_string()),
            "--pad-port" => o.pad_port = number(args.next(), "--pad-port")?,
            "--iac" => o.output = Some(Output::Iac),
            "--print-midi" => o.output = Some(Output::Print),
            "--no-pad" => o.pad = false,
            "--no-open" => o.open = false,
            "--user-library" => o.library = Some(args.next().ok_or("--user-library needs a folder")?.into()),
            _ => return Err(USAGE.into()),
        }
    }
    Ok(o)
}

/// The MIDI that goes to Live.
fn output_of(output: Output) -> Result<Midi, String> {
    Ok(match output {
        Output::Port => midi::port("Groove")?,
        Output::Iac => midi::iac()?,
        Output::Print => Midi::printer(),
    })
}

/// The controller beside the Link bridge. Its failing leaves Link working.
fn controller(bridge: Arc<Bridge>, midi: Arc<Midi>, port: u16, open: bool, library: Option<PathBuf>) -> Result<(), String> {
    let listener = pad::listen(port).map_err(|e| format!("port {port} is not free ({e})"))?;
    let key = pad::secret(pad::key_file().as_deref())?;
    // Live's clips come from a script inside Live; without its port the rest of the controller still plays
    let clips = Arc::new(live::Live::default());
    match live::listen(live::PORT) {
        Ok(listener) => {
            let clips = clips.clone();
            std::thread::spawn(move || live::serve(clips, listener));
        }
        Err(e) => println!("No clips from Live: port {} is not free ({e})", live::PORT),
    }
    let pad = Arc::new(pad::Pad::new(bridge, midi, key, port, clips, library));
    println!("Controller for Live on a phone: scan the code at http://localhost:{port}/ or open {}", pad.url());
    std::thread::spawn(move || pad::serve(pad, listener));
    if open && cfg!(target_os = "macos") {
        let _ = std::process::Command::new("open").arg(format!("http://localhost:{port}/")).status();
    }
    Ok(())
}

fn run() -> Result<(), String> {
    let Options { port, allowed, pad_port, output, pad, open, library } = options(std::env::args().skip(1))?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))
        .map_err(|e| format!("Port {port} is not free ({e}). Is Groove Link already running?"))?;
    let link = AblLink::new(120.0);
    link.enable_start_stop_sync(true);
    let midi = output.map(output_of).transpose().unwrap_or_else(|e| {
        println!("Nothing goes to Live: {e}");
        None
    });
    let midi = midi.map(Arc::new);
    let player = midi.clone().map(|m| {
        let player = Arc::new(Player::new(m));
        let run = player.clone();
        std::thread::spawn(move || run.run());
        player
    });
    let bridge = Arc::new(Bridge { link, pages: Mutex::new(0), allowed, player });
    println!("Groove Link is running. In Groove: Settings > Ableton Link > Connect. Close this window to stop.");
    if let Some(midi) = midi.filter(|_| pad) {
        if let Err(e) = controller(bridge.clone(), midi, pad_port, open, library) {
            println!("No controller for Live: {e}");
        }
    }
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
    fn the_controller_is_chosen_by_flags() {
        let parse = |args: &[&str]| options(args.iter().map(|a| a.to_string()));
        assert_eq!(parse(&["--print-midi", "--pad-port", "5000"]).unwrap().pad_port, 5000);
        assert_eq!(parse(&["--print-midi"]).unwrap().output, Some(Output::Print));
        assert_eq!(parse(&["--iac", "--no-open"]).unwrap().output, Some(Output::Iac));
        let no_pad = parse(&["--no-pad", "--print-midi"]).unwrap();
        assert!(!no_pad.pad);
        assert_eq!(no_pad.output, Some(Output::Print));
        assert_eq!(parse(&["--user-library", "/x"]).unwrap().library, Some("/x".into()));
        assert_eq!(parse(&[]).unwrap().output.is_some(), cfg!(target_os = "macos"));
        assert!(parse(&["--pad-port"]).is_err());
        assert!(parse(&["--nonsense"]).is_err());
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
