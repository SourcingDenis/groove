# Groove

A groovebox for live jamming in the browser — phone and desktop, no install. Tone.js engine, Svelte UI, installable as a PWA.

## Run

```
npm install
npm run dev        # http://localhost:5173 (also on your LAN, for testing on a phone)
npm test           # sequencer + store
npm run check      # svelte-check
npm run build
```

## What works now

Tabs: **Session · Steps · Sound · Mixer · Live · More** (the Ukrainian interface calls them Кроки · Звук · Мікшер · Жива · Ще; the **UA / EN** button at the right end of the tab bar switches the language, English is the default and the choice is remembered). The names below are the English ones; the Ukrainian text lives in `src/lang/uk.ts`, keyed by the English string, and `tests/i18n.test.ts` fails if a `tl('…')` text has no entry

- **Session** — Ableton-style clip grid: columns are tracks, rows are 16 scenes. Tap a clip to launch it on the next boundary (**Запуск**: none / 1/4 / 1/2 / 1 bar / 2 / 4 bars); a scene button launches a whole row (tracks with no clip there stop); ■ stops a track, **■ Усі** stops everything. Each track plays its own clip on its own clock, so clips of different lengths drift against each other. A tap on an empty slot creates a clip and opens it in **Кроки**; hold a clip for edit / duplicate / delete and the track colour. Phones show 4 tracks per page. The **Clips / Arrangement** switch at the top of Session opens the timeline (below). (A scene is a pattern; a clip is one track of it.)

