/**
 * A reel about the puppet as a timeline. Pure: the picture and the sound both read it, so a limb is pulled on the very sample
 * its drum starts on. Time is in seconds from the first frame; the last frame is followed by the first.
 */
import { DRUMS, parseLine, parseRow, type DrumId } from '../../src/beats/beat.ts';
import { RATCHET_DECAY } from '../../src/engine/sequencer.ts';

export type Kit = '808x' | '909x' | 'techx' | 'lofix';
export type Voice = DrumId | 'bass';
/** what a string is tied to */
export type Limb = 'legs' | 'hands' | 'head' | 'hips' | 'chest';
export interface Str { id: string; label: string; limb: Limb; color: string; voices: Voice[] }
export interface Beat {
  bpm: number;
  /** swing as an MPC counts it: 50 straight, 66 a triplet */
  mpc?: number;
  kit: Kit;
  /** rows of the library's format, 16 or 32 steps; the bass as `step:note*length` */
  rows: Partial<Record<Voice, string>>;
  /** ms behind the grid, below 0 ahead of it */
  late?: Partial<Record<Voice, number>>;
}
export interface Scene {
  bars: number;
  /** the big words; *stars* take the colour of `of` */
  say: string[];
  of?: string;
  /** the strings that play, by id; none said: all */
  play?: string[];
  /** false: the strings are there but nobody sees them */
  seen?: boolean;
  /** a string that snaps as the scene begins */
  cut?: string;
  /** the last beat is silence */
  stop?: boolean;
  beat?: Partial<Beat>;
  /** the pattern is shown under the puppet */
  card?: string;
  cam?: 'wide' | 'legs' | 'hands' | 'head' | 'hips' | 'low';
}
export interface Reel { id: string; strings: Str[]; beat: Beat; scenes: Scene[] }

export interface Hit { t: number; vel: number; voice: Voice; str: number; notes: number[]; /** seconds it is held */ len: number; kit: Kit; n: number }
export interface Stage extends Scene { index: number; from: number; to: number; on: boolean[]; now: Beat; step: number }

const mod = (a: number, b: number) => ((a % b) + b) % b;

export class Score {
  readonly stages: Stage[] = [];
  readonly hits: Hit[] = [];
  readonly seconds: number;
  /** the same hits, a list per string */
  readonly of: Hit[][];

  constructor(readonly reel: Reel) {
    let from = 0, bar = 0;
    for (const [index, s] of reel.scenes.entries()) {
      const now = { ...reel.beat, ...s.beat }, step = 15 / now.bpm, to = from + s.bars * 16 * step;
      for (const id of [...(s.play ?? []), s.cut, s.of]) if (id && !reel.strings.some((x) => x.id === id)) throw new Error(`${reel.id}: no string ${id}`);
      const on = reel.strings.map((x) => x.id !== s.cut && (!s.play || s.play.includes(x.id)));
      this.stages.push({ ...s, index, from, to, on, now, step });
      reel.strings.forEach((str, k) => on[k] && str.voices.forEach((voice) => {
        const text = now.rows[voice];
        if (!text) return;
        const cells = voice === 'bass' ? this.line(text) : this.row(text, `${reel.id}/${index}/${voice}`);
        for (let n = bar * 16; n < (bar + s.bars) * 16; n++) {
          const c = cells[n % cells.length], own = n - bar * 16;
          if (!c || (s.stop && own >= s.bars * 16 - 4)) continue;
          for (let r = 0; r < c.ratchet; r++) {
            const t = from + (own + r / c.ratchet + (n % 2 ? ((now.mpc ?? 50) - 50) / 50 : 0)) * step + (now.late?.[voice] ?? 0) / 1000;
            this.hits.push({ t, vel: c.vel * RATCHET_DECAY ** r, voice, str: k, notes: c.notes, len: c.len * step, kit: now.kit, n: 0 });
          }
        }
      }));
      from = to; bar += s.bars;
    }
    this.seconds = from;
    for (const h of this.hits) h.t = mod(h.t, this.seconds);
    this.hits.sort((a, b) => a.t - b.t);
    this.of = reel.strings.map((_, k) => this.hits.filter((h) => h.str === k).map((h, n) => ((h.n = n), h)));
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
  at(t: number): Stage { const x = mod(t, this.seconds); return this.stages.find((s) => x < s.to) ?? this.stages[this.stages.length - 1]; }
  next(s: Stage) { return this.stages[(s.index + 1) % this.stages.length]; }
  before(s: Stage) { return this.stages[(s.index + this.stages.length - 1) % this.stages.length]; }
  limb(l: Limb) { return this.reel.strings.findIndex((s) => s.limb === l); }

  /** the hits of a string from `back` seconds ago to `ahead` seconds from now, each with how far off it is (below 0: still to come) */
  near(str: number, t: number, back: number, ahead: number): { hit: Hit; age: number }[] {
    const out: { hit: Hit; age: number }[] = [], list = this.of[str] ?? [], x = mod(t, this.seconds);
    for (const lap of [-1, 0, 1]) for (const hit of list) { const age = x - hit.t - lap * this.seconds; if (age <= back && age >= -ahead) out.push({ hit, age }); }
    return out;
  }
  /** 0..1, up to 1 at a hit: it grows for `rise` seconds before it, stays for `hold` and falls away */
  bump(str: number, t: number, rise: number, fall: number, of?: Voice, hold = 0) {
    let y = 0;
    if (str >= 0) for (const { hit, age } of this.near(str, t, fall * 5, rise)) if (!of || hit.voice === of) { const u = 1 + age / rise; y = Math.max(y, hit.vel * (age < 0 ? u * u * (3 - 2 * u) : Math.exp(-Math.max(0, age - hold) / fall))); }
    return y;
  }
  /** the last hit and the next */
  pair(str: number, t: number) {
    let prev: { hit: Hit; age: number } | null = null, next: { hit: Hit; age: number } | null = null;
    if (str >= 0) for (const x of this.near(str, t, 1.5, 1.5)) { if (x.age >= 0) { if (!prev || x.age < prev.age) prev = x; } else if (!next || x.age > next.age) next = x; }
    return { prev, next };
  }
  /** how alive a string's limb is: it is drawn up just before its scene, and let go at once */
  alive(str: number, t: number) {
    if (str < 0) return 0;
    const x = mod(t, this.seconds), s = this.at(x), up = this.next(s);
    if (s.on[str]) return 1;
    return up.on[str] ? Math.min(1, Math.max(0, 1 - (s.to - x) / 0.34)) : 0;
  }
}
