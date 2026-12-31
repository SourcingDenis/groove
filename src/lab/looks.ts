/**
 * The beats of the make page (chain.ts). Every press of the die is another beat to the ear, not another take of the same
 * one: three things change each time. What claps back goes round from the snare alone to snare and clap to the clap
 * alone; the hats change their whole texture, an open one after a closed one; the kick takes another pattern of the
 * style. The three rounds have different lengths, so it is long before a beat comes back. Pure, so it is tested.
 */
import type { KitPart } from '../tracks';
import { mulberry32, type DrumHits, type GenHit } from './generate';

export type Kit = Record<KitPart, GenHit[]>;
export type Back = 'snare' | 'both' | 'clap';
/** The order they come in. */
export const BACKS: Back[] = ['snare', 'both', 'clap'];

/** A bar as sixteen letters: X loud, x middle, - soft, r and t a roll of two and of three, . nothing. */
type Bar = string;
const VEL: Record<string, number> = { X: 0.9, x: 0.62, '-': 0.36, r: 0.62, t: 0.58 };
const ROLL: Record<string, number> = { r: 2, t: 3 };

/** What the hats do. `odd`: the bars 2, 4, 6 and 8 when they are not as the others. */
interface Hats { closed?: Bar; open?: Bar; tom?: Bar; odd?: { closed?: Bar; open?: Bar; tom?: Bar } }
export const HATS: Record<string, Hats> = {
  // an open hat on every off-beat and nothing else
  open: { open: '..X...X...X...X.' },
  // sixteenths that never stop
  sixteen: { closed: 'X-x-X-x-X-x-X-x-' },
  // both: the full hat of a house record
  full: { closed: 'x-.-x-.-x-.-x-.-', open: '..X...X...X...X.' },
  // short ticks between the beats
  ticks: { closed: '..X...X...X...X.' },
  eighths: { closed: 'X.x.X.x.X.x.X.x.' },
  // eighths that break into rolls
  rolls: { closed: 'X.x.x.xtX.x.r.x.', odd: { closed: 'X.x.xrx.X.t.x.rt' } },
  // a gallop
  shuffle: { closed: 'X..xX..xX..xX..x', odd: { closed: 'X..xX..xX..xX...', open: '..............X.' } },
  // threes against the beat
  threes: { closed: 'X..X..X..X..X.X.', odd: { closed: 'X..X..X..X..X...', open: '..............X.' } },
  // one long open hat a bar, and room around it
  splash: { closed: 'x...x...x...x...', open: '......X.........', odd: { closed: 'x...x...x.......', open: '..........X...X.' } },
  // the shuffle of garage: the beat is stepped around
  skip: { closed: '..X..xX...X..xX.', odd: { closed: '..X..xX..xX...X.' } },
  // a machine that stumbles: rolls where nothing is expected, and holes
  glitch: { closed: 'x..t.X...r.x..Xt', odd: { closed: '.X.rx....t.X.x.r', open: '.......X........' } },
  // no hats: the toms carry it
  toms: { tom: '...x..x....x..x.', odd: { tom: '...x..x...x.xx..' } },
};

export interface Style {
  kicks: Bar[];
  /** where the backbeat falls */
  back: Bar[];
  /** in an order where each is far from the one before, the first from the last as well */
  hats: string[];
}
const TWO_FOUR = '....X.......X...';
const THREE = '........X.......';
export const LOOKS: Record<string, Style> = {
  house: {
    kicks: ['X...X...X...X...', 'X...X..xX...X...', 'X...X...X.x.X..x', 'X..x..X...X.X...'],
    back: [TWO_FOUR],
    hats: ['open', 'sixteen', 'toms', 'full', 'ticks', 'rolls', 'splash'],
  },
  techno: {
    kicks: ['X...X...X...X...', 'X..xX..xX..xX..x', 'X...X...X...X.xx', 'X..X..X.X..X..X.'],
    back: [TWO_FOUR],
    hats: ['sixteen', 'open', 'rolls', 'toms', 'full', 'threes', 'ticks'],
  },
  hiphop: {
    kicks: ['X..x......X.....', 'X......xX.x.....', 'X.x.......X..x..', 'X.....x...X....x', 'X..X..X...x.....'],
    back: [TWO_FOUR, THREE],
    hats: ['eighths', 'open', 'rolls', 'splash', 'sixteen', 'ticks', 'shuffle'],
  },
  progtrance: {
    kicks: ['X...X...X...X...', 'X...X...X...X.x.', 'X...X...X...X..x', 'X...X...X..xX...'],
    back: [TWO_FOUR],
    hats: ['open', 'sixteen', 'full', 'eighths', 'threes', 'splash', 'ticks'],
  },
  trancetechno: {
    kicks: ['X...X...X...X...', 'X...X...X...X.xx', 'X...X..xX...X...', 'X..xX...X..xX...'],
    back: [TWO_FOUR],
    hats: ['sixteen', 'open', 'rolls', 'threes', 'full', 'ticks', 'toms'],
  },
  downtempo: {
    kicks: ['X......X..X.....', 'X..x......X.....', 'X.....x...X..x..', 'X.........x....x', 'X...x..X..X.....'],
    back: [TWO_FOUR, THREE],
    hats: ['eighths', 'open', 'shuffle', 'toms', 'splash', 'ticks', 'threes'],
  },
  idm: {
    kicks: ['X..x..X....x....', 'X......X.x....X.', 'X.x....X....x..x', 'X....X....X..x..', 'X...x.....X.x...'],
    back: [TWO_FOUR, '....X.....X.....', '......X.....X...', '....X......X..x.'],
    hats: ['glitch', 'rolls', 'open', 'threes', 'toms', 'shuffle', 'ticks'],
  },
  electro: {
    kicks: ['X.....X...X.....', 'X..X..X...X.....', 'X.....X..XX...x.', 'X.X....X..X.....'],
    back: [TWO_FOUR],
    hats: ['sixteen', 'open', 'rolls', 'ticks', 'toms', 'eighths', 'glitch'],
  },
  breaks: {
    kicks: ['X.X.......X..X..', 'X.x.......XX....', 'X......X..X.....', 'X..X..x...X..x..'],
    back: [TWO_FOUR],
    hats: ['eighths', 'open', 'shuffle', 'sixteen', 'toms', 'ticks', 'full'],
  },
  garage: {
    kicks: ['X.........X.....', 'X......X..X.....', 'X.....X...X..x..', 'X..X......X....x'],
    back: [TWO_FOUR],
    hats: ['skip', 'eighths', 'open', 'shuffle', 'toms', 'full', 'rolls'],
  },
  dnb: {
    kicks: ['X.........X.....', 'X.X.......X.....', 'X......X..X.....', 'X.x.......XX....'],
    back: [TWO_FOUR],
    hats: ['eighths', 'open', 'sixteen', 'shuffle', 'ticks', 'rolls', 'toms'],
  },
  lofi: {
    kicks: ['X.....x...X.....', 'X.........x..x..', 'X..X......X.....', 'X......X.X......', 'X.x.....x.X.....'],
    back: [TWO_FOUR, THREE],
    hats: ['shuffle', 'open', 'eighths', 'splash', 'threes', 'ticks', 'sixteen'],
  },
};

