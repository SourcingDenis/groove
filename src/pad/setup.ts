// SPDX-License-Identifier: GPL-2.0-or-later
/** What the controller remembers on the phone: the screen, the key of the keyboard and where the knobs stand. */
import type { ScaleId } from '../model';
import { SCALES } from '../notes';
import { KNOB_CC } from './hands';

export type Tab = 'clips' | 'pads' | 'keys' | 'knobs';
export interface Setup {
  tab: Tab;
  root: number;
  scale: ScaleId;
  octave: number;
  knobs: number[];
  xy: { x: number; y: number } | null;
}

const KEY = 'groove.pad';
export const OCTAVES = { min: 0, max: 6 } as const;

const fresh = (): Setup => ({ tab: 'pads', root: 0, scale: 'minor', octave: 3, knobs: KNOB_CC.map(() => 0), xy: null });

const whole = (v: unknown, min: number, max: number, or: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : or);
const share = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1;

/** Whatever was kept, made sound. */
export function cleanSetup(raw: unknown): Setup {
  const s = fresh();
  if (!raw || typeof raw !== 'object') return s;
  const v = raw as Partial<Setup>;
  if (v.tab === 'clips' || v.tab === 'pads' || v.tab === 'keys' || v.tab === 'knobs') s.tab = v.tab;
  s.root = whole(v.root, 0, 11, s.root);
  if (typeof v.scale === 'string' && Object.prototype.hasOwnProperty.call(SCALES, v.scale)) s.scale = v.scale;
  s.octave = whole(v.octave, OCTAVES.min, OCTAVES.max, s.octave);
  if (Array.isArray(v.knobs)) s.knobs = s.knobs.map((d, i) => whole(v.knobs![i], 0, 127, d));
  if (v.xy && share(v.xy.x) && share(v.xy.y)) s.xy = { x: v.xy.x, y: v.xy.y };
  return s;
}

export function loadSetup(): Setup {
  try {
    return cleanSetup(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return fresh();
  }
}

export function saveSetup(s: Setup) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* private mode: it holds until the page closes */ }
}
