import { defaultProject, emptyPattern, LENGTHS, NEW_BARS, type DeviceKind, type Key, type Lfo, type Project, type TrackKind } from '../model';
import { Store } from '../store/store';
import { generateScene, newSeed, type MoodId, type PartKind } from './generate';
import { RANGE } from './phrase';
import { kitParts } from '../tracks';
import { spreadBeat } from './kit';

/** A style to start a project from: tempo, key, a mood and the shape of each part. */
export interface Genre {
  id: string;
  label: string;
  bpm: number;
  key: Key;
  density: number;
  swing: number;
  /** the mood every part is generated in */
  mood: MoodId;
  styles: Partial<Record<PartKind, string>>;
  /** the sound the style needs: a drum kit, presets and levels per track kind, effects on a track in their order */
  sound: {
    kit: string;
    presets: Partial<Record<TrackKind, string>>;
    mix?: Partial<Record<TrackKind, TrackSound>>;
    fx?: { kind: TrackKind; device: DeviceKind; params: Record<string, number> }[];
    /** what moves by itself */
    lfos?: ({ kind: TrackKind } & Omit<Lfo, 'id' | 'on'>)[];
  };
}

/** What a style changes on a track besides its preset: the strip, the sidechain and the sound's macros. */
export type TrackSound = Partial<Record<'vol' | 'pan' | 'sendA' | 'sendB' | 'duck' | 'tone' | 'decay', number>>;

