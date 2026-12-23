# Groove Link

A browser cannot join an [Ableton Link](https://www.ableton.com/en/link/) session: Link is UDP multicast. This small program does it for Groove and passes tempo, bar position and start / stop to the page over a WebSocket on the same computer (`127.0.0.1:17420`). Ableton Live then counts Groove among its Link peers. It carries time, not sound or notes.

## Use

1. Download the file for your system from the [link-bridge release](https://github.com/SourcingDenis/groove/releases/tag/link-bridge) and start it. The builds are not signed by a registered developer, so the system asks once:
   - **Mac**: unpack it and open `groove-link`; when it is blocked, System Settings → Privacy & Security → *Open Anyway*. Allow access to the local network.
   - **Windows**: SmartScreen → *More info* → *Run anyway*. Allow it in the firewall for private networks.
   - **Linux**: `tar xzf groove-link-linux.tar.gz && ./groove-link`
2. In Groove (Chrome or Edge on this computer): Settings → Ableton Link → **Connect**, and allow access to the local network if asked.
3. In Live: Settings → Link, Tempo & MIDI → **Link** on, and **Start Stop Sync** on to start and stop together.

Or build it: `cargo run --release` here. It needs Rust, CMake, a C++ compiler and libclang.

`--allow https://…` lets a Groove hosted elsewhere connect. Only `groovebox.online`, its old address `sourcingdenis.github.io` and pages served from this computer may by default.

## Messages

JSON. Times are Link's clock in microseconds (`at`), or the page's own (`c`).

| Page → program | |
|---|---|
| `{t:"hello", bpm}` | joins the session; `bpm` is used if nobody else is there |
| `{t:"ping", c}` | answered with `{t:"pong", c, at}`, to compare the clocks |
| `{t:"tempo", bpm, n}` | changes the tempo for everybody |
| `{t:"start", at, play, n}` | Groove starts at `at`; alone, the bar starts there. `play`: the others start too |
| `{t:"stop", n}` | everybody stops |

Program → page: `{t:"state", bpm, peers, playing, beat, at, ack}` on every change and five times a second. `beat` is where the session is at `at`, bars start at multiples of 4, and `ack` is the `n` of the last command it includes.

## Licence

This program contains Ableton Link and is under the GPL, version 2 or later ([text](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)). Groove itself only talks to it over a socket and contains none of it.
