/** The site's text: the stages of the feature map and one story per feature. Call inside a component so the language switch re-renders it. */
import { tl } from '../../i18n.svelte';

export type StageId = 'spark' | 'build' | 'shape' | 'play' | 'keep';

export interface Stage { id: StageId; n: string; title: string; text: string }

export interface Feature {
  id: string;
  stage: StageId;
  title: string;
  /** one line on the map */
  short: string;
  lead: string;
  items: { t: string; d: string }[];
  /** where it lives in the app on a computer or tablet, view by view */
  where: string[];
  /** where it lives in the phone's simple interface */
  phone: string[];
  /** a short recipe */
  steps: string[];
}

/** Order of the stories: the map reads left to right, the pages page through in the same order. */
export const FEATURE_IDS = ['generate', 'voice', 'clips', 'steps', 'sound', 'arrange', 'mix', 'perform', 'keep'] as const;

export function stages(): Stage[] {
  return [
    { id: 'spark', n: '01', title: tl('Spark'), text: tl('Start from a mood or your voice') },
    { id: 'build', n: '02', title: tl('Build'), text: tl('Clips, notes and sounds') },
    { id: 'shape', n: '03', title: tl('Shape'), text: tl('Song structure and mix') },
    { id: 'play', n: '04', title: tl('Perform'), text: tl('Perform it live') },
    { id: 'keep', n: '05', title: tl('Keep'), text: tl('Export and share') },
  ];
}

