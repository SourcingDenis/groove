//! Live's clips on the phone. The remote script in `live/Groove` runs inside Live and connects here, on this computer only,
//! one JSON message a line. The program keeps the last picture of the set for phones and passes on what they ask, checked
//! field by field. It also puts the script into Live's User Library when the person presses the button for it.

use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tungstenite::Utf8Bytes;

pub const PORT: u16 = 17422;
/// A set of 32 tracks and 64 scenes comes to some 200 KB.
const LINE_LIMIT: u64 = 4 << 20;

// --- the script's line ---

#[derive(Default)]
struct State {
    /// the script's line, and which connection it is
    script: Option<(u64, TcpStream)>,
    connections: u64,
    /// every change gets the next number, so a phone knows what it has not had
    changes: u64,
    /// when the script came or went
    line: u64,
    set: Option<(u64, Utf8Bytes)>,
    now: Option<(u64, Utf8Bytes)>,
    /// Live's tempo, as its script last told it
    tempo: Option<f64>,
}

impl State {
    fn next(&mut self) -> u64 {
        self.changes += 1;
        self.changes
    }
}

/// What a phone has had.
#[derive(Default)]
pub struct Seen {
    line: u64,
    set: u64,
    now: u64,
}

#[derive(Default)]
pub struct Live {
    state: Mutex<State>,
}

impl Live {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn is_on(&self) -> bool {
        self.lock().script.is_some()
    }

    pub fn tempo(&self) -> Option<f64> {
        self.lock().tempo
    }

    /// What a phone has not had yet: whether Live is there, then the set, then what plays.
    pub fn news(&self, seen: &mut Seen) -> Vec<Utf8Bytes> {
        let s = self.lock();
        let mut news = Vec::new();
        if s.line != seen.line {
            seen.line = s.line;
            news.push(json!({ "t": "live", "on": s.script.is_some() }).to_string().into());
        }
        for (kept, had) in [(&s.set, &mut seen.set), (&s.now, &mut seen.now)] {
            if let Some((n, text)) = kept {
                if n != had {
                    *had = *n;
                    news.push(text.clone());
                }
            }
        }
        news
    }

    /// Passes on what a phone asks of Live, if it is something a phone may ask.
    pub fn ask(&self, v: &Value) {
        let Some(line) = command(v) else { return };
        if let Some((_, stream)) = self.lock().script.as_mut() {
            // a script that stopped reading is cut off: its reader notices and clears it
            if writeln!(stream, "{line}").is_err() {
                let _ = stream.shutdown(Shutdown::Both);
            }
        }
    }

    /// One connection, from its first word to its end.
    fn take(&self, stream: TcpStream) -> std::io::Result<()> {
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        stream.set_write_timeout(Some(Duration::from_secs(1)))?;
        let mut from = BufReader::new(stream.try_clone()?);
        // the first line says it is the script: a web page that points a request here starts with "GET" or "POST"
        let hello = line(&mut from)?;
        if !serde_json::from_str::<Value>(&hello).is_ok_and(|v| v["t"] == "live") {
            return Ok(());
        }
        stream.set_read_timeout(None)?;
        let id = self.begin(stream);
        println!("Live's script is on");
        let end = self.hear(&mut from, id);
        self.end(id);
        println!("Live's script is gone");
        end
    }

    /// The newest script speaks for Live; a new one may number its tracks afresh, so what the old one said goes.
    fn begin(&self, stream: TcpStream) -> u64 {
        let mut s = self.lock();
        s.connections += 1;
        let id = s.connections;
        if let Some((_, old)) = s.script.replace((id, stream)) {
            let _ = old.shutdown(Shutdown::Both);
        }
        s.line = s.next();
        (s.set, s.now, s.tempo) = (None, None, None);
        id
    }

    fn end(&self, id: u64) {
        let mut s = self.lock();
        if s.script.as_ref().is_some_and(|(n, _)| *n == id) {
            s.script = None;
            s.line = s.next();
            (s.set, s.now, s.tempo) = (None, None, None);
        }
    }

    fn hear(&self, from: &mut impl BufRead, id: u64) -> std::io::Result<()> {
        loop {
            let text = line(from)?;
            let text = text.trim_end();
            let v = serde_json::from_str::<Value>(text).unwrap_or_default();
            let mut s = self.lock();
            if !s.script.as_ref().is_some_and(|(n, _)| *n == id) {
                return Ok(());
            }
            let n = s.next();
            match v["t"].as_str() {
                Some("set") => s.set = Some((n, text.into())),
                Some("now") => {
                    s.tempo = v["bpm"].as_f64().filter(|b| (20.0..=999.0).contains(b));
                    s.now = Some((n, text.into()));
                }
                _ => {}
            }
        }
    }
}

/// A line of bounded length. The end of the stream is an error: it ends the connection.
fn line(from: &mut impl BufRead) -> std::io::Result<String> {
    let mut text = String::new();
    from.by_ref().take(LINE_LIMIT).read_line(&mut text)?;
    if !text.ends_with('\n') {
        return Err(ErrorKind::UnexpectedEof.into());
    }
    Ok(text)
}

