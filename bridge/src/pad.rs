//! The controller: a page for a phone on the same network. The phone gets the page from here; what is played on it goes to
//! Live through the MIDI port, tempo, start and stop go to the Link session, and Live's clips come from the script in Live
//! (`live.rs`). The messages are described in README.md.
//!
//! Anybody on the network can reach this port. So playing needs the secret that is part of the address the computer's page
//! shows, and that page, which holds the secret, is shown to this computer only.

use crate::live::{self, Live, Seen};
use crate::midi::Midi;
use crate::{tempo_of, Bridge, Seat, Snapshot, EVERY, POLL};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs;
use std::io::{Cursor, ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, TcpListener, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tungstenite::{Error, Message, WebSocket};

const PAGE: &str = include_str!(concat!(env!("OUT_DIR"), "/pad.html"));
pub const PORT: u16 = 17421;
/// Held notes are let go after this long without a word from the phone, which says something every second.
const QUIET: Duration = Duration::from_secs(3);
/// A phone that has not spoken for this long is gone.
const GONE: Duration = Duration::from_secs(20);
const HEAD_LIMIT: usize = 16 * 1024;

pub struct Pad {
    bridge: Arc<Bridge>,
    midi: Arc<Midi>,
    key: String,
    port: u16,
    /// the computer's name on the network, `something.local`
    host: Option<String>,
    phones: AtomicUsize,
    live: Arc<Live>,
    /// Live's User Library, where its script goes
    library: Option<PathBuf>,
}

impl Pad {
    pub fn new(bridge: Arc<Bridge>, midi: Arc<Midi>, key: String, port: u16, live: Arc<Live>, library: Option<PathBuf>) -> Self {
        Pad { bridge, midi, key, port, host: local_name(), phones: AtomicUsize::new(0), live, library }
    }

    fn address(&self, host: &str) -> String {
        format!("http://{host}:{}/pad?k={}", self.port, self.key)
    }

    /// The address for the phone: by the computer's name, which stays when the network changes, else by number.
    pub fn url(&self) -> String {
        let host = self.host.clone().or_else(|| lan_ip().map(|ip| ip.to_string())).unwrap_or_else(|| "localhost".into());
        self.address(&host)
    }

    /// What the computer's page shows.
    fn status(&self) -> String {
        let way = |host: Option<String>| {
            host.map(|h| {
                let url = self.address(&h);
                json!({ "url": url, "qr": qr(&url) })
            })
        };
        // the program is on Link only while a phone or Groove is: before that there is nothing to tell
        let joined = *self.bridge.pages() > 0;
        let link = joined.then(|| self.bridge.state()).map(|s| json!({ "bpm": s.bpm, "peers": s.peers, "playing": s.playing }));
        let library = self.library.as_deref();
        json!({
            "midi": self.midi.how.name(),
            "live": {
                "on": self.live.is_on(),
                "script": library.map_or("nolibrary", live::script_state),
                "folder": library.map(|l| live::script_folder(l).display().to_string()),
            },
            "phones": self.phones.load(Ordering::Relaxed),
            "name": way(self.host.clone()),
            "ip": way(lan_ip().map(|ip| ip.to_string())),
            "link": link,
        })
        .to_string()
    }
}

fn local_name() -> Option<String> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let out = std::process::Command::new("scutil").args(["--get", "LocalHostName"]).output().ok()?;
    let name = String::from_utf8(out.stdout).ok()?;
    let name = name.trim();
    (out.status.success() && !name.is_empty()).then(|| format!("{name}.local"))
}

fn lan_ip() -> Option<IpAddr> {
    // nothing is sent: connecting a UDP socket only picks the way out, and with it our own address on that network
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
    let ip = socket.local_addr().ok()?.ip();
    (!ip.is_loopback() && !ip.is_unspecified()).then_some(ip)
}

fn qr(text: &str) -> String {
    use qrcode::render::svg;
    qrcode::QrCode::new(text.as_bytes())
        .map(|code| code.render::<svg::Color>().min_dimensions(232, 232).dark_color(svg::Color("#000000")).light_color(svg::Color("#ffffff")).build())
        .unwrap_or_default()
}

// --- the secret ---

