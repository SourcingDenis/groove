import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hzToMidi, pitchTrack, yin } from '../src/lab/analysis';
import { sing, voiceOf } from '../src/lab/sing';
import { GENRES } from '../src/lab/starter';
import { drumOf, findWord, piece, steady } from '../src/lab/word';
import { BACKING, backingProject, backingTracks, bake, chordsOf, dips, makeLayer, nextLayer, putLayer, ROLES, settingOf, wordOf, wordProject, wordSong, type Layers, type Role } from '../src/lab/wordtrack';
import { UK } from '../src/lang/uk';
import type { Project } from '../src/model';
import { inScale } from '../src/notes';
import { MAX_SLICES, validCuts } from '../src/slices';

const SR = 44100;
/** Something like "groove" said by a voice of `f0` Hz: silence, a quiet closed "gr", a loud open "oo" that falls, silence. */
function groove(f0: number, fall = 4, syllables = 1): Float32Array {
  const x = new Float32Array(Math.round((0.8 + 0.6 * syllables) * SR));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR - 0.4;
    if (t < 0 || t >= 0.6 * syllables) continue;
    const u = t % 0.6;
    ph += (f0 * 2 ** ((-fall * u) / 0.6 / 12)) / SR;
    const open = u > 0.14 ? Math.min(1, (u - 0.14) / 0.02) : 0;
    const loud = Math.min(1, u / 0.01) * Math.min(1, (0.6 - u) / 0.08) * (0.18 + 0.6 * open);
    let v = 0;
    for (let h = 1; h < 16; h++) v += Math.sin(2 * Math.PI * h * ph) / h ** (open ? 1.3 : 1);
    x[i] = v * loud * 0.4;
  }
  return x;
}
const noise = (n: number) => { let s = 1; return Float32Array.from({ length: n }, () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; }); };
const peak = (x: Float32Array) => x.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
const word = (x: Float32Array) => { const c = findWord(x, SR); return wordOf(x, SR, c.from, c.to); };
/** share of the power under `hz`, by a one-pole filter run twice */
function lowShare(x: Float32Array, hz: number) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / SR);
  let a = 0, b = 0, low = 0, all = 0;
  for (const v of x) { a += k * (v - a); b += k * (a - b); low += b * b; all += v * v; }
  return low / all;
}

describe('finding the word', () => {
  it('leaves the silence out and knows where the vowel opens', () => {
    const x = groove(120), c = findWord(x, SR), s = (v: number) => (v * x.length) / SR;
    expect(Math.abs(s(c.from) - 0.4)).toBeLessThan(0.02);
    expect(Math.abs(s(c.to) - 1.02)).toBeLessThan(0.08);
    expect(Math.abs(s(c.cut) - 0.54)).toBeLessThan(0.035);
  });
  it('does not take a click before the word for the word', () => {
    const x = groove(120);
    x.fill(0.3, 1000, 1040);
    expect((findWord(x, SR).from * x.length) / SR).toBeGreaterThan(0.3);
  });
  it('says something sane about silence', () => {
    expect(findWord(new Float32Array(4000), SR)).toEqual({ from: 0, cut: 0.5, to: 1 });
  });
  it('hears syllables, and not the beats of a deep voice', () => {
    expect(word(groove(85)).syllables).toHaveLength(2); // cut where the vowel opens
    const three = piece(groove(120, 4, 3), SR, 0.4 / 2.6, 2.2 / 2.6);
    const at = dips(three, SR);
    expect(at).toHaveLength(2);
    expect(Math.abs(at[0] - 0.6)).toBeLessThan(0.05);
    expect(Math.abs(at[1] - 1.2)).toBeLessThan(0.05);
  });
});

