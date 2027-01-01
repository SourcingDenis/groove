/**
 * A reel as a timeline. Pure: the picture and the sound both read it, so a thing moves on the very sample its drum starts on.
 * Time is in seconds from the first frame; the last frame is followed by the first.
 */
import { parseLine, parseRow, type DrumId } from '../../src/beats/beat.ts';
import { RATCHET_DECAY } from '../../src/engine/sequencer.ts';

export type Kit = '808x' | '909x' | 'techx' | 'lofix';
export type Voice = DrumId | 'bass' | 'guitar';
/** they play notes, written `step:note*length` */
export const TUNED: Voice[] = ['bass', 'guitar'];
/** one thing that moves, and the drums that move it */
export interface Part { id: string; voices: Voice[] }
export interface Beat {
  bpm: number;
  /** swing as an MPC counts it: 50 straight, 66 a triplet */
  mpc?: number;
  /** it is the eighths that swing, as in reggae, and not the sixteenths */
  eighths?: boolean;
  /** steps in one round of it, 16 if none said: with 32 the two bars go round the disc together and are counted from 1 to 32 */
  round?: 16 | 32;
  kit: Kit;
  /** rows of the library's format, 16 or 32 steps; a bass and a guitar as `step:note*length`, a chord as `step:C4+E4+A4*1` */
  rows: Partial<Record<Voice, string>>;
  /** ms behind the grid, below 0 ahead of it */
  late?: Partial<Record<Voice, number>>;
  /** dB louder or quieter than they usually stand in the mix */
  level?: Partial<Record<Voice, number>>;
}
export interface Scene {
  bars: number;
  /** the words, a line each */
  say?: string[];
  /** the part it is about */
  of?: string;
  /** the parts that play, by id; none said: all */
  play?: string[];
  /** the last beat is silence */
  stop?: boolean;
  /** something breaks on its first hit */
  crash?: boolean;
  /** the whole pattern in big numbers, to be saved: it stands till the last frame */
  card?: boolean;
  beat?: Partial<Beat>;
}
export interface Reel { id: string; /** what the beat is called on the card */ name?: string; parts: Part[]; beat: Beat; scenes: Scene[] }

export interface Hit { t: number; vel: number; voice: Voice; part: number; notes: number[]; /** seconds it is held */ len: number; kit: Kit; n: number }
export interface Stage extends Scene { index: number; from: number; to: number; on: boolean[]; now: Beat; step: number }

const mod = (a: number, b: number) => ((a % b) + b) % b;
/** steps the swing holds a step back */
const held = (n: number, { mpc = 50, eighths }: Beat) => { const k = (mpc - 50) / 50; return eighths ? [0, k, 2 * k, k][n % 4] : n % 2 ? k : 0; };

export class Score {
  readonly stages: Stage[] = [];
  readonly hits: Hit[] = [];
  readonly seconds: number;
  /** the same hits, a list per part */
  readonly of: Hit[][];

  /** steps in a round */
  get round() { return this.reel.beat.round ?? 16; }