export function features(): Feature[] {
  return [
    {
      id: 'generate',
      stage: 'spark',
      title: tl('Generate in a mood'),
      short: tl('Drums, bass, chords and melody that fit together'),
      lead: tl('Pick a mood — anxious, nostalgic, obscure, melancholy or hypnotic — and Groove writes a part in it and plays it to you before anything changes. Keep it, roll again, or lock the lines you like.'),
      items: [
        { t: tl('Five moods, not genres'), d: tl('Each mood has its own harmony, melodic language and groove: the flat second and rushed hats of Anxious, the major sevenths and lazy snare of Nostalgic.') },
        { t: tl('Hear it first'), d: tl('The part loops over what the scene already has, through the track’s own sound and effects. Use puts it in a new clip; your clips are never written over.') },
        { t: tl('Generate all'), d: tl('Chords, bass, melody and drums in one go, from one progression. 🔒 keeps a line while 🎲 re-rolls the others around it.') },
        { t: tl('Part by part, on a phone'), d: tl('The take is drawn on the roll as dashed notes. Beat, bass, chords, lead, bells, in order: each part fits the ones already in the scene.') },
        { t: tl('Similar and Melody first'), d: tl('On a phone, ≈ Similar changes a note or two and keeps the rest. Melody first turns the order round: chords and bass are found under your tune.') },
        { t: tl('Start from a style'), d: tl('Techno, Dub techno, Acid, Hard techno, Industrial, Breaks, Minimal, Electro, House, Hip-hop, Lo-fi, Trap or Dark ambient: a new project with a seeded beat in the genre’s tempo and key.') },
      ],
      where: [tl('Clips'), tl('Generate')],
      phone: [tl('Clips'), tl('Notes'), tl('Generate')],
      steps: [tl('Choose a melodic or drum track'), tl('Pick a mood, a shape and 1 to 8 bars'), tl('Press Generate, listen, then Use')],
    },
    {
      id: 'voice',
      stage: 'spark',
      title: tl('Beatbox and hum'),
      short: tl('Your voice becomes steps and samples'),
      lead: tl('Make a part with your mouth. Beatbox a rhythm and it becomes kick, snare and hat steps; hum a tune and it becomes notes in the project key. Or record your voice and turn it into a vocoder choir.'),
      items: [
        { t: tl('Beatbox → drums'), d: tl('Sounds are found by their onsets, sorted dark to bright into kick, snare and hat, and placed on the 16th-note grid.') },
        { t: tl('Hum → melody'), d: tl('Pitch is read frame by frame, snapped to the key and folded into the track’s range, with note lengths kept.') },
        { t: tl('Hum → drums'), d: tl('The rhythm of a hummed tune becomes a beat: low notes kick, middle snare, high hat.') },
        { t: tl('Vocal FX'), d: tl('Vocoder, robot, pitch, drive, filter, chorus, echo and reverb on a recorded take, then into the sampler.') },
      ],
      where: [tl('Clips'), tl('Sound'), tl('Voice')],
      phone: [tl('Instrument icon'), tl('Knobs'), tl('Effects, Evolve, sampler'), tl('Voice')],
      steps: [tl('Put on headphones so the click stays out of the microphone'), tl('Choose Beatbox or Hum and the length'), tl('Record after the count-in, then Put in scene')],
    },
    {
      id: 'clips',
      stage: 'build',
      title: tl('Clips and scenes'),
      short: tl('Launch loops like a live set'),
      lead: tl('The clip grid is where a jam starts. Columns are tracks, rows are scenes. Launch one clip or a whole row on the next bar and let tracks of different lengths drift against each other.'),
      items: [
        { t: tl('Launch on the beat'), d: tl('Clips start on the next beat, bar or 2–4 bars, so changes always land in time.') },
        { t: tl('Scenes'), d: tl('A row of clips is a scene: launch it in one tap, sixteen of them per project.') },
        { t: tl('Follow actions'), d: tl('After a few bars a track can move on by itself — to the next, a random or another clip — with a chance you set.') },
        { t: tl('Up to 64 tracks'), d: tl('Kick, closed and open hat, snare, clap and tom on channels of their own, bass, lead, chord pad, FM bell and sampler, renamed and reordered as you like.') },
      ],
      where: [tl('Clips')],
      phone: [tl('Clips')],
      steps: [tl('Tap an empty slot to make a clip'), tl('Press Play, then tap clips to launch them'), tl('Tap a scene button to switch the whole row')],
    },
    {
      id: 'steps',
      stage: 'build',
      title: tl('Steps and piano roll'),
      short: tl('Program every note in detail'),
      lead: tl('A step grid for drums and a piano roll for melodic tracks — on a phone, one roll for everything, with a row per drum. Every step can carry chance, ratchets, slides, accents and its own sound, so a short loop keeps changing.'),
      items: [
        { t: tl('Step editor'), d: tl('Hold a step: velocity, probability, nudge, ratchet 1–4×, slide, accent and chords from the key.') },
        { t: tl('Conditions and cycles'), d: tl('Play a step only with FILL, only on the first pass, or on pass 3 of every 4.') },
        { t: tl('Polymeter'), d: tl('Patterns of 16, 32, 64 or 128 steps, and every track can have its own length — a 12-step hat against a 16-step bar.') },
        { t: tl('Automation'), d: tl('Draw a curve for any fader, knob or effect under the clip, or record it by moving controls while playing.') },
        { t: tl('Quantize, even later'), d: tl('Recorded notes remember how you played them: pull them to the grid by 0–100 %, before or after the take, and back again.') },
        { t: tl('Develop'), d: tl('Invert, play backwards, twice as slow or fast; four or eight variations as different as they can be; kick and bass as one line, one drum at a time, a melody split between two instruments.') },
        { t: tl('Freeze to audio'), d: tl('Render a clip onto a sampler track and mute the original: commit and move on.') },
      ],
      where: [tl('Clips'), tl('Step')],
      phone: [tl('Clips'), tl('Notes')],
      steps: [tl('Tap steps to switch them on, drag to paint'), tl('Hold a step to open its editor'), tl('On a melodic track switch Steps → Roll for long notes')],
    },
    {
      id: 'sound',
      stage: 'build',
      title: tl('Sounds and effects'),
      short: tl('Instruments, sampler, effects, evolution'),
      lead: tl('Eight instruments with presets and macros, a sampler that slices any file or microphone take, a chain of up to six effects per track — and Evolve, which breeds new sounds from the ones you like.'),
      items: [
        { t: tl('Presets and kits'), d: tl('Drum kits 808+, 909+, Techno+, Lo-fi+, 808, 909, Lo-fi and Techno (with a clap, rim and open hat); kicks Techno, Hard and Sub; bass Saw, Sub, Reese, Pluck, Acid, Offbeat and EBM; a Dub stab chord; wide stereo versions marked + with a Supersaw, Strings and an E-piano; leads, pads, bells and your own saved sounds.') },
        { t: tl('Draw a wave'), d: tl('Draw one cycle with a finger, bend it, or raise its harmonics one by one. Notes that sound change under your hand.') },
        { t: tl('Wavetables, FM and folding'), d: tl('Six wavetables to travel through, FM with its own ratio, a wavefolder, ring modulation and moving pulse width: two at a time under one finger.') },
        { t: tl('Layers and movement'), d: tl('A second oscillator, computed choirs, breath, bowed metal and tape under the note, and an LFO that starts with every note.') },
        { t: tl('Knobs and pads'), d: tl('Tune, length, brightness, volume, pan, delay, reverb and sidechain on round knobs, with pads to hear the sound as you turn them. Double-tap a knob to reset it.') },
        { t: tl('Sampler'), d: tl('Load a file or record from the microphone, slice it into 4, 8 or 16 and put slices on steps.') },
        { t: tl('Effect chain'), d: tl('EQ, compressor, filter, saturator, delay, reverb and chorus: reorder them, bypass without clicks, hear them in exports.') },
        { t: tl('Evolve'), d: tl('Eight variations to audition; ♥ the good ones and Breed the next generation from them.') },
      ],
      where: [tl('Clips'), tl('Sound')],
      phone: [tl('Instrument icon'), tl('Presets'), tl('Knobs')],
      steps: [tl('Select a track'), tl('Pick a preset, then shape it with the sliders'), tl('Add a device or open Evolve')],
    },
    {
      id: 'arrange',
      stage: 'shape',
      title: tl('Arrangement'),
      short: tl('Turn a jam into a song'),
      lead: tl('Lay scenes out on a timeline of up to 160 bars and play the whole thing from bar one. Or just jam: Record launches writes what you play in the clip grid onto the timeline.'),
      items: [
        { t: tl('Blocks'), d: tl('Place a scene’s clip on any bar; drag to move it, drag its edge to stretch it, duplicate or delete.') },
        { t: tl('Record launches'), d: tl('While you launch clips, every bar is written to the timeline — one take, one undo.') },
        { t: tl('Loop a section'), d: tl('Drag across the bar numbers to loop part of the song while you work on it.') },
        { t: tl('Song mode'), d: tl('With Arrangement on, Play runs the timeline; launching a clip by hand jumps back to the jam.') },
        { t: tl('Arrange by taking away'), d: tl('Fill everything puts every clip on every bar at once; then Erase cuts what is not needed. Or start from a layering form, and mark sections from a form: build and drop, verse and chorus, rise, peak and resolve.') },
        { t: tl('Endings and one-offs'), d: tl('Loop the last bar, strip the tracks away one by one, or stop on one hit; make a bar change once, drop the drums for a bar or leave it silent.') },
      ],
      where: [tl('Song')],
      phone: [tl('Map'), tl('Song')],
      steps: [tl('Pick a scene with ◀ ▶'), tl('Tap an empty bar to place it, or + Add to end'), tl('Turn Arrangement on and press Play')],
    },
    {
      id: 'mix',
      stage: 'shape',
      title: tl('Mixer'),
      short: tl('Balance, space and pump'),
      lead: tl('Channel strips in track colours, with faders in dB, pan, delay and reverb sends, and sidechain ducking from the kick. A master strip with its own compressor holds it together.'),
      items: [
        { t: tl('Faders in dB'), d: tl('0 dB at three quarters of the travel, +6 at the top; tap the number to return to 0.') },
        { t: tl('A fader per instrument'), d: tl('On a phone: one tall fader per instrument, every drum of the kit included, with mute and solo; double-tap for 0 dB.') },
        { t: tl('Sends'), d: tl('Shared delay and reverb returns, so every track sits in the same space.') },
        { t: tl('Sidechain'), d: tl('Duck any track from the kick for a pumping groove, with an adjustable release.') },
        { t: tl('Master'), d: tl('Output meter, compressor gain reduction, swing, and a metronome that never ends up in a recording.') },
      ],
      where: [tl('Mix')],
      phone: [tl('Mix')],
      steps: [tl('Play a scene'), tl('Pull the faders until kick and bass sit right'), tl('Send pads to the reverb, sidechain the bass')],
    },
    {
      id: 'perform',
      stage: 'play',
      title: tl('Play live'),
      short: tl('Pads, keys, XY pad, motion and MIDI'),
      lead: tl('Groove is an instrument, not only an editor. Play pads and a keyboard in the current key, throw effects with the XY pad, switch mute scenes on the bar — and record all of it into the pattern.'),
      items: [
        { t: tl('Play surface'), d: tl('A pad per track, a keyboard in key for melodic tracks, sampler slices as pads. Multi-touch.') },
        { t: tl('Capture'), d: tl('Played something good with nothing recording? Capture turns the last phrase into a clip.') },
        { t: tl('XY pad, FILL and repeat'), d: tl('Filter, delay throw and reverb wash under one finger; hold FILL, or repeat in 1/4, 1/8 and 1/16.') },
        { t: tl('Motion'), d: tl('Tilt the phone to move the effect, knock on it to hit a drum, shake it to mutate the sound.') },
        { t: tl('Visuals'), d: tl('Pictures that move with the music: Groove’s, or anything the computer or an audio input plays. A clean window for the projector.') },
        { t: tl('MIDI'), d: tl('Play notes from a controller, learn knobs, send or follow a tempo clock.') },
        { t: tl('Into Ableton Live'), d: tl('On a Mac, Groove Link plays Groove’s notes straight into Live, a channel per track, and turns your iPhone into a controller for it.') },
      ],
      where: [tl('Pads')],
      phone: [tl('Pads')],
      steps: [tl('Press Record notes: one bar is counted in'), tl('Play pads or keys: the notes land on the grid'), tl('Hold the XY pad for a build-up')],
    },
    {
      id: 'keep',
      stage: 'keep',
      title: tl('Keep and share'),
      short: tl('WAV, stems, links and projects'),
      lead: tl('Your beats live in this browser, work offline and leave as a file when you want. Render a WAV faster than real time, export stems, or send a beat as a single link.'),
      items: [
        { t: tl('Render and stems'), d: tl('The whole arrangement to WAV, or one WAV per track in a ZIP, each through the same mix.') },
        { t: tl('On to Ableton Live'), d: tl('A Live project with your scenes, clips and arrangement: every track as sound and as notes. Unzip it and open the .als file in Live 11.3 or later. Groove’s synths stay here: put your own instrument on a MIDI track.') },
        { t: tl('Record a live set'), d: tl('Capture everything you play and mix, straight to a WAV.') },
        { t: tl('Share as a link'), d: tl('A whole beat fits in about a kilobyte of link; whoever opens it gets it as a new project.') },
        { t: tl('Projects, offline'), d: tl('Any number of beats, saved as you go; a .groove file for backups; installable, no network needed.') },
      ],
      where: [tl('Export'), tl('Project menu')],
      phone: ['⋯', tl('Share and export')],
      steps: [tl('Press Export in the top bar'), tl('Render a WAV or export stems'), tl('Or send the whole beat as a link')],
    },
  ];
}

