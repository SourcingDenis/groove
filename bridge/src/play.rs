//! Groove's own notes. A page hands them over a little before their time, stamped on Link's clock, and each goes to the
//! MIDI port when its moment comes: the page's timers could not be that exact, and the port cannot wait by itself.

use crate::midi::{How, Midi};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// A note this long overdue would only be noise: the page was asleep.
const LATE_US: i64 = 200_000;
/// Further ahead than this is a page whose clock is wrong.
const AHEAD_US: i64 = 10_000_000;
/// More waiting notes than music has: the rest are dropped.
const MOST: usize = 4096;
/// At the same instant, what ends goes before what starts.
const OFF: u8 = 0;
const ON: u8 = 1;

/// When, in what order among the same instant, and in the order they came.
type Key = (Instant, u8, u64);

struct Event {
    page: u64,
    message: [u8; 3],
}

#[derive(Default)]
struct Queue {
    events: BTreeMap<Key, Event>,
    /// what each page holds down now: page, channel, note
    on: BTreeSet<(u64, u8, u8)>,
    seq: u64,
}

impl Queue {
    fn push(&mut self, due: Instant, order: u8, page: u64, message: [u8; 3]) {
        if self.events.len() >= MOST && order == ON {
            return;
        }
        self.seq += 1;
        self.events.insert((due, order, self.seq), Event { page, message });
    }
}

pub struct Player {
    midi: Arc<Midi>,
    queue: Mutex<Queue>,
    wake: Condvar,
}

/// A note as a page sends it: channel, note, velocity (0: a release), and when and how long, microseconds from now.
struct Note {
    ch: u8,
    n: u8,
    v: u8,
    delay: i64,
    /// None: until the page lets it go
    len: Option<i64>,
}

/// `{t:"note", ch, n, v, at, len?}` or `{t:"off", ch, n, at}`, times on Link's clock; `now` is that clock now.
fn read(v: &Value, now: i64) -> Option<Note> {
    let number = |name: &str, limit: u64| v[name].as_u64().filter(|&x| x < limit).map(|x| x as u8);
    let time = |name: &str| v[name].as_f64().filter(|t| t.is_finite()).map(|t| t as i64);
    let vel = match v["t"].as_str()? {
        "note" => number("v", 128).filter(|&v| v > 0)?,
        "off" => 0,
        _ => return None,
    };
    Some(Note {
        ch: number("ch", 16)?,
        n: number("n", 128)?,
        v: vel,
        delay: time("at")?.saturating_sub(now),
        len: time("len").filter(|&l| l > 0).map(|l| l.min(AHEAD_US)),
    })
}

impl Player {
    pub fn new(midi: Arc<Midi>) -> Self {
        Player { midi, queue: Mutex::default(), wake: Condvar::new() }
    }

    pub fn how(&self) -> How {
        self.midi.how
    }

    fn queue(&self) -> MutexGuard<'_, Queue> {
        self.queue.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// A message of a page's: a note or its release. `clock` is Link's time now.
    pub fn take(&self, page: u64, v: &Value, clock: i64) {
        if let Some(note) = read(v, clock) {
            self.add(page, note, Instant::now());
        }
    }

    fn add(&self, page: u64, note: Note, now: Instant) {
        let Note { ch, n, v, delay, len } = note;
        let due = now + Duration::from_micros(delay.clamp(0, AHEAD_US) as u64);
        let off = [0x80 | ch, n, 0];
        let mut q = self.queue();
        if v == 0 {
            q.push(due, OFF, page, off);
        } else {
            if delay < -LATE_US {
                return;
            }
            // one note a key at a time: what was still to end it later ends it now, or it would cut this one short
            let later: Vec<Key> = q.events.range((due, ON, 0)..).filter(|(_, e)| e.message == off && e.page == page).map(|(&k, _)| k).collect();
            for k in later {
                if let Some(e) = q.events.remove(&k) {
                    q.push(due, OFF, e.page, e.message);
                }
            }
            q.push(due, ON, page, [0x90 | ch, n, v]);
            if let Some(len) = len {
                q.push(due + Duration::from_micros(len as u64), OFF, page, off);
            }
        }
        drop(q);
        self.wake.notify_one();
    }

