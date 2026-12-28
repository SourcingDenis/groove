import { arrBars, BAR_STEPS } from '../arrangement';
import type { Project } from '../model';
import { clipNotes, type LiveNote } from './als/notes';
import { blocksOf } from './als/als';

/**
 * The song as a Standard MIDI File (type 1): what every DAW opens. Track 0 holds the tempo, the meter and the
 * section markers; then one track per Groove track, with the same notes the Live set gets. Chance is not a MIDI
 * thing, so every step that can play is written.
 */

export const PPQ = 480;
/** how many times the open scene is written when there is no arrangement, as the audio render plays it */
const LOOPS = 4;
/** General MIDI keeps channel 10 (index 9) for drums */
const DRUMS = 9;

export function songBars(p: Project): number {
  return p.arr.length ? arrBars(p.arr) : ((p.patterns[p.current]?.length ?? BAR_STEPS) * LOOPS) / BAR_STEPS;
}

/** The notes of one track over the whole song; `t` and `dur` in beats. */
export function songNotes(p: Project, track: number): LiveNote[] {
  if (!p.arr.length) return clipNotes(p, track, p.current, 0, songBars(p) * BAR_STEPS);
  const beatsPerBar = BAR_STEPS / 4;
  return blocksOf(p, track).flatMap((b) =>
    clipNotes(p, track, b.scene, 0, b.bars * BAR_STEPS).map((n) => ({ ...n, t: n.t + b.start * beatsPerBar })));
}

const utf8 = new TextEncoder();

/** A MIDI variable-length quantity. */
export function varLen(n: number): number[] {
  const out = [n & 0x7f];
  for (let x = Math.floor(n / 128); x > 0; x = Math.floor(x / 128)) out.unshift((x & 0x7f) | 0x80);
  return out;
}

/** An event at an absolute tick; `order` puts note-offs before note-ons at the same tick. */
interface Ev { at: number; order: number; bytes: number[] }

const meta = (at: number, type: number, data: ArrayLike<number>): Ev =>
  ({ at, order: 0, bytes: [0xff, type, ...varLen(data.length), ...Array.from(data)] });

function chunk(id: string, body: number[] | Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length);
  out.set(utf8.encode(id));
  new DataView(out.buffer).setUint32(4, body.length);
  out.set(body, 8);
  return out;
}

function trackChunk(events: Ev[], end: number): Uint8Array {
  const body: number[] = [];
  let last = 0;
  for (const e of [...events].sort((a, b) => a.at - b.at || a.order - b.order)) {
    for (const b of varLen(e.at - last)) body.push(b);
    for (const b of e.bytes) body.push(b);
    last = e.at;
  }
  body.push(...varLen(Math.max(0, end - last)), 0xff, 0x2f, 0);
  return chunk('MTrk', body);
}

/** `tracks`: indices of the Groove tracks to write, in order. */
export function midiFile(p: Project, name: string, tracks: number[]): Uint8Array {
  const end = Math.round(songBars(p) * (BAR_STEPS / 4) * PPQ);
  const micros = Math.round(60_000_000 / p.bpm);
  const conductor: Ev[] = [
    meta(0, 0x03, utf8.encode(name)),
    meta(0, 0x51, [(micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff]),
    meta(0, 0x58, [4, 2, 24, 8]),
    ...(p.arr.length ? (p.marks ?? []).map((m) => meta(m.bar * (BAR_STEPS / 4) * PPQ, 0x06, utf8.encode(m.label))) : []),
  ];
  let next = 0;
  const parts = tracks.map((i) => {
    const t = p.tracks[i];
    let channel = DRUMS;
    if (t.kind !== 'kick' && t.kind !== 'snare' && t.kind !== 'hat') {
      if (next === DRUMS) next++;
      channel = next;
      next = (next + 1) % 16;
    }
    const events: Ev[] = [meta(0, 0x03, utf8.encode(t.name))];
    for (const n of songNotes(p, i)) {
      const on = Math.round(n.t * PPQ);
      const off = Math.max(on + 1, Math.round((n.t + n.dur) * PPQ));
      events.push({ at: on, order: 2, bytes: [0x90 | channel, n.key, n.vel] });
      events.push({ at: off, order: 1, bytes: [0x80 | channel, n.key, 64] });
    }
    return trackChunk(events, end);
  });
  const count = parts.length + 1;
  const chunks = [chunk('MThd', [0, 1, count >> 8, count & 0xff, PPQ >> 8, PPQ & 0xff]), trackChunk(conductor, end), ...parts];
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  chunks.reduce((at, c) => (out.set(c, at), at + c.length), 0);
  return out;
}
