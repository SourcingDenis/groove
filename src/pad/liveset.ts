// SPDX-License-Identifier: GPL-2.0-or-later
/** Live's set as its remote script tells it (live/Groove), and what the phone may ask of it. */

export interface LiveTrack { name: string; color: number; kind: 'midi' | 'audio' | 'group'; armable: boolean }
export interface LiveClip { name: string; color: number }
export interface LiveSet {
  /** the script's count of changes to where tracks and scenes are: an ask names it */
  g: number;
  tracks: LiveTrack[];
  scenes: { name: string; color: number }[];
  /** by `track:scene` */
  clips: Map<string, LiveClip>;
  /** tracks and scenes the script did not send, past its limits */
  more: [number, number];
}
export interface LiveRow {
  /** the scene that sounds, -1 none */
  playing: number;
  /** the scene that waits for its bar, -2 a stop that waits, -1 nothing */
  fired: number;
  mute: boolean;
  solo: boolean;
  arm: boolean;
  /** 0..1 */
  volume: number;
  recording: boolean;
}
export interface LiveKnob { name: string; v: number; text: string }
export interface LiveNow {
  g: number;
  playing: boolean;
  bpm: number;
  /** 0..3 while it plays, -1 while it does not */
  beat: number;
  tracks: LiveRow[];
  /** the track chosen in Live, -1 one the phone does not show */
  sel: number;
  volumeText: string;
  device: { d: number; name: string; knobs: LiveKnob[] } | null;
}
/** Live, once its script is on: the set and what plays come one after the other. */
export interface LiveView { set: LiveSet | null; now: LiveNow | null }

export type LiveAsk =
  | { do: 'stopall' }
  | { do: 'play'; on: boolean }
  | { do: 'tempo'; bpm: number }
  | { do: 'fire'; g: number; track: number; scene: number }
  | { do: 'scene'; g: number; scene: number }
  | { do: 'stop' | 'select'; g: number; track: number }
  | { do: 'mix'; g: number; track: number; mute?: boolean; solo?: boolean; arm?: boolean; volume?: number }
  | { do: 'param'; d: number; i: number; v: number };

const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export const clipKey = (track: number, scene: number) => `${track}:${scene}`;

export function readSet(m: Record<string, unknown>): LiveSet {
  const tracks = list(m.tracks).map((t) => {
    const o = obj(t);
    const kind = o.k === 'audio' || o.k === 'group' ? o.k : 'midi';
    return { name: str(o.n), color: num(o.c), kind, armable: !!o.a } satisfies LiveTrack;
  });
  const scenes = list(m.scenes).map((s) => ({ name: str(obj(s).n), color: num(obj(s).c) }));
  const clips = new Map<string, LiveClip>();
  for (const c of list(m.clips)) {
    const [i, j, name, color] = list(c);
    clips.set(clipKey(num(i), num(j)), { name: str(name), color: num(color) });
  }
  const [t = 0, s = 0] = list(m.more).map((x) => num(x));
  return { g: num(m.g), tracks, scenes, clips, more: [t, s] };
}

export function readNow(m: Record<string, unknown>): LiveNow {
  const tracks = list(m.tr).map((row) => {
    const [playing, fired, mute, solo, arm, volume, recording] = list(row);
    return { playing: num(playing, -1), fired: num(fired, -1), mute: !!mute, solo: !!solo, arm: !!arm, volume: num(volume), recording: !!recording };
  });
  const dev = m.dev ? obj(m.dev) : null;
  return {
    g: num(m.g),
    playing: !!m.play,
    bpm: num(m.bpm, 120),
    beat: num(m.beat, -1),
    tracks,
    sel: num(m.sel, -1),
    volumeText: str(m.vol),
    device: dev && {
      d: num(dev.d),
      name: str(dev.name),
      knobs: list(dev.p).map((k) => {
        const [name, v, text] = list(k);
        return { name: str(name), v: num(v), text: str(text) };
      }),
    },
  };
}

export const hex = (color: number) => `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;

/** Black or white, whichever reads better on a colour. */
export function ink(color: number): '#000000' | '#ffffff' {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [16, 8, 0].map((shift) => lin(((color >> shift) & 0xff) / 255));
  // the point where black and white contrast alike
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}
