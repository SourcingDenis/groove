import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { CLASSICS, eventsOf, fifthsOf, keyOf, readNote, settle, trackFor } from '../src/lab/classics';
import { MUSE_KINDS } from '../src/lab/muse';
import { RANGE } from '../src/lab/phrase';
import { barsPerLine, layout, restsOf, signatureOf, valuesOf } from '../src/lab/score';
import { defaultProject, LENGTHS } from '../src/model';
import { noteName } from '../src/notes';
import { newClipScene } from '../src/engine/sequencer';
import { Store } from '../src/store/store';

const by = (id: string) => CLASSICS.find((c) => c.id === id)!;
const names = (id: string, root: number | null = null) => settle(by(id), root).hits.map((h) => h.notes.map(noteName).join('+'));

describe('El Clásico', () => {
  it('reads spelled notes', () => {
    expect(readNote('C4')).toEqual({ pos: 28, midi: 60 });
    expect(readNote('B#3').midi).toBe(60);
    expect(readNote('Bb4').midi).toBe(70);
    expect(() => readNote('H4')).toThrow();
  });

  it('holds whole clips, each id once, without notes over one another', () => {
    expect(new Set(CLASSICS.map((c) => c.id)).size).toBe(CLASSICS.length);
    for (const c of CLASSICS) {
      const { events, bars } = eventsOf(c);
      expect(LENGTHS, c.id).toContain(bars * 16);
      expect(events.length, c.id).toBeGreaterThan(1);
      for (const e of events) expect(Number.isInteger(e.len) && e.len > 0, c.id).toBe(true);
    }
  });

  it('has its texts in Ukrainian', () => {
    for (const c of CLASSICS) for (const s of [c.composer, c.title, c.about]) expect(s in UK, s).toBe(true);
  });

  it('moves a motif the shorter way, every note by the same distance', () => {
    expect(names('fifth')).toEqual(['G4', 'G4', 'G4', 'D#4', 'F4', 'F4', 'F4', 'D4']);
    expect(names('fifth', 9)).toEqual(['E4', 'E4', 'E4', 'C4', 'D4', 'D4', 'D4', 'B3']);
    for (const c of CLASSICS) for (let root = 0; root < 12; root++) {
      const a = settle(c).hits;
      const s = settle(c, root);
      const d = s.hits[0].notes[0] - a[0].notes[0];
      expect(Math.abs(d), c.id).toBeLessThanOrEqual(6);
      s.hits.forEach((h, i) => expect(h.notes, c.id).toEqual(a[i].notes.map((n) => n + d)));
      expect(keyOf(s).root, c.id).toBe(root);
    }
  });

  it('gives another part its own octaves, and one note where it plays one', () => {
    for (const c of CLASSICS) for (const k of MUSE_KINDS) {
      const s = settle(c, null, k);
      if (k === 'bass' || k === 'lead') for (const h of s.hits) expect(h.notes.length === 1 || k === c.kind, c.id).toBe(true);
      const all = s.hits.flatMap((h) => h.notes);
      const mid = all.reduce((a, b) => a + b, 0) / all.length;
      if (k !== c.kind) { expect(mid, `${c.id} ${k}`).toBeGreaterThan(RANGE[k][0] - 1); expect(mid, `${c.id} ${k}`).toBeLessThan(RANGE[k][1] + 1); }
    }
  });

  it('writes a clip as one undo step', () => {
    const store = new Store(defaultProject());
    const p = store.get();
    const s = settle(by('elise'), p.key.root);
    const track = trackFor(p, s.kind);
    expect(p.tracks[track].kind).toBe('bell');
    const scene = newClipScene(p, [track], p.current);
    store.setPhrase(scene, s.bars, [{ track, hits: s.hits }]);
    expect(store.get().patterns[scene].steps[track].filter((x) => x.on).length).toBe(s.hits.length);
    store.undo();
    expect(store.get().patterns[scene].has[track]).toBe(false);
    expect(trackFor({ tracks: p.tracks.filter((t) => t.kind === 'bass') }, 'lead')).toBe(0);
    expect(trackFor({ tracks: [] }, 'lead')).toBe(-1);
  });
});

describe('the score', () => {
  it('knows key signatures', () => {
    expect([fifthsOf('A', true), fifthsOf('C#', true), fifthsOf('G', true), fifthsOf('D', false), fifthsOf('Bb', true)]).toEqual([0, 4, -2, 2, -5]);
    expect(signatureOf(1, 3)).toBe(1);
    expect(signatureOf(-1, 6)).toBe(-1);
    expect(signatureOf(1, 0)).toBe(0);
  });

  it('splits lengths and silence into values that exist', () => {
    expect(valuesOf(0, 10)).toEqual([{ step: 0, len: 8 }, { step: 8, len: 2 }]);
    expect(valuesOf(12, 8)).toEqual([{ step: 12, len: 4 }, { step: 16, len: 4 }]);
    expect(restsOf(2, 6)).toEqual([{ step: 2, len: 2 }, { step: 4, len: 4 }]);
  });

  it('writes an accidental only where the signature and the bar do not say it', () => {
    const signs = (id: string, root: number | null = null) => {
      const s = settle(by(id), root);
      return layout(s.events, s.bars, s.fifths, 900).flatMap((x) => x.signs).filter((g) => g.at !== undefined && ['sharp', 'flat', 'natural', 'sharp2', 'flat2'].includes(g.glyph));
    };
    expect(signs('ode')).toEqual([]);
    // bar 1: D#5 and D5 back; bar 2: G#4, then the same two again
    expect(signs('elise').map((g) => g.glyph)).toEqual(['sharp', 'natural', 'sharp', 'sharp', 'natural']);
    // B sharp in C sharp minor becomes G sharp in A minor
    expect(signs('moonlight', 9).some((g) => g.glyph === 'sharp')).toBe(true);
  });

  it('draws every motif in every key, inside its width', () => {
    for (const c of CLASSICS) for (let root = 0; root < 12; root++) for (const k of MUSE_KINDS) for (const w of [380, 1000]) {
      const s = settle(c, root, k);
      const systems = layout(s.events, s.bars, s.fifths, w);
      expect(systems[systems.length - 1].bars[1]).toBe(s.bars);
      const heads = systems.flatMap((x) => x.signs.filter((g) => ['black', 'half', 'whole'].includes(g.glyph)));
      expect(new Set(heads.map((g) => g.at)).size, c.id).toBe(s.events.length);
      for (const x of systems) for (const g of x.signs) { expect(Number.isFinite(g.y)).toBe(true); expect(g.x, `${c.id} ${w}`).toBeLessThan(w); }
    }
    expect(barsPerLine(settle(by('prelude-c')).events, 4, 380, 0)).toBe(1);
  });
});
