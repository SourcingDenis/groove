import { describe, expect, it } from 'vitest';
import { applyMix, BASS_DUCK, CUT_ID, hear, LEEWAY, planMix, type Heard } from '../src/automix';
import { Loudness } from '../src/engine/scope';
import { scenesToHear } from '../src/export/render';
import { lowPower, lufs } from '../src/loudness';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const SR = 48000;
const sine = (hz: number, amp: number, seconds = 3) => Float32Array.from({ length: seconds * SR }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
const h = (l: number, low = l - 40, peak = l + 12): Heard => ({ lufs: l, peak, low, lowShare: low - l });
const none: Heard = { lufs: -Infinity, peak: -Infinity, low: -Infinity, lowShare: -Infinity };

describe('loudness', () => {
  it('reads the reference tone of BS.1770: a full-scale 997 Hz sine on one side is -3.01 LUFS', () => {
    expect(lufs([sine(997, 1), new Float32Array(3 * SR)], SR)).toBeCloseTo(-3.01, 1);
    expect(lufs([sine(997, 0.1), sine(997, 0.1)], SR)).toBeCloseTo(-20, 1);
  });
  it('silence between the notes does not count', () => {
    const x = new Float32Array(12 * SR);
    x.set(sine(997, 0.1), 0);
    expect(lufs([x, x], SR)).toBeGreaterThan(-21);
    expect(lufs([new Float32Array(SR)], SR)).toBe(-Infinity);
  });
  it('finds the lows', () => {
    const share = (hz: number) => { const { low, all } = lowPower([sine(hz, 0.5)], SR, 120); return low / all; };
    expect(share(50)).toBeGreaterThan(0.9);
    expect(share(500)).toBeLessThan(0.001);
  });
  it('the live reading agrees, and speaks up when the lows take over', () => {
    const live = (hz: number) => { const l = new Loudness(); const x = sine(hz, 0.2, 1); const k = 10 ** ((lufs([x, x], SR) + 0.691) / 10); const { low } = lowPower([x, x], SR, 120); for (let i = 0; i < 40; i++) l.add(k, low * 1); return l; };
    expect(live(997).now).toBeCloseTo(live(997).whole, 5);
    expect(live(45).verdict(0)).toBe('boom');
    expect(live(997).verdict(0)).toBe('thin');
    expect(new Loudness().verdict(0)).toBeNull();
  });
});

describe('the automatic mix', () => {
  // kick, snare, hat, bass, lead, chord, bell, sampler
  const store = () => { const s = new Store(plainProject()); s.get().tracks.forEach((_, i) => s.setMix(i, 'vol', 0)); return s; };
  const heard = [h(-8, -9), h(-30), h(-22), h(-10, -11), h(-20), h(-14, -20), none, none];

  it('brings every track into its window and leaves silent ones alone', () => {
    const s = store();
    const changes = planMix(s.get(), heard);
    s.mixdown((p) => applyMix(p, changes));
    const v = s.get().tracks.map((t, i) => heard[i].lufs + t.vol);
    expect(v[0]).toBeLessThanOrEqual(-13.5);
    expect(Math.abs(v[3] - v[0] + 4)).toBeLessThanOrEqual(LEEWAY + 1);
    expect(v[1]).toBeGreaterThan(v[2]);
    expect(s.get().tracks[6].vol).toBe(0);
    // what is in place stays there: a second run has nothing to do
    const after = heard.map((x) => x);
    expect(planMix(s.get(), after).filter((c) => c.vol !== undefined || c.cut)).toEqual([]);
  });

  it('cuts lows only where they are, once, and gives the kick room', () => {
    const s = store();
    s.setDuck(3, 0);
    const changes = planMix(s.get(), heard);
    expect(changes.filter((c) => c.cut).map((c) => c.track)).toEqual([5]);
    expect(changes.find((c) => c.track === 3)?.duck).toBe(BASS_DUCK);
    s.mixdown((p) => applyMix(p, changes));
    expect(s.get().tracks[5].devices[0]).toMatchObject({ id: CUT_ID, kind: 'filter', params: { type: 1 } });
  });

  it('is one undo step', () => {
    const s = store();
    const before = JSON.stringify(s.get());
    s.mixdown((p) => applyMix(p, planMix(p, heard)));
    expect(JSON.stringify(s.get())).not.toBe(before);
    s.undo();
    expect(JSON.stringify(s.get())).toBe(before);
  });

  it('a fader pulled to the bottom stays there, and without a kick the level stays where it was', () => {
    const s = store();
    s.setMix(2, 'vol', -60);
    expect(planMix(s.get(), heard).some((c) => c.track === 2 && c.vol !== undefined)).toBe(false);
    const alone = [none, none, none, none, h(-20), none, none, none];
    expect(planMix(s.get(), alone)).toEqual([]);
    expect(planMix(s.get(), heard.map(() => none))).toEqual([]);
  });

  it('hears a track without a clip as nothing', () => expect(hear([], SR)).toEqual(none));

  it('listens to the scene on screen first and to others only for the tracks it lacks', () => {
    const p = plainProject();
    p.patterns.forEach((pt) => { pt.has = pt.has.map(() => false); });
    p.current = 1;
    p.patterns[1].has[0] = p.patterns[1].has[3] = true;
    p.patterns[0].has[0] = true;
    p.patterns[2].has[4] = p.patterns[2].has[5] = true;
    expect(scenesToHear(p)).toEqual([1, 2]);
  });
});
