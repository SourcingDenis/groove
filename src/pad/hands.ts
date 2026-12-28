// SPDX-License-Identifier: GPL-2.0-or-later
/** What the controller sends to Live, and what it is holding down. */
import { pitchClassName } from '../notes';
import type { LiveAsk } from './liveset';

export type Msg =
  | { t: 'note'; ch: number; n: number; v: number }
  | { t: 'cc'; ch: number; n: number; v: number }
  | { t: 'start' }
  | { t: 'stop' }
  | { t: 'tempo'; bpm: number }
  | { t: 'ping'; c: number }
  | ({ t: 'live' } & LiveAsk);

/** MIDI channels, counted from 0: Live shows them as 1, 10 and 16. */
export const CHANNEL = { keys: 0, drums: 9, control: 15 } as const;
/** The first pad of a Live Drum Rack is C1, note 36. */
export const DRUM_NOTES = Array.from({ length: 16 }, (_, i) => 36 + i);
export const KNOB_CC = [20, 21, 22, 23, 24, 25, 26, 27];
export const XY_CC = [28, 29] as const;
export const SCENE_NOTES = [0, 1, 2, 3, 4, 5, 6, 7];

/** A note's name as Live writes it: middle C, 60, is C3. */
export const liveName = (n: number) => `${pitchClassName(n)}${Math.floor(n / 12) - 2}`;

/** 0..1 as a MIDI value. */
export const midiValue = (v: number) => Math.max(0, Math.min(127, Math.round(v * 127)));

/** Notes held by fingers. A note that two fingers hold is let go when both have. */
export class Hands {
  private held = new Map<string, { ch: number; n: number }>();
  constructor(private send: (m: Msg) => void) {}

  down(finger: string, ch: number, n: number, vel: number) {
    this.up(finger);
    this.held.set(finger, { ch, n });
    // a note-on of zero is a note-off: the softest touch is still a touch
    this.send({ t: 'note', ch, n, v: Math.max(1, midiValue(vel)) });
  }

  up(finger: string) {
    const h = this.held.get(finger);
    if (!h) return;
    this.held.delete(finger);
    if (![...this.held.values()].some((o) => o.ch === h.ch && o.n === h.n)) this.send({ t: 'note', ch: h.ch, n: h.n, v: 0 });
  }

  releaseAll() {
    for (const finger of [...this.held.keys()]) this.up(finger);
  }
}
