# Groove Link

A small program that does for Groove what a browser cannot:

- **Ableton Link.** Link is UDP multicast, out of a page's reach. The program joins the session and passes tempo, bar position and start / stop to Groove over a WebSocket on the same computer (`127.0.0.1:17420`). Ableton Live then counts Groove among its Link peers.
- **A controller for Live (Mac).** It serves a page to your iPhone, with drum pads, a keyboard, knobs, an XY pad and scene buttons, and passes what you play to a MIDI port of its own, “Groove”, which Live lists like a hardware controller. With its remote script in Live the phone also shows Live's clips and launches them. Nothing is installed on the phone.
- **Groove into Live (Mac).** What Groove plays in the browser on this computer goes into the same port, each track on a channel of its own, so Live's instruments can play it.

## Use

1. Download the file for your system from the [link-bridge release](https://github.com/SourcingDenis/groove/releases/tag/link-bridge) and start it. The builds are not signed by a registered developer, so the system asks once:
   - **Mac**: unpack it and open `groove-link`; when it is blocked, System Settings → Privacy & Security → *Open Anyway*. Allow access to the local network.
   - **Windows**: SmartScreen → *More info* → *Run anyway*. Allow it in the firewall for private networks.
   - **Linux**: `tar xzf groove-link-linux.tar.gz && ./groove-link`
2. In Groove (Chrome or Edge on this computer): Settings → Ableton Link → **Connect**, and allow access to the local network if asked.
3. In Live: Settings → Link, Tempo & MIDI → **Link** on, and **Start Stop Sync** on to start and stop together.

## Groove's notes (Mac)

1. In Groove: Settings → Ableton Link → **Into Live** → *Play Groove's notes into Live*. It lists the channel of every track; drums can go together on channel 10, for one Drum Rack.
2. In Live: Settings → Link, Tempo & MIDI → MIDI Ports → input **Groove**: turn on **Track**.
3. On a MIDI track choose MIDI From **Groove** and the channel, and set **Monitor** to **In**.

Groove's own synths and drums are silent meanwhile unless you untick it; samples and recordings still sound in Groove. Live adds a little delay of its own: *Send early, ms* makes up for it. Drums sit on the General MIDI keys (kick C1, snare D1, clap D#1, closed hat F#1, open hat A#1), slices go up from C1, as in Simpler.

## The controller (Mac)

On a Mac the program opens a page with a QR code when it starts.

1. Point the iPhone's camera at the code and open the link. The phone and the Mac need the same network: the same Wi-Fi, or the iPhone's Personal Hotspot over the cable.
2. In Live: Settings → Link, Tempo & MIDI → MIDI Ports → input **Groove**: turn on **Track** and **Remote**.
3. A Drum Rack track: MIDI From **Groove**, channel 10, armed. A synth: channel 1.
4. Knobs and scenes: press Cmd+M, click a control in Live, move one on the phone, Cmd+M again. For the XY pad use *Send X* and *Send Y*, which move one direction alone.
5. For ▶ and tempo on the phone without the clips script, turn on Link and Start Stop Sync in Live. With Link whoever is there first sets the tempo: turn it on before the phone connects, or Live takes 120 BPM from the phone.

| Screen | Sends | Channel |
|---|---|---|
| Pads | notes 36–51 (C1 to D#2) | 10 |
| Keys | notes in the chosen key and octave | 1 |
| Knobs | CC 20–27 | 16 |
| XY pad | CC 28 and 29 | 16 |
| Scenes | notes 0–7 | 16 |

The address in the code holds a secret, kept in `~/Library/Application Support/Groove Link/pad-key`: without it a phone can't play, and the page with the code opens only on the Mac itself. Delete the file to make a new one. When a phone goes away or falls silent, the notes it holds are let go. If macOS asks, allow the program to receive connections. The page on the phone is plain http: anybody on the same network who sniffs it could read the secret, so use a network you trust.

### Live's clips

The phone's **Clips** tab shows Live's tracks and scenes with their names and colours, launches and stops them, and has each track's mute, solo, arm and volume with eight knobs of its chosen device. That needs a remote script inside Live (Python, the same kind a hardware controller has; no Max for Live):

1. On the program's page on the Mac, press **Install in Live**. It copies the script into `Music/Ableton/User Library/Remote Scripts/Groove`; a folder of that name that is not this script is left as it is.
2. Restart Live.
3. Settings → Link, Tempo & MIDI → Control Surface: **Groove**, Input and Output **None**.

With the script, ▶ and the tempo on the phone are Live's own, and Link is not needed for them. A newer program offers **Update in Live**. To remove the script, delete its folder.

If Live does not list “Groove”: turn on the IAC Driver in Audio MIDI Setup (Window → Show MIDI Studio), start with `--iac`, and in Live use the input “IAC Driver”.

## Options

| | |
|---|---|
| `--allow https://…` | a Groove hosted elsewhere may connect. By default only `groovebox.online`, its old address `sourcingdenis.github.io` and pages served from this computer may |
| `--port N` | the port Groove connects to (17420) |
| `--pad-port N` | the port the phone connects to (17421) |
| `--iac` | send into the IAC bus instead of the “Groove” port |
| `--print-midi` | print the notes instead of sending them, to try it on any system |
| `--no-pad` | no controller; Groove's notes still go to Live |
| `--no-open` | do not open the page with the code |
| `--user-library DIR` | Live's User Library, if it was moved from `Music/Ableton` |

## Build

`cargo run --release` here. It needs Rust, CMake, a C++ compiler and libclang. The controller page goes inside the program: build it first with `npm ci && npm run build:pad` in the folder above (without it the program still runs, and its controller page says what is missing). The script for Live (`live/Groove/`) goes inside too.

The script is tested against a pretend Live, `python3 -m unittest discover -s live/tests`. The same pretend Live can stand in for Live beside the program, to try the Clips tab without it: `python3 live/tests/fake_live.py`.

## Messages

JSON. Times are Link's clock in microseconds (`at`), or the page's own (`c`).

| Page → program | |
|---|---|
| `{t:"hello", bpm}` | joins the session; `bpm` is used if nobody else is there |
| `{t:"ping", c}` | answered with `{t:"pong", c, at}`, to compare the clocks |
| `{t:"tempo", bpm, n}` | changes the tempo for everybody |
| `{t:"start", at, play, n}` | Groove starts at `at`; alone, the bar starts there. `play`: the others start too |
| `{t:"stop", n}` | everybody stops |
| `{t:"note", ch, n, v, at, len}` | a note for the port, on channel `ch` (0–15), sent at `at`; it ends `len` µs later, or with an `off` when there is no `len` |
| `{t:"off", ch, n, at}` | lets that note go at `at` |
| `{t:"quiet"}` | drops what this page has waiting and lets go what it holds; the same happens when the page goes away |

Program → page: `{t:"state", bpm, peers, playing, beat, at, ack, midi}` on every change and five times a second. `beat` is where the session is at `at`, bars start at multiples of 4, `ack` is the `n` of the last command it includes, and `midi` says where notes go (`"port"`, `"iac"`, `"print"`, or `null`: nowhere).

The phone's page talks to port 17421 (`/ws?k=<secret>`):

| Phone → program | |
|---|---|
| `{t:"note", ch, n, v}` | a note on channel `ch` (0–15); `v` 0 lets it go |
| `{t:"cc", ch, n, v}` | a control change |
| `{t:"ping", c}` | every second; answered with `{t:"pong", c, at}`. Silent for 3 s, its held notes are let go |
| `{t:"start"}`, `{t:"stop"}`, `{t:"tempo", bpm}` | the Link session |
| `{t:"live", do, …}` | what to do in Live, see below; `g` names the set the numbers count in, from the last `set` |

Program → phone: the same `state` as above, and while Live's script is on what it says: `{t:"live", on}` when it comes or goes, then `set` and `now`. Over plain HTTP the port also serves `/pad` (the page), `/alive?k=…` (204 if the secret is right) and, to this computer only, `/` and `/status` (the code to scan and what the page shows) and `POST /install` (the script, pressed on that page).

### The script in Live

It connects to `127.0.0.1:17422`, one JSON message a line, first `{t:"live", v:1}`; a connection that starts otherwise is closed. It runs on Live's tick, about ten times a second.

| Script → program → phone | |
|---|---|
| `{t:"set", g, tracks:[{n,c,k,a}], scenes:[{n,c}], clips:[[track,scene,name,color]], more}` | names and colours (0xRRGGBB), when they change; `k` is midi, audio or group, `a` can be armed. At most 32 tracks and 64 scenes; `more` counts those left out. `g` goes up when tracks or scenes are added, moved or removed |
| `{t:"now", g, play, bpm, beat, tr:[[playing,fired,mute,solo,arm,volume,recording]], sel, vol, dev}` | when what plays or the mixer changes; `playing` −1 none, `fired` −1 none, −2 a stop. `dev` is the chosen track's device, `{d, name, p:[[name,0..1,text]]}` |

| Phone → program → script | |
|---|---|
| `fire {g,track,scene}`, `scene {g,scene}`, `stop {g,track}`, `stopall` | clips and scenes |
| `select {g,track}`, `mix {g,track,mute?,solo?,arm?,volume?}` | the track on screen and its mixer |
| `param {d,i,v}` | knob `i` (0–7) of device `d`, 0..1 |
| `play {on}`, `tempo {bpm}` | the transport |

## Licence

This program contains Ableton Link and is under the GPL, version 2 or later ([text](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)). So is the script for Live in `live/Groove/`. The controller page inside the program is built from `src/pad/` and the parts of Groove it shares with it (the clip grid, pad grid, keyboard, XY pad, knobs, styles and translations); those are distributed inside this program under the same licence. The fonts in the page are under the SIL Open Font License 1.1. Groove itself only talks to the program over a socket and contains none of Ableton Link.
