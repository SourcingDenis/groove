import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { eventsOf, settle } from '../src/lab/classics';
import { film, MOODS_FILM, seatFor, SHELVES } from '../src/lab/film';
import { PRESET_GROUPS, PRESETS, shelvesOf } from '../src/presets';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';
import { layout } from '../src/lab/score';

const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);

describe('film moods', () => {
  it('are written right: bars add up, tones are on the ladder, texts are translated', () => {
    for (const m of MOODS_FILM) {
      for (const r of [...m.rhythms, ...m.ends]) expect(r.reduce((a, b) => a + Math.abs(b), 0), `${m.id} ${r}`).toBe(16);
      const ladder = m.ladder.split(' ');
      for (const n of [...m.strong.split(' '), ...(m.creep ?? []).flat(), ...(m.chords ? [] : [m.home])]) expect(ladder, `${m.id} ${n}`).toContain(n);
      for (const s of [m.title, m.about]) expect(s in UK, s).toBe(true);
    }
  });

  it('give four whole bars for any seed, the same for the same one', () => {
    for (const m of MOODS_FILM) for (const seed of seeds) {
      const c = film(m, seed);
      expect(c.notes).not.toMatch(/undefined/);
      expect(eventsOf(c).bars, m.id).toBe(4);
      expect(film(m, seed)).toEqual(c);
    }
  });

  it('keep finding something new', () => {
    for (const m of MOODS_FILM) expect(new Set(seeds.map((s) => film(m, s).notes)).size, m.id).toBeGreaterThan(150);
  });

  it('come home at the end, and move on the way there', () => {
    for (const m of MOODS_FILM) for (const seed of seeds) {
      const { events } = eventsOf(film(m, seed));
      if (!m.chords) expect(film(m, seed).notes.split(' ').filter((x) => !x.startsWith('r')).pop()!.split(':')[0]).toBe(m.home);
      expect(new Set(events.map((e) => e.notes[0].midi)).size, `${m.id} ${seed}`).toBeGreaterThan(m.kind === 'bass' ? 1 : 3);
    }
  });

  it('let the spy creep: a semitone step from beat to beat in every first bar', () => {
    const spy = MOODS_FILM.find((m) => m.id === 'spy')!;
    for (const seed of seeds) {
      const lead = new Map<number, number>();
      for (const e of eventsOf(film(spy, seed)).events) { const q = Math.floor(e.step / 4); if (q < 4 && !lead.has(q)) lead.set(q, e.notes[0].midi); }
      const l = [...lead.values()];
      expect(l.slice(1).filter((n, i) => Math.abs(n - l[i]) === 1).length, String(seed)).toBeGreaterThan(0);
    }
  });

  it('can be drawn in any key', () => {
    for (const m of MOODS_FILM) for (let root = 0; root < 12; root++) {
      const s = settle(film(m, root), root);
      expect(layout(s.events, s.bars, s.fifths, 420).length).toBeGreaterThan(0);
    }
  });
});

describe('film sounds', () => {
  it('every mood has a sound for each part, and every shelf a mood', () => {
    for (const m of MOODS_FILM) for (const [kind, id] of Object.entries(m.sound)) expect(PRESETS[kind as 'lead'].some((p) => p.id === id), `${m.id} ${kind}/${id}`).toBe(true);
    for (const s of SHELVES) { expect(MOODS_FILM.some((m) => m.shelf === s.id)).toBe(true); expect(s.label in UK).toBe(true); }
  });

  it('stand on shelves of their own, and no sound is left out', () => {
    for (const kind of ['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell'] as const) {
      const shelves = shelvesOf(kind);
      expect(shelves.map((s) => s.label)).toEqual(['', ...PRESET_GROUPS.map((g) => g.label)]);
      expect(shelves.flatMap((s) => s.presets)).toHaveLength(PRESETS[kind].length);
    }
    for (const g of PRESET_GROUPS) expect(g.label in UK).toBe(true);
  });

  const hits = [{ step: 0, notes: [60], len: 4, vel: 0.9 }];
  it('an idle track takes the sound; one in use keeps its own and the phrase gets a new track', () => {
    const s = new Store(plainProject());
    const sound = { kind: 'lead' as const, preset: 'cinetwang' };
    const put = (preset: string) => { const t = seatFor(s.get(), 'lead', preset)!; s.setPhraseAs(s.get().current, 4, t, hits, { ...sound, preset }); return t; };
    const n = s.get().tracks.length;
    const first = put('cinetwang');
    expect(s.get().tracks[first].preset).toBe('cinetwang');
    const before = s.get().tracks.length;
    // the same sound again: the same track
    expect(seatFor(s.get(), 'lead', 'cinetwang')).toBe(first);
    // another one: never over the sound of a track that plays
    const second = put('spooktheremin');
    expect(second).not.toBe(first);
    expect(s.get().tracks[first].preset).toBe('cinetwang');
    expect(s.get().tracks[second]).toMatchObject({ kind: 'lead', preset: 'spooktheremin' });
    expect(s.get().patterns[s.get().current].steps[second][0]).toMatchObject({ on: true, notes: [60] });
    // one undo takes back the phrase and its track
    s.undo();
    expect(s.get().tracks).toHaveLength(before);
    s.undo();
    expect(s.get().tracks).toHaveLength(n);
  });

  it('leaves an empty track alone when its sound was chosen by hand', () => {
    const s = new Store(plainProject());
    const lead = s.get().tracks.findIndex((t) => t.kind === 'lead');
    expect(seatFor(s.get(), 'lead', 'cinetwang')).toBe(lead);
    s.setParam(lead, 'tone', 0.3);
    expect(seatFor(s.get(), 'lead', 'cinetwang')).toBe(s.get().tracks.length);
    s.setPreset(lead, 'sawx');
    expect(seatFor(s.get(), 'lead', 'cinetwang')).toBe(s.get().tracks.length);
  });

  it('refuses a sound of another kind', () => {
    const s = new Store(plainProject());
    s.setPhraseAs(0, 4, 0, hits, { kind: 'lead', preset: 'cinetwang' });
    expect(s.canUndo).toBe(false);
  });
});