/// What a phone may ask of Live, built again from checked fields; anything else is nothing.
fn command(v: &Value) -> Option<Value> {
    let below = |name: &str, limit: u64| v[name].as_u64().filter(|&x| x < limit);
    let share = |name: &str| v[name].as_f64().filter(|x| (0.0..=1.0).contains(x));
    let what = v["do"].as_str()?;
    match what {
        "stopall" => return Some(json!({ "t": what })),
        "play" => return Some(json!({ "t": what, "on": v["on"].as_bool()? })),
        "tempo" => return Some(json!({ "t": what, "bpm": v["bpm"].as_f64().filter(|b| (20.0..=999.0).contains(b))? })),
        // a knob of the device on screen, which is named by its number
        "param" => return Some(json!({ "t": what, "d": v["d"].as_u64()?, "i": below("i", 8)?, "v": share("v")? })),
        _ => {}
    }
    // places in the set, as the script numbered it at `g`
    let g = v["g"].as_u64()?;
    let (track, scene) = (below("track", 32), below("scene", 64));
    match what {
        "fire" => Some(json!({ "t": what, "g": g, "track": track?, "scene": scene? })),
        "scene" => Some(json!({ "t": what, "g": g, "scene": scene? })),
        "stop" | "select" => Some(json!({ "t": what, "g": g, "track": track? })),
        "mix" => {
            let mut out = json!({ "t": what, "g": g, "track": track? });
            for key in ["mute", "solo", "arm"] {
                if let Some(on) = v[key].as_bool() {
                    out[key] = on.into();
                }
            }
            if !v["volume"].is_null() {
                out["volume"] = share("volume")?.into();
            }
            Some(out)
        }
        _ => None,
    }
}

pub fn listen(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind((Ipv4Addr::LOCALHOST, port))
}

pub fn serve(live: Arc<Live>, listener: TcpListener) {
    for stream in listener.incoming().flatten() {
        let live = live.clone();
        std::thread::spawn(move || {
            let _ = live.take(stream);
        });
    }
}

// --- the script in Live's User Library ---

/// Says a folder's `__init__.py` is ours.
const MARK: &str = "Groove: Live's clips on a phone";
const SCRIPT: [(&str, &str); 4] = [
    ("__init__.py", include_str!("../../live/Groove/__init__.py")),
    ("state.py", include_str!("../../live/Groove/state.py")),
    ("surface.py", include_str!("../../live/Groove/surface.py")),
    ("wire.py", include_str!("../../live/Groove/wire.py")),
];

/// Where Live keeps what is the person's own, unless they moved it (then `--user-library`).
pub fn user_library() -> Option<PathBuf> {
    let dir = |var: &str| std::env::var_os(var).filter(|v| !v.is_empty()).map(PathBuf::from);
    Some(if cfg!(windows) {
        dir("USERPROFILE")?.join("Documents").join("Ableton").join("User Library")
    } else {
        dir("HOME")?.join("Music/Ableton/User Library")
    })
}

pub fn script_folder(library: &Path) -> PathBuf {
    library.join("Remote Scripts").join("Groove")
}

/// "installed", "old", "missing", "nolibrary", or "other": a folder of that name that is not ours, and stays as it is.
pub fn script_state(library: &Path) -> &'static str {
    let folder = script_folder(library);
    match fs::read_to_string(folder.join("__init__.py")) {
        Ok(text) if !text.contains(MARK) => "other",
        Ok(_) if SCRIPT.iter().all(|(name, text)| fs::read_to_string(folder.join(name)).is_ok_and(|x| x == *text)) => "installed",
        Ok(_) => "old",
        Err(_) if folder.exists() => "other",
        Err(_) if library.is_dir() => "missing",
        Err(_) => "nolibrary",
    }
}

pub fn install(library: &Path) -> Result<(), String> {
    match script_state(library) {
        "other" => Err(format!("{} holds another script: it is left as it is", script_folder(library).display())),
        "nolibrary" => Err(format!("Live's User Library is not at {}", library.display())),
        _ => write(&script_folder(library)).map_err(|e| format!("The script could not be written: {e}")),
    }
}