export const GENRES: Genre[] = [
  {
    id: 'techno', label: 'Techno', bpm: 130, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'hypnotic',
    styles: { drums: 'straight', bass: 'pulse', chords: 'pulse', melody: 'ostinato' },
    sound: {
      kit: 'techx', presets: { bass: 'offbeatx', lead: 'squarex', chord: 'stabx', bell: 'marimbax' },
      mix: {
        kick: { vol: -3 }, hat: { vol: -13 },
        bass: { vol: -6, duck: 0.7 }, chord: { vol: -5, duck: 0.7 }, lead: { vol: -18, tone: 0.55, duck: 0.3 },
      },
      fx: [
        { kind: 'chord', device: 'reverb', params: { decay: 2.8, lowcut: 300, highcut: 5000, mix: 0.3 } },
        { kind: 'lead', device: 'delay', params: { time: 2, feedback: 0.45, damp: 3500, thin: 300, mode: 1, mix: 0.3 } },
      ],
      lfos: [{ kind: 'lead', target: 'tone', shape: 'sine', rate: 64, depth: 0.3 }],
    },
  },
  {
    id: 'house', label: 'House', bpm: 124, key: { root: 0, scale: 'minor' }, density: 0.65, swing: 0.1, mood: 'nostalgic',
    styles: { drums: 'straight', bass: 'kick', chords: 'push', melody: 'arp' },
    sound: {
      kit: '909x', presets: { bass: 'sawx', lead: 'softx', chord: 'epianox', bell: 'marimbax' },
      mix: {
        hat: { vol: -13 }, bass: { vol: -5, tone: 0.7, duck: 0.6 },
        chord: { vol: -8, duck: 0.7 }, lead: { vol: -18, sendA: 0.25 },
      },
      fx: [{ kind: 'chord', device: 'chorus', params: { rate: 0.8, depth: 0.45, mix: 0.4 } }],
      lfos: [{ kind: 'chord', target: 'pan', shape: 'triangle', rate: 32, depth: 0.25 }],
    },
  },
  {
    id: 'hiphop', label: 'Hip-hop', bpm: 88, key: { root: 5, scale: 'dorian' }, density: 0.6, swing: 0.15, mood: 'melancholy',
    styles: { drums: 'broken', bass: 'walk', chords: 'pad', melody: 'motif' },
    sound: {
      kit: '808x', presets: { snare: 'lofix', bass: 'subx', lead: 'softx', chord: 'epianox', bell: 'glassx' },
      mix: {
        kick: { vol: -2 }, snare: { vol: -6 }, hat: { vol: -14, tone: 0.85 },
        bass: { vol: -10, duck: 0.35 }, chord: { vol: -6, tone: 0.62, duck: 0.3 }, lead: { vol: -20, tone: 0.6 },
      },
      fx: [{ kind: 'snare', device: 'sat', params: { type: 0, drive: 0.3, out: -2, mix: 0.5 } }],
    },
  },
  {
    id: 'lofi', label: 'Lo-fi', bpm: 78, key: { root: 2, scale: 'major' }, density: 0.55, swing: 0.2, mood: 'nostalgic',
    styles: { drums: 'half', bass: 'walk', chords: 'push', melody: 'motif' },
    sound: {
      kit: 'lofix', presets: { bass: 'subx', lead: 'softx', chord: 'epianox', bell: 'marimbax' },
      // everything a little dull and a little out of tune, like a worn tape
      mix: {
        kick: { vol: -2 }, hat: { vol: -14 }, bass: { vol: -10, tone: 0.5, duck: 0.35 },
        chord: { vol: -6, tone: 0.5, duck: 0.35 }, lead: { vol: -20, tone: 0.5 }, bell: { tone: 0.55 },
      },
      fx: [
        { kind: 'chord', device: 'sat', params: { type: 0, drive: 0.2, out: -1, mix: 0.4 } },
        { kind: 'chord', device: 'chorus', params: { rate: 0.6, depth: 0.7, mix: 0.45 } },
        { kind: 'lead', device: 'chorus', params: { rate: 0.5, depth: 0.6, mix: 0.4 } },
        // the drums came off an old sampler
        { kind: 'snare', device: 'crush', params: { bits: 8, rate: 11000, mix: 0.5 } },
        { kind: 'hat', device: 'crush', params: { bits: 8, rate: 13000, mix: 0.4 } },
      ],
      // the tremolo of an electric piano
      lfos: [{ kind: 'chord', target: 'vol', shape: 'sine', rate: 4, depth: 0.2 }],
    },
  },
  {
    id: 'trap', label: 'Trap', bpm: 140, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'anxious',
    styles: { drums: 'half', bass: 'drone', chords: 'pad', melody: 'motif' },
    sound: {
      kit: '808x', presets: { snare: 'clapx', bass: '808x', lead: 'softx', chord: 'stringsx', bell: 'bellx' },
      // the bass is the long 808: the kick only knocks in front of it
      mix: {
        kick: { vol: -1, decay: 0.2 }, snare: { vol: -6 }, hat: { vol: -14 },
        bass: { vol: -10, decay: 0.8, duck: 0.7 }, chord: { vol: -10, tone: 0.6, duck: 0.3 }, lead: { vol: -18, sendB: 0.25 },
      },
      fx: [{ kind: 'lead', device: 'delay', params: { time: 2, feedback: 0.35, damp: 3000, thin: 300, mode: 1, mix: 0.25 } }],
    },
  },
  {
    id: 'darkwave', label: 'Dark ambient', bpm: 70, key: { root: 4, scale: 'minor' }, density: 0.5, swing: 0, mood: 'obscure',
    styles: { drums: 'poly', bass: 'drone', chords: 'swell', melody: 'fragments' },
    sound: {
      kit: 'lofix', presets: { kick: 'deepx', snare: 'rimx', bass: 'reesex', lead: 'softx', chord: 'stringsx', bell: 'glassx' },
      mix: {
        snare: { vol: -4 }, hat: { vol: -17 },
        bass: { vol: -12, tone: 0.42, duck: 0.3 }, chord: { vol: -9, tone: 0.5, duck: 0.2 }, lead: { vol: -18, tone: 0.55, sendA: 0.3 },
      },
      fx: [
        { kind: 'snare', device: 'reverb', params: { decay: 5, lowcut: 400, highcut: 4000, mix: 0.45 } },
        { kind: 'chord', device: 'reverb', params: { type: 2, decay: 7, lowcut: 200, highcut: 3500, mix: 0.5 } },
        { kind: 'lead', device: 'reverb', params: { type: 2, decay: 5, lowcut: 300, highcut: 5000, mix: 0.4 } },
      ],
      lfos: [
        { kind: 'chord', target: 'tone', shape: 'sine', rate: 128, depth: 0.35 },
        { kind: 'lead', target: 'pan', shape: 'triangle', rate: 64, depth: 0.5 },
      ],
    },
  },
  {
    // after Carl Finlow: a syncopated 808 under short bass notes, cold wide chords and a line that calls and answers
    id: 'electro', label: 'Electro', bpm: 126, key: { root: 6, scale: 'minor' }, density: 0.6, swing: 0, mood: 'melancholy',
    styles: { drums: 'electro', bass: 'pulse', chords: 'swell', melody: 'callresponse' },
    sound: {
      kit: '808x', presets: { bass: 'ebmx', lead: 'digitalx', chord: 'wavepadx', bell: 'bellx' },
      mix: {
        kick: { vol: -2 }, snare: { vol: -5 }, hat: { vol: -13 },
        bass: { vol: -7, tone: 0.6, duck: 0.45 }, chord: { vol: -11, tone: 0.6, duck: 0.3 }, lead: { vol: -18, sendB: 0.2 },
      },
      fx: [
        { kind: 'chord', device: 'phaser', params: { rate: 0.12, depth: 2.5, base: 350, mix: 0.35 } },
        { kind: 'lead', device: 'delay', params: { time: 2, feedback: 0.4, damp: 3800, thin: 350, mode: 1, mix: 0.25 } },
      ],
      lfos: [{ kind: 'chord', target: 'tone', shape: 'sine', rate: 64, depth: 0.25 }],
    },
  },
  // the underground ones: each brings the sound it needs, not just a tempo
  {
    id: 'dubtechno', label: 'Dub techno', bpm: 122, key: { root: 2, scale: 'minor' }, density: 0.4, swing: 0, mood: 'hypnotic',
    styles: { drums: 'straight', bass: 'drone', chords: 'push', melody: 'fragments' },
    sound: {
      kit: 'techx', presets: { kick: 'deepx', bass: 'subx', lead: 'softx', chord: 'stabx', bell: 'glassx' },
      mix: {
        kick: { vol: -3 }, hat: { vol: -15 },
        bass: { vol: -12, tone: 0.6, duck: 0.6 }, chord: { vol: -4, tone: 0.6, duck: 0.5 }, lead: { vol: -20, tone: 0.5, sendB: 0.3 },
      },
      // the whole genre is a short chord into a long, dark echo
      fx: [
        { kind: 'chord', device: 'delay', params: { time: 3, feedback: 0.68, damp: 2400, thin: 220, mode: 1, tape: 0.5, mix: 0.5 } },
        { kind: 'chord', device: 'reverb', params: { type: 2, decay: 4, lowcut: 250, highcut: 3500, mix: 0.25 } },
      ],
      lfos: [{ kind: 'chord', target: 'tone', shape: 'sine', rate: 64, depth: 0.4 }],
    },
  },
  {
    id: 'acid', label: 'Acid techno', bpm: 134, key: { root: 9, scale: 'pentaMinor' }, density: 0.75, swing: 0, mood: 'hypnotic',
    styles: { drums: 'straight', bass: 'pulse', chords: 'pulse', melody: 'sequence' },
    sound: {
      kit: '909x', presets: { bass: 'acid303', lead: 'squarex', chord: 'stabx', bell: 'marimbax' },
      // the bass line is the lead here
      mix: {
        kick: { vol: -3 }, hat: { vol: -13 },
        bass: { vol: -6, duck: 0.35 }, chord: { vol: -6, duck: 0.6 }, lead: { vol: -20, tone: 0.5, duck: 0.3 },
      },
      fx: [{ kind: 'bass', device: 'delay', params: { time: 2, feedback: 0.35, damp: 5000, thin: 300, mode: 1, mix: 0.22 } }],
    },
  },
  {
    id: 'hardtechno', label: 'Hard techno', bpm: 148, key: { root: 9, scale: 'phrygian' }, density: 0.8, swing: 0, mood: 'anxious',
    styles: { drums: 'straight', bass: 'kick', chords: 'pulse', melody: 'ostinato' },
    sound: {
      kit: 'techx', presets: { kick: 'hardx', snare: 'clapx', bass: 'offbeatx', lead: 'squarex', chord: 'stabx', bell: 'bellx' },
      mix: {
        kick: { vol: -1 }, hat: { vol: -12 },
        bass: { vol: -3, duck: 0.85 }, chord: { vol: -5, duck: 0.8 }, lead: { vol: -14, duck: 0.5 },
      },
      fx: [
        { kind: 'lead', device: 'sat', params: { type: 0, drive: 0.5, out: -4, mix: 0.6 } },
        { kind: 'chord', device: 'reverb', params: { type: 3, decay: 2, lowcut: 400, highcut: 6000, mix: 0.3 } },
      ],
      lfos: [{ kind: 'lead', target: 'pan', shape: 'square', rate: 8, depth: 0.35 }],
    },
  },
  {
    id: 'industrial', label: 'Industrial', bpm: 126, key: { root: 4, scale: 'phrygian' }, density: 0.7, swing: 0, mood: 'anxious',
    styles: { drums: 'straight', bass: 'pulse', chords: 'swell', melody: 'fragments' },
    sound: {
      kit: 'techx', presets: { kick: 'hardx', snare: 'clapx', bass: 'ebmx', lead: 'sawx', chord: 'stringsx', bell: 'bellx' },
      mix: {
        kick: { vol: -1 }, hat: { vol: -12 },
        bass: { vol: -7, duck: 0.55 }, chord: { vol: -9, tone: 0.55, duck: 0.5 }, lead: { vol: -13, tone: 0.6, sendB: 0.25 },
      },
      fx: [
        { kind: 'snare', device: 'sat', params: { type: 0, drive: 0.6, out: -3, mix: 0.6 } },
        { kind: 'snare', device: 'reverb', params: { type: 3, decay: 1.2, lowcut: 300, highcut: 6000, mix: 0.25 } },
        { kind: 'lead', device: 'sat', params: { type: 0, drive: 0.6, out: -5, mix: 0.6 } },
        { kind: 'lead', device: 'crush', params: { bits: 6, rate: 7000, mix: 0.35 } },
      ],
      lfos: [{ kind: 'chord', target: 'tone', shape: 'random', rate: 8, depth: 0.25 }],
    },
  },
  {
    id: 'breaks', label: 'Breaks', bpm: 132, key: { root: 7, scale: 'minor' }, density: 0.65, swing: 0.08, mood: 'obscure',
    styles: { drums: 'broken', bass: 'kick', chords: 'push', melody: 'echo' },
    sound: {
      kit: '909x', presets: { bass: 'reesex', lead: 'sawx', chord: 'padx', bell: 'glassx' },
      mix: {
        kick: { vol: -2 }, hat: { vol: -13 }, bass: { vol: -7, tone: 0.6, duck: 0.6 },
        chord: { vol: -9 }, lead: { vol: -17, tone: 0.75, sendA: 0.25 },
      },
      // glues the snare's ghost notes to its hits
      fx: [
        { kind: 'snare', device: 'comp', params: { type: 0, threshold: -24, ratio: 4, attack: 8, release: 120, makeup: 4 } },
        { kind: 'chord', device: 'phaser', params: { rate: 0.15, depth: 3, base: 250, mix: 0.45 } },
      ],
      lfos: [{ kind: 'lead', target: 'pan', shape: 'sine', rate: 16, depth: 0.3 }],
    },
  },
  {
    id: 'minimal', label: 'Minimal', bpm: 126, key: { root: 0, scale: 'dorian' }, density: 0.45, swing: 0.12, mood: 'hypnotic',
    styles: { drums: 'poly', bass: 'minimal', chords: 'swell', melody: 'fragments' },
    sound: {
      kit: 'techx', presets: { snare: 'rimx', bass: 'offbeatx', lead: 'softx', chord: 'stabx', bell: 'marimbax' },
      mix: {
        kick: { vol: -3 }, snare: { vol: -3 }, hat: { vol: -14 },
        bass: { vol: -6, duck: 0.6 }, chord: { vol: -5, tone: 0.65, duck: 0.6 }, lead: { vol: -18, tone: 0.6, sendA: 0.3 },
      },
      fx: [{ kind: 'snare', device: 'delay', params: { time: 2, feedback: 0.4, damp: 3500, thin: 400, mode: 1, mix: 0.2 } }],
      lfos: [{ kind: 'chord', target: 'tone', shape: 'random', rate: 16, depth: 0.25 }],
    },
  },
];