describe('singing', () => {
  for (const f0 of [95, 210]) {
    it(`a voice of ${f0} Hz sings the note it is given, for as long as it is told`, () => {
      const w = word(groove(f0));
      expect(Math.abs(w.voice.midi! - hzToMidi(f0))).toBeLessThan(4);
      for (const up of [-3, 0, 7]) for (const seconds of [0.3, 1.5]) {
        const midi = Math.round(w.voice.midi!) + up;
        const y = sing(w.voice, w.vowel[0] / w.seconds, w.vowel[1] / w.seconds, { midi, seconds, flat: 1 });
        expect(Math.abs(y.length / SR - seconds)).toBeLessThan(0.03);
        expect(peak(y)).toBeCloseTo(0.89, 1);
        const heard = pitchTrack(y, SR, { gate: 0.05 }).flatMap((f) => (f.midi === null ? [] : [Math.abs(f.midi - midi)])).sort((a, b) => a - b);
        expect(heard.length).toBeGreaterThan(5);
        expect(heard[Math.floor(heard.length * 0.8)], `${up} ${seconds}`).toBeLessThan(0.15);
      }
    });
  }
  it('keeps the voice: an octave up is not a cartoon', () => {
    // a formant at 700 Hz over a voice of 110
    const x = Float32Array.from({ length: SR }, (_, i) => { let v = 0; for (let h = 1; h < 40; h++) v += Math.exp(-(((h * 110 - 700) / 250) ** 2)) * Math.sin((2 * Math.PI * h * 110 * i) / SR); return v * 0.2; });
    const v = voiceOf(x, SR);
    const y = sing(v, 0, 1, { midi: v.midi! + 12, flat: 1 });
    const crossings = (a: Float32Array) => { let n = 0; for (let i = 10001; i < 30000; i++) if (a[i - 1] < 0 !== a[i] < 0) n++; return n; };
    expect(crossings(y) / crossings(x)).toBeLessThan(1.4);
  });
  it('a hiss strikes a string', () => {
    const v = voiceOf(noise(12000), SR);
    expect(v.midi).toBeNull();
    const y = sing(v, 0, 1, { midi: 60, seconds: 1 });
    expect(y).toHaveLength(SR);
    const hz = yin(y.subarray(20000, 24096), SR, 40, 1000);
    expect(Math.abs(hzToMidi(hz!) - 60)).toBeLessThan(0.7);
    expect(Math.abs(steady(noise(9000), SR, 1).root - 48)).toBeLessThan(0.5);
  });
});

it('beatboxes a deep kick, a bright hat and a snare between them', () => {
  const w = word(groove(120));
  const [kick, snare, hat] = (['kick', 'snare', 'closed'] as const).map((id) => lowShare(drumOf(id, piece(w.voice.x, SR, 0, 0.25), SR), 300));
  expect(kick).toBeGreaterThan(0.5);
  expect(hat).toBeLessThan(0.01);
  expect(snare).toBeLessThan(kick);
  expect(snare).toBeGreaterThan(hat);
});

describe('the parts', () => {
  const base = backingProject(GENRES[1], 5);
  const setting = settingOf(base);
  it('have a chord for every bar', () => {
    expect(setting.chords).toHaveLength(4);
    expect(setting.chords.every((c) => c.length >= 2)).toBe(true);
    expect(chordsOf(base.patterns[0], -1)).toEqual([[], [], [], []]);
  });
  const sources = { groove: groove(120), 'three syllables': groove(200, 3, 3), clap: noise(4000), 'a tenth of a second': noise(1800).map((v, i) => v * Math.exp(-i / 500)), 'a phrase': groove(110, 2, 8) };
  for (const [name, x] of Object.entries(sources)) {
    it(`${name}: can be heard, fit a sampler and stay in the loop`, () => {
      const w = word(x);
      for (const { id } of ROLES) for (const seed of [1, 99991, 123456789]) {
        const l = makeLayer(id, w, setting, seed), b = bake(id, l, SR);
        expect(l.hits.length, id).toBeGreaterThan(0);
        expect(l.sounds.length, id).toBeLessThanOrEqual(MAX_SLICES);
        expect(l.hits.every((h) => h.step >= 0 && h.step < 64 && !!l.sounds[h.slice]), id).toBe(true);
        expect(new Set(l.hits.map((h) => h.step)).size, id).toBe(l.hits.length);
        expect(l.sounds.every((s) => s.every(Number.isFinite) && peak(s) > 0.1), id).toBe(true);
        expect(validCuts(b.cuts, l.sounds.length), id).toBe(true);
        expect(b.x.length / SR, id).toBeLessThan(60);
        expect(b.vol, id).toBeLessThanOrEqual(3);
      }
    }, 30000);
  }
  it('says the word on the one', () => {
    for (const seed of [1, 99991, 123456789, 5e8, 9e8]) expect(makeLayer('hook', word(groove(120)), setting, seed).hits[0]).toMatchObject({ step: 0, slice: 0 });
  });
  it('sings in the key', () => {
    const w = word(groove(160)), l = makeLayer('melody', w, setting, 77);
    for (const s of l.sounds) {
      const m = pitchTrack(s, SR, { gate: 0.1 }).flatMap((f) => (f.midi === null ? [] : [f.midi])).sort((a, b) => a - b);
      if (m.length > 8) expect(inScale(Math.round(m[m.length >> 1]), setting.key)).toBe(true);
    }
  });
  it('are the same for the same seed, and another take is another', () => {
    const w = word(groove(120));
    for (const { id } of ROLES) {
      expect(makeLayer(id, w, setting, 5)).toEqual(makeLayer(id, w, setting, 5));
      const a = makeLayer(id, w, setting, 5), { layer: b, seed } = nextLayer(id, w, setting, 5, 5);
      expect(seed, id).not.toBe(5);
      expect([b.hits, b.sounds.map((s) => s.length)], id).not.toEqual([a.hits, a.sounds.map((s) => s.length)]);
    }
  });
});