fn write(folder: &Path) -> std::io::Result<()> {
    fs::create_dir_all(folder)?;
    for (name, text) in SCRIPT {
        fs::write(folder.join(name), text)?;
    }
    // what Python made of the files that were here before
    match fs::remove_dir_all(folder.join("__pycache__")) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn only_what_a_phone_may_ask_goes_to_live() {
        let ok = |v: Value, want: Value| assert_eq!(command(&v), Some(want), "{v}");
        ok(json!({ "do": "fire", "g": 1, "track": 2, "scene": 3, "extra": "x" }), json!({ "t": "fire", "g": 1, "track": 2, "scene": 3 }));
        ok(json!({ "do": "stopall" }), json!({ "t": "stopall" }));
        ok(json!({ "do": "play", "on": false }), json!({ "t": "play", "on": false }));
        ok(json!({ "do": "tempo", "bpm": 128 }), json!({ "t": "tempo", "bpm": 128.0 }));
        ok(json!({ "do": "mix", "g": 1, "track": 0, "mute": true, "volume": 0.5 }), json!({ "t": "mix", "g": 1, "track": 0, "mute": true, "volume": 0.5 }));
        ok(json!({ "do": "param", "d": 4, "i": 7, "v": 1 }), json!({ "t": "param", "d": 4, "i": 7, "v": 1.0 }));
        for no in [
            json!({ "do": "fire", "g": 1, "track": 32, "scene": 0 }),
            json!({ "do": "fire", "g": 1, "track": -1, "scene": 0 }),
            json!({ "do": "fire", "track": 0, "scene": 0 }),
            json!({ "do": "mix", "g": 1, "track": 0, "volume": 2 }),
            json!({ "do": "param", "d": 4, "i": 8, "v": 0 }),
            json!({ "do": "delete", "g": 1, "track": 0 }),
            json!({ "do": "tempo", "bpm": 0 }),
            json!({ "do": "play" }),
            json!({}),
        ] {
            assert_eq!(command(&no), None, "{no}");
        }
    }

    fn served() -> (Arc<Live>, u16) {
        let live = Arc::new(Live::default());
        let listener = listen(0).unwrap();
        let port = listener.local_addr().unwrap().port();
        let served = live.clone();
        std::thread::spawn(move || serve(served, listener));
        (live, port)
    }

    fn connect(port: u16) -> TcpStream {
        let stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        stream
    }

    fn until(live: &Live, seen: &mut Seen, want: usize) -> Vec<String> {
        let asked = Instant::now();
        let mut got = Vec::new();
        while got.len() < want {
            assert!(asked.elapsed() < Duration::from_secs(5), "only {got:?}");
            got.extend(live.news(seen).iter().map(|t| t.to_string()));
            std::thread::sleep(Duration::from_millis(5));
        }
        got
    }

    #[test]
    fn the_script_tells_and_is_told() {
        let (live, port) = served();
        let mut seen = Seen::default();
        assert!(live.news(&mut seen).is_empty());

        let mut script = connect(port);
        script.write_all(b"{\"t\":\"live\",\"v\":1}\n{\"t\":\"set\",\"g\":1}\n{\"t\":\"now\",\"bpm\":126}\n").unwrap();
        assert_eq!(until(&live, &mut seen, 3), [r#"{"on":true,"t":"live"}"#, r#"{"t":"set","g":1}"#, r#"{"t":"now","bpm":126}"#]);
        assert_eq!(live.tempo(), Some(126.0));
        assert!(live.news(&mut seen).is_empty());
        // another phone gets all of it too
        assert_eq!(live.news(&mut Seen::default()).len(), 3);

        live.ask(&json!({ "do": "fire", "g": 1, "track": 0, "scene": 0 }));
        live.ask(&json!({ "do": "rm -rf" }));
        live.ask(&json!({ "do": "stopall" }));
        let mut from = BufReader::new(script.try_clone().unwrap());
        assert_eq!(line(&mut from).unwrap().trim(), r#"{"g":1,"scene":0,"t":"fire","track":0}"#);
        assert_eq!(line(&mut from).unwrap().trim(), r#"{"t":"stopall"}"#);

        drop(from);
        script.shutdown(Shutdown::Both).unwrap();
        assert_eq!(until(&live, &mut seen, 1), [r#"{"on":false,"t":"live"}"#]);
    }

    #[test]
    fn a_web_page_is_not_the_script() {
        let (live, port) = served();
        let mut page = connect(port);
        page.write_all(b"POST / HTTP/1.1\r\nHost: localhost\r\n\r\n{\"t\":\"live\",\"v\":1}\n").unwrap();
        let mut rest = Vec::new();
        // closed on it: a reset or a plain end
        let _ = page.read_to_end(&mut rest);
        assert!(rest.is_empty());
        assert!(!live.is_on());
    }

    #[test]
    fn the_script_goes_into_the_user_library() {
        let library = std::env::temp_dir().join(format!("groove-link-library-{}", std::process::id()));
        let _ = fs::remove_dir_all(&library);
        assert_eq!(script_state(&library), "nolibrary");
        assert!(install(&library).is_err());
        fs::create_dir_all(&library).unwrap();
        assert_eq!(script_state(&library), "missing");
        install(&library).unwrap();
        assert_eq!(script_state(&library), "installed");
        let folder = script_folder(&library);
        fs::write(folder.join("state.py"), "# older\n").unwrap();
        fs::create_dir_all(folder.join("__pycache__")).unwrap();
        assert_eq!(script_state(&library), "old");
        install(&library).unwrap();
        assert_eq!(script_state(&library), "installed");
        assert!(!folder.join("__pycache__").exists());
        // somebody else's script of the same name stays
        fs::write(folder.join("__init__.py"), "def create_instance(c): pass\n").unwrap();
        assert_eq!(script_state(&library), "other");
        assert!(install(&library).is_err());
        assert_eq!(fs::read_to_string(folder.join("__init__.py")).unwrap(), "def create_instance(c): pass\n");
        fs::remove_dir_all(&library).unwrap();
    }
}