  constructor(readonly reel: Reel) {
    let from = 0, bar = 0;
    for (const [index, s] of reel.scenes.entries()) {
      const now = { ...reel.beat, ...s.beat }, step = 15 / now.bpm, to = from + s.bars * 16 * step;
      for (const id of [...(s.play ?? []), s.of]) if (id && !reel.parts.some((x) => x.id === id)) throw new Error(`${reel.id}: no part ${id}`);
      const on = reel.parts.map((x) => !s.play || s.play.includes(x.id));
      this.stages.push({ ...s, index, from, to, on, now, step });
      reel.parts.forEach((part, k) => on[k] && part.voices.forEach((voice) => {
        const text = now.rows[voice];
        if (!text) return;
        const cells = TUNED.includes(voice) ? this.line(text) : this.row(text, `${reel.id}/${index}/${voice}`);
        for (let n = bar * 16; n < (bar + s.bars) * 16; n++) {
          const c = cells[n % cells.length], own = n - bar * 16;
          if (!c || (s.stop && own >= s.bars * 16 - 4)) continue;
          for (let r = 0; r < c.ratchet; r++) {
            const t = from + (own + r / c.ratchet + held(n, now)) * step + (now.late?.[voice] ?? 0) / 1000;
            this.hits.push({ t, vel: c.vel * RATCHET_DECAY ** r, voice, part: k, notes: c.notes, len: c.len * step, kit: now.kit, n: 0 });
          }
        }
      }));
      from = to; bar += s.bars;
    }
    this.seconds = from;
    for (const h of this.hits) h.t = mod(h.t, this.seconds);
    this.hits.sort((a, b) => a.t - b.t);
    this.of = reel.parts.map((_, k) => this.hits.filter((h) => h.part === k).map((h, n) => ((h.n = n), h)));
  }
  private row(text: string, where: string) {
    const r = parseRow(text);
    if (!r) throw new Error(`${where}: not a row: ${text}`);
    return r.map((c) => c && { ...c, notes: [] as number[], len: 1 });
  }
  private line(text: string) {
    const list = parseLine(text);
    if (!list) throw new Error(`not a bass line: ${text}`);
    const out = Array.from({ length: list.some((h) => h.step > 15) ? 32 : 16 }, () => null as null | { vel: number; ratchet: number; notes: number[]; len: number });
    for (const h of list) out[h.step] = h;
    return out;
  }
  /** one round of a part, a landing at a time: its step from 1, its place in sixteenths of the round with the swing, the roll and the lateness in it, how loud */
  bar(id: string): { n: number; at: number; vel: number; roll: number }[] {
    const { beat, parts } = this.reel, { round } = this, step = 15 / beat.bpm;
    return parts[this.part(id)].voices.flatMap((v) => {
      const text = beat.rows[v]; if (!text) return [];
      return (TUNED.includes(v) ? this.line(text) : this.row(text, v)).slice(0, round).flatMap((c, n) => (c ? Array.from({ length: c.ratchet }, (_, r) => ({ n: n + 1, at: mod(((n + r / c.ratchet + held(n, beat) + (beat.late?.[v] ?? 0) / 1000 / step) * 16) / round, 16), vel: c.vel * RATCHET_DECAY ** r, roll: c.ratchet })) : []));
    }).sort((a, b) => a.at - b.at);
  }
  at(t: number): Stage { const x = mod(t, this.seconds); return this.stages.find((s) => x < s.to) ?? this.stages[this.stages.length - 1]; }
  next(s: Stage) { return this.stages[(s.index + 1) % this.stages.length]; }
  before(s: Stage) { return this.stages[(s.index + this.stages.length - 1) % this.stages.length]; }
  part(id: string) { return this.reel.parts.findIndex((p) => p.id === id); }

  /** the hits of a part from `back` seconds ago to `ahead` seconds from now, each with how far off it is (below 0: still to come) */
  near(part: number, t: number, back: number, ahead: number): { hit: Hit; age: number }[] {
    const out: { hit: Hit; age: number }[] = [], list = this.of[part] ?? [], x = mod(t, this.seconds);
    for (const lap of [-1, 0, 1]) for (const hit of list) { const age = x - hit.t - lap * this.seconds; if (age <= back && age >= -ahead) out.push({ hit, age }); }
    return out;
  }
  /** 0..1, up to 1 at a hit: it grows for `rise` seconds before it, stays for `hold` and falls away */
  bump(part: number, t: number, rise: number, fall: number, of?: Voice, hold = 0) {
    let y = 0;
    if (part >= 0) for (const { hit, age } of this.near(part, t, fall * 5, rise)) if (!of || hit.voice === of) { const u = 1 + age / rise; y = Math.max(y, hit.vel * (age < 0 ? u * u * (3 - 2 * u) : Math.exp(-Math.max(0, age - hold) / fall))); }
    return y;
  }
  /** the last hit and the next */
  pair(part: number, t: number) {
    let prev: { hit: Hit; age: number } | null = null, next: { hit: Hit; age: number } | null = null;
    if (part >= 0) for (const x of this.near(part, t, 1.5, 1.5)) { if (x.age >= 0) { if (!prev || x.age < prev.age) prev = x; } else if (!next || x.age > next.age) next = x; }
    return { prev, next };
  }
}