fn is_key(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Where the secret is kept, so that an icon on a phone's Home Screen keeps working after the program starts again.
pub fn key_file() -> Option<PathBuf> {
    let dir = |var: &str| std::env::var_os(var).filter(|v| !v.is_empty()).map(PathBuf::from);
    let base = if cfg!(target_os = "macos") {
        dir("HOME")?.join("Library/Application Support/Groove Link")
    } else if cfg!(windows) {
        dir("APPDATA")?.join("Groove Link")
    } else {
        dir("XDG_CONFIG_HOME").or_else(|| Some(dir("HOME")?.join(".config")))?.join("groove-link")
    };
    Some(base.join("pad-key"))
}

fn keep(path: &Path, key: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)?.write_all(key.as_bytes())
}

/// The secret of the last run, or a new one.
pub fn secret(path: Option<&Path>) -> Result<String, String> {
    if let Some(old) = path.and_then(|p| fs::read_to_string(p).ok()) {
        if is_key(old.trim()) {
            return Ok(old.trim().to_string());
        }
    }
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| format!("No random numbers from the system: {e}"))?;
    let key: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    if let Some(path) = path {
        if let Err(e) = keep(path, &key) {
            println!("The controller's address will be new next time: {e}");
        }
    }
    Ok(key)
}

// --- requests ---

struct Head {
    method: String,
    path: String,
    query: String,
    /// names in lower case
    headers: Vec<(String, String)>,
    /// every byte read, for the WebSocket handshake to read again
    raw: Vec<u8>,
}

impl Head {
    fn parse(raw: Vec<u8>) -> Option<Head> {
        let text = std::str::from_utf8(&raw[..raw.windows(4).position(|w| w == b"\r\n\r\n")?]).ok()?;
        let mut lines = text.split("\r\n");
        let mut first = lines.next()?.split(' ');
        let (method, target) = (first.next()?.to_string(), first.next()?);
        let (path, query) = target.split_once('?').unwrap_or((target, ""));
        let headers = lines.filter_map(|l| l.split_once(':')).map(|(n, v)| (n.trim().to_ascii_lowercase(), v.trim().to_string())).collect();
        Some(Head { method, path: path.to_string(), query: query.to_string(), headers, raw })
    }

    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(n, _)| n == name).map(|(_, v)| v.as_str())
    }

    fn param(&self, name: &str) -> Option<&str> {
        self.query.split('&').filter_map(|p| p.split_once('=')).find(|(n, _)| *n == name).map(|(_, v)| v)
    }
}

fn read_head(stream: &mut TcpStream) -> std::io::Result<Option<Head>> {
    let started = Instant::now();
    let mut raw = Vec::new();
    let mut chunk = [0u8; 1024];
    while raw.len() < HEAD_LIMIT && started.elapsed() < Duration::from_secs(10) {
        let n = stream.read(&mut chunk)?;
        if n == 0 {
            break;
        }
        raw.extend_from_slice(&chunk[..n]);
        if raw.windows(4).any(|w| w == b"\r\n\r\n") {
            return Ok(Head::parse(raw));
        }
    }
    Ok(None)
}

#[derive(Debug, PartialEq, Eq)]
enum Route {
    Page,
    Alive,
    Status,
    Install,
    Socket,
    Forbidden,
    NotFound,
}

/// Who gets what. `from_here`: the request comes from this computer.
fn route(head: &Head, from_here: bool, key: &str, port: u16) -> Route {
    let keyed = head.param("k") == Some(key);
    let host = head.header("host").unwrap_or("");
    // this computer, asked by its own name: not a site that points its name at it
    let at_home = from_here && ["localhost", "127.0.0.1", "[::1]"].iter().any(|h| host == format!("{h}:{port}"));
    if head.method == "POST" {
        // pressed on our own page: another site's request carries its own Origin
        let pressed = head.header("origin") == Some(format!("http://{host}").as_str());
        return match head.path.as_str() {
            "/install" if at_home && pressed => Route::Install,
            "/install" => Route::Forbidden,
            _ => Route::NotFound,
        };
    }
    if head.method != "GET" {
        return Route::NotFound;
    }
    match head.path.as_str() {
        // the page holds no secret: without one in its address it can't play
        "/" | "/pad" => Route::Page,
        "/alive" if keyed => Route::Alive,
        "/alive" => Route::Forbidden,
        "/status" if at_home => Route::Status,
        "/status" => Route::Forbidden,
        "/ws" => {
            let upgrade = head.header("upgrade").is_some_and(|u| u.eq_ignore_ascii_case("websocket"));
            // the controller's own page only: another site open on the phone does not get to play
            let own = head.header("origin").is_none_or(|o| o == format!("http://{host}"));
            if upgrade && keyed && own {
                Route::Socket
            } else {
                Route::Forbidden
            }
        }
        _ => Route::NotFound,
    }
}