    fn send(&self, q: &mut Queue, event: Event) {
        let held = (event.page, event.message[0] & 0x0F, event.message[1]);
        if event.message[0] & 0xF0 == 0x90 {
            q.on.insert(held);
        } else if !q.on.remove(&held) {
            // its note never started, or was let go already
            return;
        }
        self.midi.send(event.message);
    }

    /// Everything a page had waiting is dropped, and what it holds is let go: it stopped, or it is gone.
    pub fn quiet(&self, page: u64) {
        let mut q = self.queue();
        q.events.retain(|_, e| e.page != page);
        let held: Vec<(u64, u8, u8)> = q.on.iter().filter(|h| h.0 == page).copied().collect();
        for h in held {
            q.on.remove(&h);
            self.midi.send([0x80 | h.1, h.2, 0]);
        }
    }

    /// Sends what is due at `now`; when the next is, if any waits.
    fn step(&self, q: &mut Queue, now: Instant) -> Option<Instant> {
        loop {
            let (&(due, ..), _) = q.events.first_key_value()?;
            if due > now {
                return Some(due);
            }
            let (_, event) = q.events.pop_first()?;
            self.send(q, event);
        }
    }

    /// The thread that keeps the time.
    pub fn run(&self) {
        hurry();
        let mut q = self.queue();
        loop {
            q = match self.step(&mut q, Instant::now()) {
                Some(due) => self.wake.wait_timeout(q, due.saturating_duration_since(Instant::now())).unwrap_or_else(|e| e.into_inner()).0,
                None => self.wake.wait(q).unwrap_or_else(|e| e.into_inner()),
            };
        }
    }
}

