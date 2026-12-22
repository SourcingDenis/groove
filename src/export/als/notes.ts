import { arpNote, canSlide, effectiveParams, expandHits, trackLength, triggerForTrack, ACCENT_VEL } from '../../engine/sequencer';
import { hasArp, isMelodic, type Project, type Track } from '../../model';

/**
 * What a clip plays, as MIDI notes. Everything Groove works out while it plays (ratchets, arpeggios, swing, nudge,
 * a:b cycles) is written out as plain notes, because Live has no such settings on a clip.
 */

/** A note of a Live clip: `t` and `dur` in beats from the start of the clip. */
export interface LiveNote { key: number; t: number; dur: number; vel: number; prob: number }

/** The longest loop a clip is written out to, in steps: 32 bars. */
export const MAX_CYCLE = 512;

const STEPS_PER_BEAT = 4;
/** the shortest note worth writing, in steps */
const MIN_DUR = 0.05;
/** a note that slides into the next one overlaps it by this much (steps), so a mono synth in Live glides too */
const OVERLAP = 0.1;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

const row = (p: Project, track: number, scene: number) => p.patterns[scene].steps[track].slice(0, trackLength(p.patterns[scene], track)).filter((s) => s.on);
const arpOn = (t: Track) => hasArp(t.kind) && t.arp !== 'off';

/** The clip has steps that play only on the first pass, or on every pass but the first. */
export const hasIntro = (p: Project, track: number, scene: number) => row(p, track, scene).some((s) => s.cond === 'first' || s.cond === 'notfirst');

/**
 * Steps until the clip repeats itself exactly: its own length times its a:b cycles and arpeggios. Cut down to whole
 * passes under `max` when that would be longer.
 */
export function cycleSteps(p: Project, track: number, scene: number, max = MAX_CYCLE): number {
  const len = trackLength(p.patterns[scene], track);
  const t = p.tracks[track];
  let n = p.swing > 0 ? lcm(len, 2) : len; // swing delays every other 16th of the song, not of the clip
  const least = n;
  for (const s of row(p, track, scene)) {
    if (s.every) n = lcm(n, len * Math.max(1, Math.round(s.every[1])));
    if (arpOn(t) && s.notes.length > 1) n = lcm(n, t.arp === 'updown' ? 2 * s.notes.length - 2 : s.notes.length);
  }
  return n <= max ? n : Math.max(least, Math.floor(max / least) * least);
}

/** Which key a drum or a slice sits on: the General MIDI drum map; slices go up from C1, as in Simpler and Drum Rack. */
function drumKey(t: Track, note: number): number {
  if (t.kind === 'kick') return 36;
  if (t.kind === 'snare') return t.preset === 'clap' ? 39 : 38;
  if (t.kind === 'hat') return 42;
  return 36 + Math.min(Math.max(1, t.slices) - 1, Math.max(0, note));
}

const clampKey = (n: number) => Math.min(127, Math.max(0, Math.round(n)));

/** Random numbers that are the same on every export. */
function seeded(seed: number): () => number {
  let x = (seed * 2654435761 + 1) >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}

/** The notes of the clip between steps `from` and `to`, counted from its launch; times are from `from`. */
export function clipNotes(p: Project, track: number, scene: number, from: number, to: number): LiveNote[] {
  const t = p.tracks[track];
  const all = p.tracks.map(() => true); // a muted track is exported too, muted
  const mono = canSlide(t.kind);
  const rng = seeded(track * 31 + scene + 1);
  const end = to - from;
  const out: LiveNote[] = [];
  for (let pos = from; pos < to; pos++) {
    const trig = triggerForTrack(p, scene, track, pos, {}, all);
    if (!trig || trig.prob <= 0) continue;
    // chance is left to Live (each note carries it), so every hit is written out
    const hits = expandHits({ ...trig, prob: 1 }, 1, () => 0);
    const swing = pos % 2 === 1 ? (p.swing * 2) / 3 : 0; // as Tone's transport does it
    const tune = isMelodic(t.kind) ? effectiveParams(t.params, trig.locks, trig.accent, false).tune : 0;
    const arp = arpOn(t) && trig.notes.length > 1;
    const long = hits.length === 1 && !arp;
    hits.forEach((h, k) => {
      const at = Math.max(0, pos - from + swing + h.offset);
      const dur = (long ? trig.len : 1 / hits.length) + (long && trig.legato ? OVERLAP : 0);
      const picked = arp ? [arpNote(trig.notes, t.arp, pos * hits.length + k, rng)] : mono || !isMelodic(t.kind) ? [trig.notes[0]] : trig.notes;
      const vel = Math.min(1, h.vel + (trig.accent ? ACCENT_VEL : 0));
      for (const n of picked) {
        const key = isMelodic(t.kind) ? clampKey((n ?? (t.kind === 'bass' ? 36 : 60)) + tune) : drumKey(t, n ?? 0);
        out.push({ key, t: at, dur: Math.min(dur, end - at), vel: Math.min(127, Math.max(1, Math.round(vel * 127))), prob: Math.min(1, trig.prob) });
      }
    });
  }
  return untangle(out.filter((n) => n.t < end)).map((n) => ({ ...n, t: n.t / STEPS_PER_BEAT, dur: n.dur / STEPS_PER_BEAT }));
}

/** Live keeps one note per key at a time: a note ends where the next one on its key starts; two at once are one. */
function untangle(notes: LiveNote[]): LiveNote[] {
  const byKey = new Map<number, LiveNote[]>();
  for (const n of [...notes].sort((a, b) => a.key - b.key || a.t - b.t)) {
    const list = byKey.get(n.key) ?? [];
    const last = list[list.length - 1];
    if (last && n.t - last.t < MIN_DUR) { last.vel = Math.max(last.vel, n.vel); last.prob = Math.max(last.prob, n.prob); last.dur = Math.max(last.dur, n.dur); continue; }
    if (last) last.dur = Math.min(last.dur, n.t - last.t);
    list.push({ ...n, dur: Math.max(MIN_DUR, n.dur) });
    byKey.set(n.key, list);
  }
  return [...byKey.values()].flat();
}

/** The clip as a loop: what it settles into after its first pass. Notes and length in beats. */
export function loopNotes(p: Project, track: number, scene: number): { notes: LiveNote[]; beats: number } {
  const cycle = cycleSteps(p, track, scene);
  const from = hasIntro(p, track, scene) ? cycle : 0;
  return { notes: clipNotes(p, track, scene, from, from + cycle), beats: cycle / STEPS_PER_BEAT };
}