fn reply(stream: &mut TcpStream, status: &str, kind: &str, body: &[u8]) -> std::io::Result<()> {
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n",
        body.len()
    )?;
    stream.write_all(body)
}

/// A connection whose first bytes were already read.
struct Rewind {
    head: Cursor<Vec<u8>>,
    stream: TcpStream,
}

impl Read for Rewind {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        match self.head.read(buf)? {
            0 => self.stream.read(buf),
            n => Ok(n),
        }
    }
}

impl Write for Rewind {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.stream.write(buf)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.stream.flush()
    }
}

// --- playing ---

/// The bytes of a note or a control change. Anything else, or a number out of range, is nothing: only notes and knobs go to Live.
fn midi_of(v: &Value) -> Option<[u8; 3]> {
    let number = |name: &str, limit: u64| v[name].as_u64().filter(|&x| x < limit).map(|x| x as u8);
    let (ch, n, val) = (number("ch", 16)?, number("n", 128)?, number("v", 128)?);
    match v["t"].as_str()? {
        "note" if val > 0 => Some([0x90 | ch, n, val]),
        "note" => Some([0x80 | ch, n, 0]),
        "cc" => Some([0xB0 | ch, n, val]),
        _ => None,
    }
}

/// What a phone holds down. Whatever it holds when it goes, falls silent.
struct Hands<'a> {
    midi: &'a Midi,
    on: BTreeSet<(u8, u8)>,
}

impl<'a> Hands<'a> {
    fn new(midi: &'a Midi) -> Self {
        Hands { midi, on: BTreeSet::new() }
    }

    fn play(&mut self, message: [u8; 3]) {
        let note = (message[0] & 0x0F, message[1]);
        match message[0] & 0xF0 {
            0x90 => {
                self.on.insert(note);
            }
            0x80 => {
                self.on.remove(&note);
            }
            _ => {}
        }
        self.midi.send(message);
    }

    fn let_go(&mut self) {
        for (ch, n) in std::mem::take(&mut self.on) {
            self.midi.send([0x80 | ch, n, 0]);
        }
    }
}

impl Drop for Hands<'_> {
    fn drop(&mut self) {
        self.let_go();
    }
}

/// Counts a phone for as long as it is on.
struct Here<'a>(&'a AtomicUsize);
impl<'a> Here<'a> {
    fn new(count: &'a AtomicUsize) -> Self {
        count.fetch_add(1, Ordering::Relaxed);
        Here(count)
    }
}
impl Drop for Here<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

fn play(pad: &Pad, ws: &mut WebSocket<Rewind>) -> Result<(), Error> {
    // the phone brings no tempo of its own: it follows the session's
    pad.bridge.join(None);
    let _seat = Seat(&pad.bridge);
    let _here = Here::new(&pad.phones);
    let mut hands = Hands::new(&pad.midi);
    let mut heard = Instant::now();
    let mut last: Option<(Snapshot, Instant)> = None;
    let mut seen = Seen::default();
    loop {
        let text = match ws.read() {
            Ok(Message::Text(t)) => Some(t),
            Ok(_) => None,
            Err(Error::Io(e)) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => None,
            Err(e) => return Err(e),
        };
        let now = pad.bridge.link.clock_micros();
        if let Some(v) = text.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            heard = Instant::now();
            match v["t"].as_str() {
                Some("ping") => ws.send(Message::text(json!({ "t": "pong", "c": v["c"], "at": now }).to_string()))?,
                Some("note" | "cc") => {
                    if let Some(message) = midi_of(&v) {
                        hands.play(message);
                    }
                }
                Some("live") => pad.live.ask(&v),
                Some(cmd @ ("start" | "stop" | "tempo")) => {
                    match cmd {
                        "start" => pad.bridge.start(now, true),
                        "stop" => pad.bridge.stop(),
                        _ => {
                            if let Some(bpm) = tempo_of(&v) {
                                pad.bridge.tempo(bpm);
                            }
                        }
                    }
                    last = None;
                }
                _ => {}
            }
        }
        if heard.elapsed() > QUIET {
            hands.let_go();
        }
        if heard.elapsed() > GONE {
            return Ok(());
        }
        let s = pad.bridge.state();
        if last.as_ref().is_none_or(|(old, when)| when.elapsed() >= EVERY || s.differs(old)) {
            ws.send(s.message(0, None))?;
            last = Some((s, Instant::now()));
        }
        let news = pad.live.news(&mut seen);
        if !news.is_empty() {
            // alone on Link, the program takes Live's tempo: a Live that turns Link on later then keeps its own
            if let Some(bpm) = pad.live.tempo() {
                if pad.bridge.link.num_peers() == 0 && (pad.bridge.state().bpm - bpm).abs() > 0.01 {
                    pad.bridge.tempo(bpm);
                }
            }
            for text in news {
                ws.send(Message::Text(text))?;
            }
        }
    }
}

