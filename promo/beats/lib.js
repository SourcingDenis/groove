// Writes Groove projects as code: sounds, clips and sections in, a Project out. Runs in the browser through vite.
import { track, emptyPattern, emptyStep, defaultProject, PATTERN_COUNT, MAX_STEPS } from '../../src/model.ts';
import { defaultDevice } from '../../src/devices.ts';
import { PRESETS } from '../../src/presets.ts';
import { PUMP_SHAPES } from '../../src/pump.ts';

export const BAR = 16;
export const LONG = MAX_STEPS; // 8 bars

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const preset = (kind, id) => ({ ...PRESETS[kind].find((p) => p.id === id).config });

/** One track. `mix` is how far it sits from its usual place against the kick, in LU (see balance.js). */
export function T(name, kind, sound, o = {}) {
  const t = track(name, kind, -10, o.sendA ?? 0, o.sendB ?? 0, o.duck ?? 0, o.color ?? 0);
  t.preset = sound;
  t.pan = o.pan ?? 0;
  t.arp = o.arp ?? 'off';
  const found = PRESETS[kind].find((p) => p.id === sound);
  if (!found) throw new Error(`${name}: no preset ${sound}`);
  t.params = { ...t.params, ...(found.params ?? {}), ...(o.params ?? {}) };
  if (o.patch) t.patch = { ...found.config, ...o.patch };
  t.devices = (o.fx ?? []).map(([kindOf, params], n) => {
    const d = defaultDevice(kindOf, `fx${n}`);
    for (const k of Object.keys(params)) if (!(k in d.params)) throw new Error(`${name}: ${kindOf} has no ${k}`);
    d.params = { ...d.params, ...params };
    return d;
  });
  if (o.lfos) t.lfos = o.lfos.map((l, n) => ({ id: `lfo${n}`, on: true, shape: 'sine', rate: 64, depth: 0.3, target: 'tone', ...l }));
  return { t, mix: o.mix ?? 0 };
}

const r2 = (x) => Math.round(x * 100) / 100;
const VEL = { X: 1, x: 0.82, o: 0.55, '-': 0.34 };
/** Drums: a line of 16 characters per bar, going round until `bars` are full. X x o - are strengths, 2 3 4 are rolls. */
export function drum(lines, o = {}) {
  const bars = o.bars ?? 8;
  const len = o.len ?? bars * BAR;
  const r = rng(o.seed ?? 7);
  const steps = Array.from({ length: LONG }, emptyStep);
  const all = Array.from({ length: Math.ceil(len / BAR) }, (_, i) => (o.fill && i === bars - 1 ? o.fill : lines[i % lines.length]).replace(/[ |]/g, '')).join('');
  for (let i = 0; i < len; i++) {
    const c = all[i] ?? '.';
    if (c === '.') continue;
    const roll = '234'.includes(c) ? +c : 1;
    steps[i] = { ...emptyStep(), on: true, ratchet: roll, vel: r2(Math.min(1, (VEL[c] ?? 0.62) * (1 + (r() - 0.5) * (o.human ?? 0.1)))), nudge: r2((o.late ?? 0) + (r() - 0.5) * (o.loose ?? 0)), prob: 1 };
    if (c === 'X') steps[i].accent = true;
  }
  if (o.ramp) for (let i = 0; i < len; i++) steps[i].vel = r2(Math.max(0.08, steps[i].vel * (o.ramp[0] + ((o.ramp[1] - o.ramp[0]) * i) / len)));
  return { steps, len, auto: o.auto };
}

/** Notes: [step, note or notes, length, strength, extra]. */
export function notes(list, o = {}) {
  const len = o.len ?? LONG;
  const steps = Array.from({ length: LONG }, emptyStep);
  for (const [at, n, l = 1, vel = 0.8, extra = {}] of list) {
    if (at >= len) throw new Error(`note at ${at} in a clip of ${len}`);
    steps[at] = { ...emptyStep(), on: true, notes: Array.isArray(n) ? n : [n], len: Math.min(l, len - at), vel: r2(vel), ...extra };
  }
  return { steps, len, auto: o.auto };
}

/** Chords held or struck: `rhythm` is a line per bar, a chord per entry of `chords`, each `every` bars. */
export function comp(chords, every, rhythm, o = {}) {
  const list = [];
  for (let bar = 0; bar < 8; bar++) {
    const line = rhythm[bar % rhythm.length].replace(/[ |]/g, '');
    [...line].forEach((c, s) => { if (VEL[c]) list.push([bar * BAR + s, chords[Math.floor(bar / every) % chords.length], o.hold ?? 2, VEL[c] * (o.vel ?? 1)]); });
  }
  return notes(list, o);
}

/** A figure that follows the chords: digits pick chord tones (going up an octave past the last), `.` rests, `_` holds. */
export function figure(chords, every, lines, o = {}) {
  const list = [];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[Math.floor(bar / every) % chords.length];
    const line = lines[bar % lines.length].replace(/[ |]/g, '');
    for (let s = 0; s < line.length; s++) {
      const d = parseInt(line[s], 36);
      if (Number.isNaN(d)) continue;
      let l = 1;
      while (line[s + l] === '_') l++;
      const note = ch[d % ch.length] + 12 * Math.floor(d / ch.length) + (o.up ?? 0);
      const beat = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.86 : 0.72;
      list.push([bar * BAR + s, note, l, (o.vel ?? 0.85) * beat, o.accents?.[bar % o.accents.length]?.[s] === 'X' ? { accent: true } : {}]);
    }
  }
  return notes(list, o);
}
export const ramp = (param, ...points) => ({ param, points: points.map(([t, v]) => ({ t, v })) });

/** `song`: section names in order, eight bars each. A section is { track name: clip }. */
export function project({ bpm, swing = 0, key, pump, tracks, sections, song }) {
  const p = defaultProject();
  p.bpm = bpm;
  p.swing = swing;
  p.key = key;
  p.glue = true;
  p.master = 0;
  if (pump) p.pump = { shape: [...PUMP_SHAPES.find((s) => s.id === pump.shape).shape], len: pump.len ?? 4, by: pump.by ?? 'kick' };
  else delete p.pump;
  p.tracks = tracks.map((x) => x.t);
  const names = Object.keys(sections);
  p.patterns = Array.from({ length: PATTERN_COUNT }, (_, s) => {
    const pt = emptyPattern(names[s] ?? `Scene ${s + 1}`, tracks.length, names[s] ? LONG : BAR);
    const sec = names[s] && sections[names[s]];
    if (!sec) return pt;
    pt.auto = [];
    for (const [who, clip] of Object.entries(sec)) {
      const i = p.tracks.findIndex((t) => t.name === who);
      if (i < 0) throw new Error(`${names[s]}: no track ${who}`);
      pt.steps[i] = clip.steps.map((x) => ({ ...x }));
      pt.trackLen[i] = clip.len;
      pt.has[i] = true;
      for (const a of clip.auto ?? []) pt.auto.push({ track: i, ...a });
    }
    return pt;
  });
  p.current = Math.min(names.length - 1, Math.max(0, names.indexOf('Drop')));
  p.arr = [];
  song.forEach((name, k) => {
    const s = names.indexOf(name);
    p.patterns[s].has.forEach((has, i) => { if (has) p.arr.push({ track: i, scene: s, start: k * 8, bars: 8 }); });
  });
  p.marks = song.map((label, k) => ({ bar: k * 8, label }));
  p.mode = 'arrangement';
  p.muteScenes = [null, null, null, null];
  return { project: p, mix: tracks.map((x) => x.mix) };
}