export interface Chapter { kicker: string; title: string; text: string; /** feature pages that tell more */ links: string[] }

/** The scroll story on the start page, one entry per chapter of `story/place.ts`. */
export function story(): Chapter[] {
  return [
    {
      kicker: tl('Idea'), title: tl('Hum it, beatbox it, or let Groove suggest'), links: ['voice', 'generate'],
      text: tl('A take from the microphone becomes drum steps or notes in your key. Generate adds the parts around it in the mood you pick, and plays them to you before anything is written.'),
    },
    {
      kicker: tl('Clips'), title: tl('Every part becomes a clip you can launch'), links: ['clips'],
      text: tl('Columns are tracks, rows are scenes. Press a scene and its whole row waits for the bar line, then takes over in time.'),
    },
    {
      kicker: tl('Notes'), title: tl('Go in as deep as a single step'), links: ['steps'],
      text: tl('Steps for drums, a piano roll for melodies, with chance, ratchets and slides on any note. When the loop gets stale, Develop turns it upside down, backwards or into variations.'),
    },
    {
      kicker: tl('Sound'), title: tl('Shape the sound, or breed a new one'), links: ['sound'],
      text: tl('Draw a wave with your finger, send it through wavetables and FM, and add up to six effects on every track. In Evolve you mark the sounds you like, and the next generation grows from them.'),
    },
    {
      kicker: tl('Song'), title: tl('Lay the scenes out and it is a song'), links: ['arrange'],
      text: tl('Put scenes on a timeline of up to 160 bars, or record your launches straight onto it. Mark sections, cut what is not needed, add an ending.'),
    },
    {
      kicker: tl('Mix'), title: tl('Make room for the kick'), links: ['mix'],
      text: tl('Faders in dB, shared delay and reverb, and sidechain that dips the bass and chords on every kick.'),
    },
    {
      kicker: tl('Perform'), title: tl('Play it like an instrument'), links: ['perform'],
      text: tl('Pads and keys in the right scale, filter and delay under one finger, a MIDI controller if you have one. Forgot to press record? Capture keeps the phrase you just played.'),
    },
    {
      kicker: tl('Keep'), title: tl('Take it with you'), links: ['keep'],
      text: tl('Render the song to WAV, export a file per track, or send the whole beat as a link that opens as a project.'),
    },
  ];
}