fn handle(pad: &Pad, mut stream: TcpStream) -> std::io::Result<()> {
    stream.set_nodelay(true)?;
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;
    let from_here = stream.peer_addr()?.ip().to_canonical().is_loopback();
    let Some(head) = read_head(&mut stream)? else { return Ok(()) };
    let text = "text/plain; charset=utf-8";
    match route(&head, from_here, &pad.key, pad.port) {
        Route::Page => reply(&mut stream, "200 OK", "text/html; charset=utf-8", PAGE.as_bytes()),
        Route::Alive => reply(&mut stream, "204 No Content", text, b""),
        Route::Status => reply(&mut stream, "200 OK", "application/json", pad.status().as_bytes()),
        Route::Install => match pad.library.as_deref().ok_or_else(|| "This computer has no home folder".to_string()).and_then(live::install) {
            Ok(()) => reply(&mut stream, "200 OK", "application/json", b"{}"),
            Err(e) => reply(&mut stream, "409 Conflict", "application/json", json!({ "error": e }).to_string().as_bytes()),
        },
        Route::Forbidden => reply(&mut stream, "403 Forbidden", text, b"Scan the code on the computer."),
        Route::NotFound => reply(&mut stream, "404 Not Found", text, b"Nothing here."),
        Route::Socket => {
            let Ok(mut ws) = tungstenite::accept(Rewind { head: Cursor::new(head.raw), stream }) else { return Ok(()) };
            ws.get_ref().stream.set_read_timeout(Some(POLL))?;
            println!("A phone is on");
            let _ = play(pad, &mut ws);
            println!("A phone is gone");
            Ok(())
        }
    }
}

/// Every network the computer is on: `[::]` takes IPv4 as well on macOS and Linux.
pub fn listen(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind((Ipv6Addr::UNSPECIFIED, port)).or_else(|_| TcpListener::bind((Ipv4Addr::UNSPECIFIED, port)))
}

