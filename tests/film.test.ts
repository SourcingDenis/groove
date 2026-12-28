import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { eventsOf, settle } from '../src/lab/classics';
import { film, MOODS_FILM } from '../src/lab/film';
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
