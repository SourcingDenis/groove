import type { Project, Step } from '../model';
import { kitParts } from '../tracks';
import type { DrumHits, GenHit } from './generate';

/**
 * A written beat on a kit whose every drum is a channel. The generator and the critic think in three voices (kick,
 * snare, hat); here a take is spread over the channels the project has (kick, closed hat, open hat, snare, clap, tom)
 * and read back. A channel that is missing leaves its hits where they were, so nothing is lost. Pure, so it is tested.
 */
export interface DrumWrite { track: number; hits: GenHit[] }

const barOf = (h: GenHit) => Math.floor(h.step / 16);
const inBar = (h: GenHit) => h.step % 16;
/** plays every time, once */
const sure = (h: GenHit) => (h.prob ?? 1) >= 1 && !h.every && (h.ratchet ?? 1) < 2;
const loudest = (hits: GenHit[]) => hits.reduce<GenHit | null>((a, b) => (!a || b.vel > a.vel ? b : a), null);

/** Which hats ring open: the off-beats over a four-on-the-floor kick, else the last off-beat of every second bar. */
function openHats(d: DrumHits, bars: number): Set<GenHit> {
  const off = d.hat.filter((h) => h.step % 4 === 2 && sure(h));
  const kicks = new Set(d.kick.map((h) => h.step));
  const floor = Array.from({ length: bars }, (_, b) => [0, 4, 8, 12].filter((s) => kicks.has(b * 16 + s)).length >= 3).filter(Boolean).length * 2 >= bars;
  let open: GenHit[];
  if (floor) {
    // hats on the off-beats only: every second one stays closed
    open = off.length === d.hat.length ? off.filter((h) => h.step % 8 === 6) : off;
  } else {
    open = Array.from({ length: bars }, (_, b) => b).filter((b) => b % 2 || bars === 1)
      .flatMap((b) => off.filter((h) => barOf(h) === b && inBar(h) >= 8).slice(-1));
  }
  if (!open.length && d.hat.length >= 4) {
    const h = loudest(d.hat.filter(sure)) ?? loudest(d.hat);
    if (h) open = [h];
  }
  return new Set(open);
}

/** The snares that turn a phrase over, after its last backbeat: they move to the tom. */
function fills(d: DrumHits, bars: number): Set<GenHit> {
  const out = new Set<GenHit>();
  for (let b = 1; b < bars; b++) {
    if (b % 4 !== 3 && b !== bars - 1) continue;
    for (const h of d.snare) if (barOf(h) === b && inBar(h) >= 13) out.add(h);
  }
  return out;
}

/** What a beat writes, channel by channel, in the order of the tracks; a drum with no hits is not listed. */
export function spreadBeat(p: Pick<Project, 'tracks'>, d: DrumHits): DrumWrite[] {
  const kit = kitParts(p.tracks);
  const bars = Math.floor(Math.max(0, ...[...d.kick, ...d.snare, ...d.hat].map((h) => h.step)) / 16) + 1;
  const open = kit.open === undefined ? new Set<GenHit>() : openHats(d, bars);
  const tom = kit.tom === undefined ? new Set<GenHit>() : fills(d, bars);
  const snare = d.snare.filter((h) => !tom.has(h));
  const by: Partial<Record<keyof typeof kit, GenHit[]>> = {
    kick: d.kick,
    closed: d.hat.filter((h) => !open.has(h)),
    open: [...open].sort((a, b) => a.step - b.step),
    snare,
    // the clap doubles the backbeat; the ghosts and the maybes stay on the snare
    clap: snare.filter((h) => h.vel >= 0.75 && sure(h)),
    tom: d.snare.filter((h) => tom.has(h)),
  };
  return (Object.keys(by) as (keyof typeof kit)[])
    .flatMap((k) => (kit[k] !== undefined && by[k]!.length ? [{ track: kit[k]!, hits: by[k]!.map((h) => ({ ...h })) }] : []))
    .sort((a, b) => a.track - b.track);
}

/**
 * The channels back as three voices: closed and open hats are one line, and so are the snare, the clap and the tom.
 * Two drums on the same step (a clap over a snare) count once, the louder one. `row` gives a track's hits.
 */
export function gatherBeat(p: Pick<Project, 'tracks'>, tracks: number[], row: (track: number) => GenHit[]): DrumHits {
  const at: Record<keyof DrumHits, Map<number, GenHit>> = { kick: new Map(), snare: new Map(), hat: new Map() };
  for (const t of tracks) {
    const voice = at[p.tracks[t]?.kind as keyof DrumHits];
    if (!voice) continue;
    for (const h of row(t)) {
      const had = voice.get(h.step);
      if (!had || h.vel > had.vel) voice.set(h.step, h);
    }
  }
  const list = (m: Map<number, GenHit>) => [...m.values()].sort((a, b) => a.step - b.step);
  return { kick: list(at.kick), snare: list(at.snare), hat: list(at.hat) };
}

/** A row's hits as far as `len` steps: what is on, with its loudness. */
export const plainHits = (row: Step[], len: number): GenHit[] =>
  row.slice(0, len).flatMap((s, step) => (s?.on ? [{ step, notes: s.notes, vel: s.vel, len: s.len ?? 1 }] : []));