pub fn serve(pad: Arc<Pad>, listener: TcpListener) {
    for stream in listener.incoming().flatten() {
        let pad = pad.clone();
        std::thread::spawn(move || {
            let _ = handle(&pad, stream);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::midi::How;
    use std::sync::Mutex;

    const KEY: &str = "00112233445566778899aabbccddeeff";

    fn head(request: &str) -> Head {
        Head::parse(format!("{request}\r\n\r\n").into_bytes()).unwrap()
    }

    #[test]
    fn the_secret_is_only_for_this_computer() {
        let asked = head("GET /status HTTP/1.1\r\nHost: localhost:17421");
        assert_eq!(route(&asked, true, KEY, 17421), Route::Status);
        assert_eq!(route(&asked, false, KEY, 17421), Route::Forbidden);
        // a site that points its own name at 127.0.0.1
        let rebound = head("GET /status HTTP/1.1\r\nHost: evil.example:17421");
        assert_eq!(route(&rebound, true, KEY, 17421), Route::Forbidden);
    }

    #[test]
    fn only_the_computers_own_page_installs_the_script() {
        let press = |host: &str, origin: &str| head(&format!("POST /install HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}"));
        let own = press("localhost:17421", "http://localhost:17421");
        assert_eq!(route(&own, true, KEY, 17421), Route::Install);
        assert_eq!(route(&own, false, KEY, 17421), Route::Forbidden);
        // another site's page on this computer, and one that points its name here
        assert_eq!(route(&press("localhost:17421", "https://evil.example"), true, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&press("evil.example:17421", "http://evil.example:17421"), true, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&head("POST /install HTTP/1.1\r\nHost: localhost:17421"), true, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&head("PUT /install HTTP/1.1\r\nHost: localhost:17421"), true, KEY, 17421), Route::NotFound);
    }

    #[test]
    fn only_a_phone_with_the_address_may_play() {
        let ask = |target: &str, origin: &str| {
            head(&format!("GET {target} HTTP/1.1\r\nHost: mac.local:17421\r\nUpgrade: websocket\r\nOrigin: {origin}"))
        };
        let own = "http://mac.local:17421";
        assert_eq!(route(&ask(&format!("/ws?k={KEY}"), own), false, KEY, 17421), Route::Socket);
        assert_eq!(route(&ask("/ws?k=wrong", own), false, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&ask("/ws", own), false, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&ask(&format!("/ws?k={KEY}"), "https://evil.example"), false, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&ask(&format!("/alive?k={KEY}"), own), false, KEY, 17421), Route::Alive);
        assert_eq!(route(&ask("/alive?k=old", own), false, KEY, 17421), Route::Forbidden);
        assert_eq!(route(&ask("/pad", own), false, KEY, 17421), Route::Page);
        assert_eq!(route(&ask("/../etc/passwd", own), false, KEY, 17421), Route::NotFound);
    }

    #[test]
    fn only_notes_and_knobs_go_to_live() {
        assert_eq!(midi_of(&json!({ "t": "note", "ch": 9, "n": 36, "v": 100 })), Some([0x99, 36, 100]));
        assert_eq!(midi_of(&json!({ "t": "note", "ch": 0, "n": 60, "v": 0 })), Some([0x80, 60, 0]));
        assert_eq!(midi_of(&json!({ "t": "cc", "ch": 15, "n": 20, "v": 0 })), Some([0xBF, 20, 0]));
        for no in [
            json!({ "t": "note", "ch": 16, "n": 36, "v": 100 }),
            json!({ "t": "note", "ch": 0, "n": 128, "v": 100 }),
            json!({ "t": "cc", "ch": 0, "n": 1, "v": 200 }),
            json!({ "t": "sysex", "ch": 0, "n": 1, "v": 1 }),
            json!({ "t": "note", "ch": -1, "n": 36, "v": 100 }),
            json!({ "t": "note" }),
        ] {
            assert_eq!(midi_of(&no), None, "{no}");
        }
    }

    fn collect() -> (Midi, Arc<Mutex<Vec<Vec<u8>>>>) {
        let got = Arc::new(Mutex::new(Vec::new()));
        let into = got.clone();
        (Midi::new(How::Print, move |m| into.lock().unwrap().push(m.to_vec())), got)
    }

    #[test]
    fn what_is_held_falls_silent() {
        let (midi, got) = collect();
        {
            let mut hands = Hands::new(&midi);
            hands.play([0x99, 36, 100]);
            hands.play([0x90, 60, 90]);
            hands.play([0x80, 60, 0]);
            hands.play([0xBF, 20, 5]);
        }
        assert_eq!(*got.lock().unwrap(), vec![vec![0x99, 36, 100], vec![0x90, 60, 90], vec![0x80, 60, 0], vec![0xBF, 20, 5], vec![0x89, 36, 0]]);
    }

    #[test]
    fn the_secret_is_kept() {
        let dir = std::env::temp_dir().join(format!("groove-link-test-{}", std::process::id()));
        let path = dir.join("pad-key");
        let first = secret(Some(&path)).unwrap();
        assert!(is_key(&first));
        assert_eq!(secret(Some(&path)).unwrap(), first);
        fs::write(&path, "nonsense").unwrap();
        assert_ne!(secret(Some(&path)).unwrap(), "nonsense");
        fs::remove_dir_all(&dir).unwrap();
    }

    /// The whole way: a socket like the phone's, and what reaches the MIDI port.
    #[test]
    fn a_phone_plays_and_leaves() {
        let (midi, got) = collect();
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let link = rusty_link::AblLink::new(120.0);
        let bridge = Arc::new(Bridge { link, pages: Mutex::new(0), allowed: Vec::new(), player: None });
        let pad = Arc::new(Pad::new(bridge, Arc::new(midi), KEY.into(), port, Arc::default(), None));
        let served = pad.clone();
        std::thread::spawn(move || serve(served, listener));

        let stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let (mut phone, _) = tungstenite::client(format!("ws://127.0.0.1:{port}/ws?k={KEY}"), stream).unwrap();
        phone.send(Message::text(json!({ "t": "note", "ch": 9, "n": 36, "v": 100 }).to_string())).unwrap();
        phone.send(Message::text(json!({ "t": "ping", "c": 1 }).to_string())).unwrap();
        loop {
            let Message::Text(t) = phone.read().unwrap() else { continue };
            if t.contains("\"pong\"") {
                break;
            }
        }
        assert_eq!(pad.phones.load(Ordering::Relaxed), 1);
        // the phone goes with the pad still held
        drop(phone);
        let asked = Instant::now();
        while got.lock().unwrap().len() < 2 {
            assert!(asked.elapsed() < Duration::from_secs(5), "the note is still held");
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(*got.lock().unwrap(), vec![vec![0x99, 36, 100], vec![0x89, 36, 0]]);
    }
}