describe('the project', () => {
  const w = word(groove(120));
  const layersFor = (base: Project) => Object.fromEntries(ROLES.map(({ id }) => [id, { sound: { id: `s-${id}`, name: id }, baked: bake(id, makeLayer(id, w, settingOf(base), 7), SR) }])) as Layers;
  const rolesOf = (p: Project) => new Map(p.tracks.flatMap((t, i): [number, Role][] => (t.sample ? [[i, t.sample.slice(2) as Role]] : [])));
  const base = backingProject(GENRES[1], 5);
  const p = wordProject(base, layersFor(base), (r) => r.label);
  it('has the style underneath and a track for every part of the word', () => {
    expect(p.tracks.some((t) => ['lead', 'bell'].includes(t.kind))).toBe(false);
    expect([...rolesOf(p).values()]).toEqual(ROLES.map((r) => r.id));
    for (const [t, id] of rolesOf(p)) {
      expect(p.patterns[0].has[t]).toBe(true);
      expect(p.patterns[0].steps[t].some((s) => s.on)).toBe(true);
      expect(p.tracks[t].muted).toBe(!ROLES.find((r) => r.id === id)!.on);
    }
    for (const b of BACKING) { expect(backingTracks(p, b.id).length).toBeGreaterThan(0); for (const t of backingTracks(p, b.id)) expect(p.tracks[t].muted).toBe(!b.on); }
  });
  it('works in every style', () => {
    for (const g of GENRES) expect(settingOf(backingProject(g, 3)).chords.every((c) => c.length), g.id).toBe(true);
  });
  it('writes another take over the old one, in the copies of a song too', () => {
    const q = structuredClone(p), t = [...rolesOf(q)].find(([, r]) => r === 'chops')![0];
    q.patterns[1] = structuredClone(q.patterns[0]);
    const b = bake('chops', makeLayer('chops', w, settingOf(q), 991), SR);
    expect(putLayer(q, t, 'chops', '', { id: 'new', name: 'x' }, b)).toBe(t);
    expect(q.tracks).toHaveLength(p.tracks.length);
    expect(q.tracks[t]).toMatchObject({ sample: 'new', slices: b.cuts.length + 1 });
    for (const n of [0, 1]) expect(q.patterns[n].steps[t].flatMap((s, i) => (s.on ? [i] : []))).toEqual(b.hits.map((h) => h.step));
  });
  it('becomes a song of what is switched on, with the word in the way in and the break', () => {
    const roles = rolesOf(p), at = (r: Role) => [...roles].find(([, x]) => x === r)![0];
    const plan = wordSong(p, 'house', 1, roles)!;
    const bars = (t: number) => plan.arr.filter((b) => b.track === t).flatMap((b) => Array.from({ length: b.bars }, (_, i) => b.start + i));
    expect(bars(at('hook'))).toContain(0);
    expect(bars(at('melody'))).not.toContain(0);
    expect(bars(at('melody'))).toContain(32); // the break
    expect(bars(at('chops'))).toEqual([]);
    expect(bars(backingTracks(p, 'chords')[0])).toEqual([]);
  });
});

it('every label of the screen is in Ukrainian', () => {
  const screen = readFileSync('src/ui/WordTrack.svelte', 'utf8');
  const said = [...screen.matchAll(/(?:tl|work)\('((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]);
  const labels = [...said, ...ROLES.flatMap((r) => [r.label, r.hint]), ...BACKING.map((b) => b.label)];
  expect(labels.length).toBeGreaterThan(40);
  expect(labels.filter((l) => !(l in UK))).toEqual([]);
});