/// macOS may let an ordinary thread oversleep by several milliseconds, which a drum hit shows.
fn hurry() {
    #[cfg(target_os = "macos")]
    // SAFETY: it only raises the priority of the calling thread
    unsafe {
        libc::pthread_set_qos_class_self_np(libc::qos_class_t::QOS_CLASS_USER_INTERACTIVE, 0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn player() -> (Player, Arc<Mutex<Vec<Vec<u8>>>>) {
        let got = Arc::new(Mutex::new(Vec::new()));
        let into = got.clone();
        let midi = Midi::new(How::Print, move |m| into.lock().unwrap().push(m.to_vec()));
        (Player::new(Arc::new(midi)), got)
    }

    fn add(p: &Player, now: Instant, ms: i64, ch: u8, n: u8, v: u8, len_ms: Option<i64>) {
        p.add(1, Note { ch, n, v, delay: ms * 1000, len: len_ms.map(|l| l * 1000) }, now);
    }

    fn until(p: &Player, now: Instant, ms: u64) -> Option<u64> {
        let next = p.step(&mut p.queue(), now + Duration::from_millis(ms));
        next.map(|at| at.duration_since(now).as_millis() as u64)
    }

    #[test]
    fn notes_wait_for_their_moment_and_end_by_their_length() {
        let (p, got) = player();
        let now = Instant::now();
        add(&p, now, 100, 9, 36, 127, Some(125));
        add(&p, now, 225, 9, 38, 90, Some(125));
        assert_eq!(until(&p, now, 50), Some(100));
        assert!(got.lock().unwrap().is_empty());
        assert_eq!(until(&p, now, 100), Some(225));
        assert_eq!(*got.lock().unwrap(), vec![vec![0x99, 36, 127]]);
        // at the same instant the one ending goes first
        assert_eq!(until(&p, now, 225), Some(350));
        assert_eq!(got.lock().unwrap()[1..], [vec![0x89, 36, 0], vec![0x99, 38, 90]]);
        assert_eq!(until(&p, now, 400), None);
        assert_eq!(got.lock().unwrap().last().unwrap(), &vec![0x89, 38, 0]);
    }

    #[test]
    fn a_note_on_a_sounding_key_is_not_cut_by_the_end_of_the_one_before() {
        let (p, got) = player();
        let now = Instant::now();
        // a slide on one pitch: the first ends a little after the second begins
        add(&p, now, 0, 0, 40, 100, Some(137));
        add(&p, now, 125, 0, 40, 80, Some(125));
        until(&p, now, 125);
        assert_eq!(*got.lock().unwrap(), vec![vec![0x90, 40, 100], vec![0x80, 40, 0], vec![0x90, 40, 80]]);
        until(&p, now, 137);
        assert_eq!(got.lock().unwrap().len(), 3);
        until(&p, now, 250);
        assert_eq!(got.lock().unwrap().last().unwrap(), &vec![0x80, 40, 0]);
    }

    #[test]
    fn a_held_note_ends_when_the_page_says_and_quiet_lets_everything_go() {
        let (p, got) = player();
        let now = Instant::now();
        add(&p, now, 0, 0, 60, 100, None);
        assert_eq!(until(&p, now, 500), None);
        add(&p, now, 500, 0, 60, 0, None);
        until(&p, now, 500);
        assert_eq!(*got.lock().unwrap(), vec![vec![0x90, 60, 100], vec![0x80, 60, 0]]);
        add(&p, now, 600, 0, 62, 100, None);
        add(&p, now, 900, 9, 36, 100, Some(100));
        until(&p, now, 600);
        p.quiet(1);
        assert_eq!(until(&p, now, 2000), None);
        assert_eq!(got.lock().unwrap()[2..], [vec![0x90, 62, 100], vec![0x80, 62, 0]]);
        // another page's notes stay
        p.add(2, Note { ch: 1, n: 50, v: 1, delay: 0, len: None }, now);
        p.quiet(1);
        until(&p, now, 0);
        assert_eq!(got.lock().unwrap().last().unwrap(), &vec![0x91, 50, 1]);
    }

    #[test]
    fn what_is_long_overdue_is_dropped_and_a_wrong_clock_does_not_queue_for_ever() {
        let (p, got) = player();
        let now = Instant::now();
        add(&p, now, -500, 9, 36, 100, Some(100));
        add(&p, now, -50, 9, 38, 100, Some(100));
        add(&p, now, 3_600_000, 9, 42, 100, Some(100));
        assert_eq!(until(&p, now, 0), Some(100));
        assert_eq!(*got.lock().unwrap(), vec![vec![0x99, 38, 100]]);
        // the far one is brought in to ten seconds
        assert_eq!(until(&p, now, 9_999), Some(10_000));
    }

    #[test]
    fn only_notes_in_range_are_read() {
        let at = |v: Value| read(&v, 1_000_000);
        let n = at(json!({ "t": "note", "ch": 9, "n": 36, "v": 100, "at": 1_250_000, "len": 125_000 })).unwrap();
        assert_eq!((n.ch, n.n, n.v, n.delay, n.len), (9, 36, 100, 250_000, Some(125_000)));
        let off = at(json!({ "t": "off", "ch": 0, "n": 60, "at": 900_000 })).unwrap();
        assert_eq!((off.v, off.delay, off.len), (0, -100_000, None));
        for no in [
            json!({ "t": "note", "ch": 16, "n": 36, "v": 100, "at": 1 }),
            json!({ "t": "note", "ch": 0, "n": 128, "v": 100, "at": 1 }),
            json!({ "t": "note", "ch": 0, "n": 36, "v": 0, "at": 1 }),
            json!({ "t": "note", "ch": 0, "n": 36, "v": 100 }),
            json!({ "t": "cc", "ch": 0, "n": 36, "v": 100, "at": 1 }),
        ] {
            assert!(at(no.clone()).is_none(), "{no}");
        }
    }

    #[test]
    fn the_thread_keeps_the_time() {
        let (p, got) = player();
        let p = Arc::new(p);
        let run = p.clone();
        std::thread::spawn(move || run.run());
        let asked = Instant::now();
        p.take(1, &json!({ "t": "note", "ch": 9, "n": 36, "v": 100, "at": 60_000 }), 0);
        while got.lock().unwrap().is_empty() {
            assert!(asked.elapsed() < Duration::from_secs(2), "never sent");
            std::thread::sleep(Duration::from_millis(1));
        }
        assert!(asked.elapsed() >= Duration::from_millis(60), "{:?}", asked.elapsed());
    }
}