- **Роль** (piano roll) — on a melodic track (bass / lead / chord / bell) switch **Кроки → Роль**. Notes have a **length** in steps; tap a cell to add, drag right to lengthen, tap the selected note again to delete, or use the bar below (length, pitch, move, velocity, slide, accent). **Лад** folds the rows to the key. A mono note is cut by the next note; chords may overlap. Ratcheted steps and arpeggiated chords ignore the length.
- **Кроки** — 16 patterns (copy / paste / clear; tap a pad while playing to queue it for the next bar), 8 tracks; patterns are **16, 32 or 64 steps** shown 16 per page, and every track can have **its own length** (a 12-step hat against a 16-step bar: polymeter). Phones show one track at a time, wide screens all of them; drag across steps to paint, mute / solo, spectrum strip. **Hold a step** to edit it: a one-octave key grid (chords on chord / bell tracks, Maj / min / 7 / m7 / sus4, and a triad from the key), velocity, probability, nudge and ratchet 1–4×, **slide** (bass / lead glide into the note) and **accent**, when it plays (always / only with FILL / only without), and **sound on this step** — locks for brightness, length, tune and the delay / reverb sends
- **Пристрої** (under **Звук**) — an effect chain after each instrument, up to 6 per track: **EQ Three, Compressor, Filter (LP / HP / BP), Saturator, Delay, Reverb, Chorus**. Each has On / Off (a cross-fade, so it never clicks), ▲ ▼ to reorder, ✕ to remove, and its own sliders. The chain sits before the track's fader, sidechain and sends, and is rendered into WAV exports too.
- **Автоматизація** (under the grid / roll on **Кроки**) — a curve per parameter of the selected clip: fader, pan, sends, the instrument macros and every device parameter (● marks parameters that have one). Tap the lane to add a point, drag a point to move it, set its value with the slider, delete it or clear the curve. The curve loops with the clip and is played into WAV exports. With **REC** on while playing, moving a fader, macro or device knob leaves points on its curve.
- **Звук** — **key and scale** (major, minor, dorian, phrygian, pentatonic, blues): the note editor and keyboards offer only its notes; **transpose** the pattern by a degree or an octave. Per-track macros (tune, length, brightness); instruments: kick, snare, hat, bass, **lead**, **chord** pad and **bell** (FM); chord and bell tracks have an **arpeggiator** (up / down / up-down / random) that plays one chord note per step; **presets** — drum kits 808 / 909 / Lo-fi (swap kick, snare and hat together), bass Saw / Sub / Reese / Pluck / Acid, lead, pad and bell variants, and your own saved sounds (stored in IndexedDB). Switching a preset while playing swaps just that instrument; the **sampler** loads a file or records from the microphone, slices it into 4 / 8 / 16 and places slices on steps
- **Мікшер** — Live-style channel strips in the track colours: a vertical **fader in dB** (0 dB at three quarters of the travel, +6 at the top, silence at the bottom; tap the number to return to 0), level meter, M / S, pan, delay and reverb sends, **sidechain**. A **Master** strip with its own fader, output meter and compressor gain-reduction readout, plus **swing**, sidechain release and a **metronome** (the click goes straight to the speakers, so it never ends up in a recording or a render). Phones show 4 tracks and the master per page.
- **Жива** — **play surface**: a pad per track, a keyboard in the current key for bass / lead / chord / bell, or the sampler's slices as pads (multi-touch). With **● REC** on while playing, what you play is written into the pattern on the nearest step (or with its own timing, "Як зіграв"); one recording pass is one undo. XY pad (filter / delay throw / reverb wash), hold **FILL** and hold-to-repeat 1/4 · 1/8 · 1/16, four **mute scenes** that switch on the next bar, big mute / solo, visualiser
- **Arrangement** (Session → Arrangement) — a timeline of up to 64 bars, one lane per track. Pick a scene with ◀ ▶ and tap an empty bar to place that scene's clip there (the block is as long as the clip, in whole bars, and loops inside itself); tap a block to change its scene, length (+ / −), move it, duplicate it or delete it; **+ Add to end** appends the whole scene as one block per track. A block placed over others overwrites them (trims or splits what it covers). **Arrangement: on** plays the timeline from bar 1 and loops it; launching a clip or scene by hand switches back to Session (the timeline stays). WAV export renders the arrangement to its end. Old song chains are converted to blocks when a saved project loads. **Drag** a selected block to move it, or drag its right edge to stretch it (one undo step; it overwrites what it lands on). **Loop**: drag across the bar numbers to loop part of the timeline (shaded); a tap clears it; WAV export still renders the whole arrangement. **● Record launches**: while playing in Session, every bar writes the clips that play onto the timeline from bar 1 — a clip that keeps playing grows one block, a launched clip starts a new one, a stopped track leaves a gap; one take is one undo step. Not done: automation lanes on the timeline (curves live in clips).
- **Ще** — **Projects**: any number of beats in this browser (new, duplicate, rename, delete; the one open last opens next time; the old single autosave becomes "My beat"). **Share this beat** puts the whole project into the link (`#beat=…`, compacted and deflated, ~1 KB for a typical beat); opening such a link offers to save it as a new project and never touches the open one. Sampler audio stays on the device: a link keeps the steps and the sample's name. **Export file / Import file**: a `.groove` file (JSON) with the samples inside, for backups and moving between devices. Export: render the arrangement to WAV faster than real time, or record a live set; the list of keyboard shortcuts; install button
- **MIDI** (More, Chrome, Edge, Android) — notes play the chosen track, channel 10 plays the drums, REC records them. **Knobs and faders**: tap Learn next to a target (XY pad left–right / down–up, Master, the selected track's volume, pan, sends, brightness, length, tune, or any track's volume) and move a knob; with ● REC on, knob moves are recorded as automation like on-screen ones. **Tempo sync**: *Send clock* sends start / stop and 24 pulses per beat, timestamped to when the audio is heard, to the chosen output; *Follow clock* takes start / stop and the tempo (whole BPM, averaged over two beats) from other gear. Following is tempo-follow, not sample-accurate phase lock, and the browser needs one tap on Play first before it lets audio start from a MIDI message. Mappings and the sync choice are remembered per browser, not in the project. Tested with simulated devices only.
- **Keyboard** (by key position, so any layout works): Space play / stop, A W S E D F T G Y H U J K notes, Z / X octave, 1–8 track pads, R record, Ctrl/⌘+Z undo, +Shift redo
- Play / stop, BPM ± or tap the number to type it, tap tempo, undo / redo; project and samples autosave to IndexedDB (older saves are migrated); **works offline** after the first visit (service worker), installable PWA, the screen stays on while playing
- **Evolve** (Sound → Evolve, melodic and drum tracks) — breed sounds instead of dialling them in. Start from the current sound or from random: eight tiles, tap one to hear it on that track (through its devices and fader), ♥ the ones you like, **Breed** makes the next generation from them (children of the favourites, mutated by the **Mutation** slider; the favourites carry over untouched). **Use this sound** sets it as the track's own patch (one undo step, saved with the project; **Back to preset** returns); **Save to My presets** keeps it. A patch is the instrument's small numeric vector (oscillator, filter, envelope, FM ratio…), always clamped to safe ranges, so no tile is silent or deafening.
- **Generate** (Sound → Generate, bass / lead / chord / bell) — writes a ready line into the current clip, in the project's key, in one undo step. Pick a **style**, **1 / 2 / 4 bars** and a **density**, then **Generate** (same seed, so the same result) or **🎲 Roll again** (new seed; the seed is shown and can be typed to get a line back). Bass: Root pulse, Offbeat, Octave jump, Acid (slides and accents), Sub / dub — it lands on the clip's kick steps and on the roots of the clip's chords when there are any. Melody: Stepwise, Arpeggio, Hook (one bar repeated, the last bar answers), Sparse — strong beats land on chord tones and the phrase ends on a tone of the last chord. Chords: a diatonic progression (minor or major, one chord per bar; a chromatic key counts as minor) with Whole bar / Offbeat stabs / Syncopated rhythm, a seventh above 70 % density. Rule-based and offline, no model: it is a sketch to edit in the roll, not a composer. Checked by tests (in key, in range, no overlaps, deterministic), not by ear.
- **Voice** (Sound → Voice) — make a part with your mouth. Pick **Beatbox** or **Hum** and 1 / 2 / 4 bars, press Record: one bar of count-in with a click, then the take (use headphones so the click stays out of the microphone). Beatbox: sounds are found by their onsets, grouped by brightness into three clusters and named kick / snare / hat (darkest to brightest), then put on the 16th-note grid; the constant recording delay (±80 ms) is estimated and removed. Hum: pitch is read frame by frame (YIN), cleaned of octave blips, snapped to the project's key and folded into the selected track's range, with note lengths kept. You get a preview of the steps and a note about the shift; **Put in scene** writes the whole phrase in one undo step (it replaces those tracks' steps in the current scene). Limits: monophonic pitch only, a rough three-way drum classifier, and the delay is estimated rather than measured.
- **Motion** (Live → Motion; hidden where the browser has no motion sensors) — the phone as an instrument. **Turn on motion** (iOS asks for permission). **Tilt** moves the XY effect above (tilt right = right, top edge away = up; **Calibrate** takes the current pose as the centre). **Knock** — a sharp tap on the phone or on the table under it plays the selected instrument, louder knock = harder hit (and is written under REC like any pad). **Shake** mutates the selected instrument's sound (an Evolve patch, one undo step). Knocks are ignored for a moment after a shake. Not tested on real hardware: thresholds are set from synthetic readings, so expect to want them tuned.
- **Welcome tour** — a 17-step spotlight walk through every part (tabs, transport and REC, clips and arrangement, steps and automation, presets, effects chain, Evolve, Voice, mixer, play surface, XY, Motion, export). It opens by itself on the first visit only (remembered in `localStorage` as `groove.tour`) and can be replayed from **More → Show the tour again**; Esc skips, ←/→ move. It only highlights and switches tabs: it never changes the project or starts sound. It is not shown in automated browsers (`navigator.webdriver`), so scripted checks are not blocked.
- **Link preview** — `index.html` carries the Open Graph and Twitter Card tags (title, description, a 1200×630 `og-image.png`, locale, alt text) and schema.org `WebApplication` JSON-LD, so a pasted link shows a card in Telegram, Slack, X, Facebook, LinkedIn, iMessage and WhatsApp. Crawlers need absolute URLs: `%SITE_URL%` is filled in at build time from the `SITE_URL` env var (default `https://sourcingdenis.github.io/groove/`; set it for a custom domain, e.g. `SITE_URL=https://example.com/ npm run build`). The card is not cached offline. To redraw it after the UI changes: run `npm run dev`, then `node scripts/make-og.mjs` (needs Playwright with Chromium; it is not a project dependency) and commit `public/og-image.png`. Social networks cache previews for a long time: after a deploy, re-scrape in the Facebook Sharing Debugger / LinkedIn Post Inspector; Telegram refreshes via @WebpageBot.
- **Share** (More → Share Groove) — opens the system share sheet with the app's link (no query or hash); where the browser has none (most desktops) it copies the link and says so, and if even that is refused it shows the link to copy by hand. What people then see in the chat is the Open Graph card from *Link preview*.

## Deploy

GitHub Actions (`.github/workflows/ci.yml`) runs tests, type checks and the build on every push, and on the default branch publishes `dist/` to GitHub Pages. Pages must be switched on once: repository **Settings → Pages → Source: GitHub Actions**. The build uses relative URLs, so it works at any path.

## Layout

```
src/model.ts          project / pattern / track types and the default project
src/notes.ts          note names, chord shapes
src/presets.ts        instrument presets, drum kits
src/engine/           sequencer.ts (pure: pattern + position -> triggers, polymeter, slide / fill / locks, ratchet / probability / nudge / arp expansion, live-hit quantising), instruments.ts, engine.ts (Tone), samples.ts, context.ts
src/live/             perform.ts (pads, keys and MIDI -> sound + recording), input.ts (pure keyboard and MIDI parsing), midimap.ts (pure CC mapping, clock follower), midi.ts (Web MIDI: learn, clock in / out)
src/projects.ts       beat links (#beat=) and .groove files
src/pwa/              pwa.ts (service worker registration, update prompt, install, wake lock), sw-template.js; sw-plugin.ts writes sw.js at build time
src/export/           wav.ts (encoder), render.ts (Tone.Offline render)
src/store/            store.ts (commands + undo), persist.ts (IndexedDB: projects, samples, presets), library.ts (switching projects)
src/ui/               Svelte components
tests/                vitest
```

## Design notes

- One transport callback per 16th note reads the live project and triggers every audible track. It never touches the DOM; the playhead is updated through `Tone.Draw`.
- Tone's monophonic synths throw if retriggered while still ringing out, so each drum voice is a small rotating pool (`instruments.ts`). The hat is filtered noise because `MetalSynth` failed above ~200 BPM.
- `Tone.Offline` restores the global context as soon as rendering starts, so anything created inside a transport callback (sampler sources) is given its context explicitly. `Project` goes through a JSON round-trip before rendering because Svelte `$state` proxies can't be `structuredClone`d.
- Sidechain is gain automation on a per-track input gain, scheduled from the kick's own hit time, so it is sample-accurate and renders offline identically.
- Chrome stops pulling an all-silent graph and MediaRecorder then never reports it started, so a silent mix couldn't be recorded; the recorder gets a -120 dB oscillator to keep the stream alive.
- Slide: a note followed by a sliding step is started without a release; the sliding step moves the same voice's pitch (`setNote` with portamento), and any step that doesn't continue the glide releases it.
- Parameter locks are applied per hit: the filter is set at the hit's own audio time, so the next plain hit restores the track's sound; locked sends go back on the next step.
- Live recording places a hit by the audio clock minus the output latency, against the last few steps played. A hit that lands on the step not yet scheduled is marked so the sequencer doesn't play it a second time.
- The service worker precaches every built file (cache name = hash of the build) and serves the page network-first; a new version waits until you tap "Оновити".
- iOS: `Tone.start()` runs from the Play tap and `navigator.audioSession.type = 'playback'` keeps the silent switch from muting audio.

## Roadmap

Stems export, MIDI note out, automation lanes on the arrangement, sharing sampler audio, a soft clipper after the limiter (very dense patterns can touch 0 dBFS).

## Desktop layout

Wide screens with a mouse (≥1024 px, `hover: hover`, `pointer: fine`) get a separate desktop shell
(`src/ui/desktop/DesktopShell.svelte`) instead of the phone layout: a top bar with the transport, a left rail
(Session / Mixer / Live / More), the clip grid in the main area, a resizable editor dock below it
(step grid or piano roll plus automation, the dock height is remembered), and a right inspector with the
sound panels (presets, Evolve, Voice, devices, sampler). Clicking a clip launches it and shows it in the dock;
right-click opens the clip menu. The phone layout is untouched; both share one store and engine, and the
panes are the same components. Override the choice in More → Layout (Auto / Desktop / Mobile).

## Visuals (Lumen)

A WebGL scene that moves with the music: **Visuals** in the desktop rail, or More → Open visuals on a phone.
`src/visual/signal.ts` turns the analyser (bass/mid/high, spectral flux, beat) and the sequencer's own hits
(`engine.onHit`, so a kick is a kick, not a guess) into smooth envelopes, and a map (`DEFAULT_MAP`: kick → zoom,
bass → warp, brightness → hue, highs → glitch, …) turns those into scene parameters. Scenes are fragment shaders
in `src/visual/shaders.ts` (Kaleido, Bloom) with four palettes and an intensity slider; full-screen is one tap.
Without WebGL it falls back to a plain Canvas2D version, it pauses when the tab is hidden, lowers its own
resolution when frames get slow, and keeps envelopes on a bounded slope (≤ 3 flashes/s, soft) for photosensitive viewers.