export interface Look { back: Back; hats: string; kick: Bar; at: Bar }
export function lookAt(style: string, turn: number): Look {
  const s = LOOKS[style];
  return { back: BACKS[turn % BACKS.length], hats: s.hats[turn % s.hats.length], kick: s.kicks[turn % s.kicks.length], at: s.back[turn % s.back.length] };
}
/** Where the rounds begin: with the snare alone, the hats and the kick anywhere. */
export const firstTurn = (seed: number) => BACKS.length * Math.floor(mulberry32(seed ^ 0x51ed270b)() * 35);

/**
 * The look played for `bars` bars. The seed gives the small things: soft snares, an extra kick, how it turns over.
 * A phrase of eight breathes: a small turn after four, more under the second half, a real one at the end.
 */
export function playLook(look: Look, bars: number, seed: number, late = 0): Kit {
  const rng = mulberry32(seed ^ 0x2f6e2b1);
  const one = <T>(a: readonly T[]): T => a[Math.floor(rng() * a.length)];
  const out: Kit = { kick: [], closed: [], open: [], snare: [], clap: [], tom: [] };
  const put = (part: KitPart, step: number, c: string, nudge = 0) => {
    if (!VEL[c]) return;
    const h: GenHit = { step, notes: [], vel: Math.round((VEL[c] - rng() * 0.06) * 100) / 100, len: 1 };
    if (ROLL[c]) h.ratchet = ROLL[c];
    if (nudge) h.nudge = nudge;
    out[part].push(h);
  };
  const bar = (part: KitPart, b: number, pattern: Bar | undefined, nudge = 0) => [...(pattern ?? '')].forEach((c, s) => put(part, b * 16 + s, c, nudge));

  const hats = HATS[look.hats];
  const ghosts = look.back === 'clap' ? '' : one(['.......-........', '.........-......', '.......-.-......', '']);
  const lift = one([14, 15, 11].filter((s) => look.kick[s] === '.'));
  const turn = one(['............xxX.', '..............xX', '..........x.x.xX']);
  for (let b = 0; b < bars; b++) {
    const last = b === bars - 1;
    const half = bars >= 8 && b === bars / 2 - 1;
    const more = bars >= 8 && b >= bars / 2;
    bar('kick', b, look.kick);
    if (lift !== undefined && (half || (more && b % 2) || (bars < 8 && last))) put('kick', b * 16 + lift, 'x');
    if (look.back !== 'clap') bar('snare', b, look.at, late);
    if (look.back !== 'snare') bar('clap', b, look.at, late);
    if (ghosts && (b % 2 || more)) bar('snare', b, ghosts);
    const h = b % 2 && hats.odd ? hats.odd : hats;
    // the turn takes the hats' place at the end of the phrase
    const cut = (p?: Bar) => (p && last && bars > 1 ? p.slice(0, 12) : p);
    bar('closed', b, cut(h.closed));
    bar('open', b, cut(h.open));
    bar('tom', b, cut(h.tom));
    if (last && bars > 1) bar(look.back === 'clap' ? 'clap' : one(['tom', 'snare'] as const), b, turn);
    else if (half) put(look.back === 'clap' ? 'clap' : 'snare', b * 16 + 15, 'x');
  }
  for (const k of Object.keys(out) as KitPart[]) {
    // one hit a step: the first written is the pattern's own
    const seen = new Set<number>();
    out[k] = out[k].filter((h) => !seen.has(h.step) && seen.add(h.step)).sort((a, b) => a.step - b.step);
  }
  return out;
}

/** The kit as the three voices the generator and the critic think in; two drums on one step count once, the louder one. */
export function voices(k: Kit): DrumHits {
  const one = (...parts: GenHit[][]) => {
    const at = new Map<number, GenHit>();
    for (const h of parts.flat()) if ((at.get(h.step)?.vel ?? 0) < h.vel) at.set(h.step, h);
    return [...at.values()].sort((a, b) => a.step - b.step);
  };
  return { kick: one(k.kick), snare: one(k.snare, k.clap, k.tom), hat: one(k.closed, k.open) };
}