export interface Concept { n: string; title: string; text: string; where: string }

/** The mental model in four ideas, in the order you meet them. */
export function concepts(): Concept[] {
  return [
    {
      n: '1', where: tl('Clips'),
      title: tl('A clip is a loop on one track'),
      text: tl('The grid has a column per track and a row per scene. Each cell is a clip: a short pattern for that track. Tap one and it starts on the next bar line, in time with everything already playing. A scene button launches a whole row.'),
    },
    {
      n: '2', where: tl('Steps'),
      title: tl('Steps are the notes'),
      text: tl('Open a clip and tap the steps to place hits; drag to paint. Hold a step to give it its own velocity, chance, ratchet or nudge. Melodic tracks also have a piano roll with note lengths, and every track can have its own length, so a 12-step hat drifts against a 16-step bar.'),
    },
    {
      n: '3', where: tl('Sound'),
      title: tl('A sound is a preset, three knobs and a chain'),
      text: tl('Each track has a preset (kit, bass, pad, bell…), the macros Tune, Length and Brightness, and up to six effects: EQ, compressor, filter, saturator, dub delay, reverb, chorus. Let the kick duck the bass and chords for the pump of a club mix.'),
    },
    {
      n: '4', where: tl('Song'),
      title: tl('Scenes become a song'),
      text: tl('Launch scenes live, or place their clips on the timeline (up to 160 bars) and play the song back. Record your moves as automation, then export a WAV, or one file per track.'),
    },
  ];
}

