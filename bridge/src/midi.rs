//! The MIDI that goes to Live. On a Mac the program makes a port of its own, "Groove", which Live lists like any controller.
//! Elsewhere there is no port yet: `--print-midi` writes the bytes out instead, to try the controller page.

use std::sync::Mutex;

type Sink = Box<dyn FnMut(&[u8]) + Send>;

/// Where the notes go, as the computer's page names it.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum How {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    Port,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    Iac,
    Print,
}

impl How {
    pub fn name(self) -> &'static str {
        match self {
            How::Port => "port",
            How::Iac => "iac",
            How::Print => "print",
        }
    }
}

pub struct Midi {
    sink: Mutex<Sink>,
    pub how: How,
}

impl Midi {
    pub fn new(how: How, sink: impl FnMut(&[u8]) + Send + 'static) -> Self {
        Midi { sink: Mutex::new(Box::new(sink)), how }
    }

    pub fn send(&self, message: [u8; 3]) {
        (self.sink.lock().unwrap_or_else(|e| e.into_inner()))(&message);
    }

    /// Writes every message as a line of hex.
    pub fn printer() -> Self {
        Midi::new(How::Print, |m| println!("midi {}", m.iter().map(|b| format!("{b:02X}")).collect::<Vec<_>>().join(" ")))
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{How, Midi};

    /// Live keeps a port's settings by this number.
    const ID: i32 = 0x4772_6F76;

    fn client() -> Result<coremidi::Client, String> {
        coremidi::Client::new("Groove Link").map_err(|e| format!("CoreMIDI error {e}"))
    }

    /// A port of this program's own, listed by other apps under `name`.
    pub fn port(name: &str) -> Result<Midi, String> {
        let client = client()?;
        let source = client.virtual_source(name).map_err(|e| format!("CoreMIDI could not make the port: error {e}"))?;
        // a second copy of the program would ask for the same number: it goes without
        let _ = source.set_property_integer("uniqueID", ID);
        Ok(Midi::new(How::Port, move |m| {
            // the port lives as long as its client
            let _ = &client;
            let _ = source.received(&coremidi::PacketBuffer::new(0, m));
        }))
    }

    /// The bus macOS has built in, for a Live that does not list the program's own port.
    pub fn iac() -> Result<Midi, String> {
        let client = client()?;
        let out = client.output_port("out").map_err(|e| format!("CoreMIDI error {e}"))?;
        let bus = coremidi::Destinations
            .into_iter()
            .find(|d| d.display_name().is_some_and(|n| n.contains("IAC")))
            .ok_or("No IAC bus. Open Audio MIDI Setup > Window > Show MIDI Studio > IAC Driver and tick “Device is online”.")?;
        Ok(Midi::new(How::Iac, move |m| {
            let _ = &client;
            let _ = out.send(&bus, &coremidi::PacketBuffer::new(0, m));
        }))
    }
}

#[cfg(target_os = "macos")]
pub use mac::{iac, port};

#[cfg(not(target_os = "macos"))]
pub fn port(_name: &str) -> Result<Midi, String> {
    Err("The controller for Live needs a Mac for now.".into())
}

#[cfg(not(target_os = "macos"))]
pub fn iac() -> Result<Midi, String> {
    Err("The IAC bus is a part of macOS.".into())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use std::sync::mpsc::channel;
    use std::time::{Duration, Instant};

    /// What Live does: finds the port by its name and listens to it.
    #[test]
    fn another_app_hears_the_port() {
        let midi = super::port("Groove test").unwrap();
        let client = coremidi::Client::new("listener").unwrap();
        let (tx, rx) = channel();
        let input = client
            .input_port("in", move |list| {
                for packet in list.iter() {
                    let _ = tx.send(packet.data().to_vec());
                }
            })
            .unwrap();
        let asked = Instant::now();
        let source = loop {
            if let Some(s) = coremidi::Source::from_name("Groove test") {
                break s;
            }
            assert!(asked.elapsed() < Duration::from_secs(5), "the port is not listed");
            std::thread::sleep(Duration::from_millis(50));
        };
        input.connect_source(&source).unwrap();
        midi.send([0x99, 36, 100]);
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), vec![0x99, 36, 100]);
    }
}