/** The style's tempo, swing, key and sounds on the project in `store`; notes are not touched. */
export function applyGenre(store: Store, genre: Genre) {
  store.setBpm(genre.bpm);
  store.setSwing(genre.swing);
  store.setKey({ ...genre.key });
  const { kit, presets, mix = {}, fx = [], lfos = [] } = genre.sound;
  const parts = kitParts(store.get().tracks);
  // a style whose snare is a clap has it on the clap's channel, and the kit's snare under it
  const clapped = !!presets.snare?.startsWith('clap') && parts.clap !== undefined && parts.clap !== parts.snare;
  const at = (kind: TrackKind) => (kind === 'snare' && clapped ? parts.clap!
    : kind === 'snare' ? parts.snare : kind === 'hat' ? parts.closed : undefined) ?? store.get().tracks.findIndex((t) => t.kind === kind);
  store.applyKit(kit);
  if (parts.clap !== undefined && parts.snare !== undefined && parts.clap !== parts.snare) {
    // one of the two leads the backbeat, the other only thickens it
    if (clapped) store.setMix(parts.snare, 'vol', -13);
    else store.setMix(parts.clap, 'vol', -13);
  }
  for (const [kind, preset] of Object.entries(presets) as [TrackKind, string][]) {
    const i = at(kind);
    if (i >= 0) store.setPreset(i, preset);
  }
  // after the presets: picking one resets the macros
  for (const [kind, set] of Object.entries(mix) as [TrackKind, TrackSound][]) {
    const i = at(kind);
    if (i < 0) continue;
    for (const [key, v] of Object.entries(set) as [keyof TrackSound, number][]) {
      if (key === 'duck') store.setDuck(i, v);
      else if (key === 'tone' || key === 'decay') store.setParam(i, key, v);
      else store.setMix(i, key, v);
      if (kind === 'hat' && key === 'vol' && parts.open !== undefined) store.setMix(parts.open, 'vol', v);
    }
  }
  fx.forEach((d, n) => {
    const i = at(d.kind);
    // a name of its own instead of a random one: the same seed makes the same project
    const id = i >= 0 ? store.addDevice(i, d.device, `style${n}`) : null;
    if (id) for (const [key, v] of Object.entries(d.params)) store.setDeviceParam(i, id, key, v);
  });
  lfos.forEach(({ kind, ...set }, n) => {
    const i = at(kind);
    if (i >= 0) store.addLfo(i, set, `move${n}`);
  });
}

/**
 * A new project whose first scene is a ready beat in the genre's style: drums, chords, bass and melody that fit
 * together, over a clean set of scenes. The seed makes it reproducible; each call without one is different.
 */
export function starterProject(genre: Genre, seed = newSeed(), bars = NEW_BARS): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p, i) => (i === 0 ? emptyPattern(p.name, base.tracks.length) : p));
  const store = new Store(base);
  applyGenre(store, genre);
  const idx = (kinds: string[]) => base.tracks.findIndex((t) => kinds.includes(t.kind));
  const r = generateScene(
    { key: genre.key, bars, density: genre.density, seed, mood: genre.mood },
    { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord },
    {},
    true,
    genre.styles,
  );
  const writes = [
    ...(r.drums ? spreadBeat(base, r.drums) : []),
    { track: idx(['chord']), hits: r.chords },
    { track: idx(['bass']), hits: r.bass },
    { track: idx(['lead']), hits: r.melody },
  ].filter((w) => w.track >= 0);
  if (LENGTHS.includes(bars * 16)) store.setPhrase(0, bars, writes);
  return store.get();
}
