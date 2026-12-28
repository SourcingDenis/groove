import { describe, expect, it } from 'vitest';
import { BandHistory } from '../src/visual/board/live';
import { sessionOr, TapClock } from '../src/visual/clock';
import { bandLevels, BANDS, Kicks } from '../src/visual/input';

/** a spectrum of 1024 bins up to 24 kHz, loud only between `from` and `to` Hz */
const spectrum = (from: number, to: number) => Float32Array.from({ length: 1024 }, (_, k) => (k * 24000 / 1024 >= from && k * 24000 / 1024 < to ? -20 : -110));

describe('the six bands', () => {
  it('hear a sound in its own band only', () => {
    expect(bandLevels(spectrum(40, 70), 48000).map((x) => x > -60)).toEqual([true, false, false, false, false, false]);
    expect(bandLevels(spectrum(9000, 9100), 48000).map((x) => x > -60)).toEqual([false, false, false, false, false, true]);
    expect(bandLevels(spectrum(800, 900), 44100)).toHaveLength(BANDS.length);
  });
});

describe('a kick from outside', () => {
  it('is heard where the lows jump, once', () => {
    const kicks = new Kicks();
    const at: number[] = [];
    // 120 BPM: a kick every 500 ms that dies away, over a quiet floor
    for (let t = 0; t < 4000; t += 16) {
      const since = t % 500;
      if (kicks.hear(since < 120 ? -18 - since / 8 : -60, t) > 0) at.push(t);
    }
    expect(at.length).toBeGreaterThanOrEqual(7);
    expect(at.length).toBeLessThanOrEqual(8);
    for (const t of at) expect(t % 500).toBeLessThan(40);
  });
  it('is not found in silence or in a steady bass', () => {
    const quiet = new Kicks();
    const steady = new Kicks();
    let n = 0;
    for (let t = 0; t < 3000; t += 16) {
      if (quiet.hear(-90, t)) n++;
      if (steady.hear(-20, t) && t > 500) n++;
    }
    expect(n).toBe(0);
  });
});

describe('the tapped beat', () => {
  it('takes its tempo from the taps and puts a bar where the first one was', () => {
    const c = new TapClock();
    for (let i = 0; i < 4; i++) c.tap(10_000 + i * 500);
    expect(c.bpm).toBe(120);
    expect(c.beatAt(10_000)).toBeCloseTo(0, 5);
    expect(c.beatAt(12_000)).toBeCloseTo(4, 5);
  });
  it('starts afresh after a pause', () => {
    const c = new TapClock();
    for (let i = 0; i < 4; i++) c.tap(i * 500);
    c.tap(9000);
    expect(c.beatAt(9000)).toBeCloseTo(0, 5);
    expect(c.bpm).toBe(120);
  });
  it('gives way to Ableton Link while there is a session', () => {
    let session: number | null = null;
    const beats = sessionOr({ beatAt: () => session, get bpm() { return session === null ? null : 128; } }, new TapClock());
    expect(beats.bpm()).toBe(120);
    session = 33;
    expect(beats.beatAt(0)).toBe(33);
    expect(beats.bpm()).toBe(128);
  });
});

describe('what the board remembers of outside sound', () => {
  /** plays `steps` steps at 128 BPM; `on(step)` lists the bands that hit there (a short hit) */
  function play(history: BandHistory, steps: number, on: (step: number) => number[], level = 0.6, from = 0) {
    const step = 60000 / 128 / 4;
    for (let g = from; g < from + steps; g++) {
      for (let k = 0; k < 7; k++) {
        const bands = BANDS.map((_, b) => (on(g).includes(b) && k < 3 ? -18 : -90));
        history.hear(g, bands, level, g * step + k * 16);
      }
    }
  }
  const slots = (h: BandHistory, band: number) => h.rings[band].slots.map((n) => (n ? 1 : 0)).join('');

  it('writes the hits of each band into its own ring, a bar long', () => {
    const h = new BandHistory();
    play(h, 64, (g) => [...(g % 4 === 0 ? [0] : []), ...(g % 4 === 2 ? [4] : [])]);
    expect(slots(h, 0)).toBe('1000100010001000');
    expect(slots(h, 4)).toBe('0010001000100010');
    for (const b of [1, 2, 3, 5]) expect(slots(h, b)).toBe('0'.repeat(16));
    expect(h.rings[0].on).toBe(true);
    expect(h.rings[1].on).toBe(false);
    expect(h.struck[0]).toBeGreaterThan(0);
  });
  it('keeps a short hit short, wherever in the step it lands', () => {
    // frames every 16 ms see a hit for as long as it is in the analyser's window, 45 ms: here over a step's edge
    for (const offset of [-20, -8, 0, 30, 100]) {
      const h = new BandHistory();
      const step = 125;
      const hit = (t: number) => Array.from({ length: 40 }, (_, k) => k * 2 * step + offset).some((at) => t >= at && t < at + 45);
      for (let t = 0; t < 32 * step; t += 16) h.hear(Math.floor(t / step + 0.2), BANDS.map((_, b) => (b === 4 && hit(t) ? -18 : -90)), 0.5, t);
      const notes = h.rings[4].slots.filter(Boolean);
      expect(notes, `offset ${offset}`).toHaveLength(8);
      for (const n of notes) expect(n!.len, `offset ${offset}`).toBe(1);
    }
  });
  it('forgets a note that does not come back', () => {
    const h = new BandHistory();
    play(h, 32, (g) => (g % 4 === 0 ? [0] : []));
    play(h, 17, () => [], 0.1, 32);
    expect(slots(h, 0)).toBe('0'.repeat(16));
  });
  it('draws a sound that holds as one long note', () => {
    const h = new BandHistory();
    for (let g = 0; g < 16; g++) for (let k = 0; k < 7; k++) h.hear(g, BANDS.map((_, b) => (b === 2 && g >= 4 && g < 10 ? -20 : -90)), 0.5, g * 117 + k * 16);
    h.hear(16, BANDS.map(() => -90), 0.5, 16 * 117);
    expect(slots(h, 2)).toBe('0000100000000000');
    expect(h.rings[2].slots[4]?.len).toBe(6);
  });
  it('keeps the loudness of the last 32 bars', () => {
    const h = new BandHistory();
    play(h, 16 * 40, () => [], 0.4);
    play(h, 8, () => [], 0.8, 16 * 40);
    expect(h.bars).toHaveLength(32);
    expect(h.bars.at(-1)).toBeCloseTo(0.8, 5);
    expect(h.bars[0]).toBeCloseTo(0.4, 5);
  });
});