/** A recipe a newcomer can follow without reading anything else. */
export function firstBeat(): string[] {
  return [
    tl('Open Groove and pick a style: a new project opens with a beat in it. Press ▶ (or Space).'),
    tl('In Clips, click a clip to launch it, and click an empty slot to make a new one.'),
    tl('The steps of the clip are under the grid. Click cells to move the kick, snare and hats; hold a step for velocity, chance and ratchet.'),
    tl('On an empty clip press Generate: pick a mood, listen, and press Use to write bass, chords or a melody that fit.'),
    tl('Open Pads, press Record notes and play the pads or the keyboard on top; what you play is written into the clip.'),
    tl('Lay the scenes out in Song, then render a WAV from the Record menu, or share the beat as a link from the project menu.'),
  ];
}

/** The same first beat on a phone: the map, the clips and their notes, everything else under ⋯. */
export function firstBeatPhone(): string[] {
  return [
    tl('Open Groove on your phone and tap a style: its beat starts playing.'),
    tl('You land on the map: drag the amber dot, and the music flows from place to place.'),
    tl('Tap Clips at the bottom, then a coloured clip to launch it. The strip under the grid opens its notes and sound.'),
    tl('Tap the grid to add or remove notes; on Drums each row is a drum.'),
    tl('Tap ✦ Generate to write a bass line or a melody in a mood.'),
    tl('Tap the instrument icon at the top of a column to change the sound or turn its knobs.'),
    tl('Back on the Map, tap Route for me: the way through the places is your song.'),
    tl('Open ⋯ → Share and export to send a link, or to make audio and share it.'),
  ];
}

/** [keys, what they do] for the cheat sheet. */
export function shortcuts(): [string, string][] {
  return [
    ['Space', tl('Play / stop')],
    ['A W S E D F T G Y H U J K', tl('Play notes (by key position, any layout)')],
    ['Z  X', tl('Octave down / up')],
    ['1 – 9', tl('Hit the pad of track 1–9')],
    ['R', tl('Record')],
    ['Ctrl / ⌘ + Z', tl('Undo (add Shift to redo)')],
    ['Shift + ?', tl('All the shortcuts, and the keys of Ableton Live')],
  ];
}
