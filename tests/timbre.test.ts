import { describe, expect, it } from 'vitest';
import { between, blend, sceneState, tuneOf } from '../src/map';
import { emptyPattern, hit, migrate, type Pattern, type Project, type Timbre } from '../src/model';
import { seenAt, seenOpen, withTimbre } from '../src/place';
import { compact, expand } from '../src/projects';
import { Store } from '../src/store/store';
import { MAX_TIMBRES, timbreOf, timbresOf } from '../src/timbre';
import { moveTrack } from '../src/tracks';
import { plainProject } from './fixtures';

const [KICK, , HAT, BASS] = [0, 1, 2, 3];
/** scene 0 quiet, scene 1 full; both with a kick, a hat and a bass */
function two(): Project {
  const p = plainProject();
  const quiet = emptyPattern('Quiet', p.tracks.length);
  const put = (t: number, steps: number[], notes: number[] = []) => { for (const s of steps) quiet.steps[t][s] = hit([...notes], 0.6); quiet.has[t] = true; };
  put(KICK, [0, 8]);
  put(HAT, [2, 10]);
  put(BASS, [0, 8], [41]);
  p.patterns[1] = p.patterns[0];
  p.patterns[0] = quiet;
  return p;
}
const other = (p: Project, t: number): Timbre => {
  const { kind, preset } = p.tracks[t];
  return { preset: ({ hat: ['808', '909'], kick: ['808', '909'], bass: ['sub', 'acid'] } as Record<string, string[]>)[kind].find((x) => x !== preset)! };
};
const give = (p: Project, scene: number, t: number, x: Timbre | null) => { p.patterns[scene] = withTimbre(p, scene, t, x); };
const soundsIn = (pt: Pattern, t: number) => pt.steps[t].filter((s) => s.on).map((s) => timbreOf(pt, t, s)?.preset ?? 'own');

describe('a sound of a place', () => {
  it('is not kept when it is the track’s anyway', () => {
    const p = two();
    give(p, 1, HAT, { preset: p.tracks[HAT].preset });
    expect(p.patterns[1].timbre).toBeUndefined();
    give(p, 1, HAT, other(p, HAT));
    expect(p.patterns[1].timbre![HAT]).toEqual([other(p, HAT)]);
    expect([...timbresOf(p, HAT).values()]).toEqual([other(p, HAT)]);
    give(p, 1, HAT, null);
    expect(p.patterns[1].timbre).toBeUndefined();
  });
  it('shows in the panels where it is heard, and leaves the track’s own alone', () => {
    const p = two();
    give(p, 1, HAT, other(p, HAT));
    expect(seenAt(p, sceneState(p, 1)).tracks[HAT].preset).toBe(other(p, HAT).preset);
    expect(seenAt(p, sceneState(p, 0)).tracks[HAT].preset).toBe(p.tracks[HAT].preset);
    p.current = 1;
    expect(seenOpen(p).tracks[HAT].preset).toBe(other(p, HAT).preset);
    expect(seenOpen(p).tracks[KICK]).toBe(p.tracks[KICK]);
  });
  it('goes with the hits between two places, each hit as the place it came from', () => {
    const p = two();
    give(p, 1, HAT, other(p, HAT));
    const a = sceneState(p, 0), b = sceneState(p, 1);
    const mix = [{ state: a, w: 0.5 }, { state: b, w: 0.5 }];
    const mid = blend(p, mix, tuneOf(p, mix), 'mid');
    const heard = soundsIn(mid, HAT);
    expect(new Set(heard)).toEqual(new Set(['own', other(p, HAT).preset]));
    expect(mid.timbre![KICK]).toBeNull();
    // a blend of the blend still knows whose each hit is
    p.patterns[2] = mid;
    const again = [{ state: sceneState(p, 2), w: 0.5 }, { state: b, w: 0.5 }];
    expect(soundsIn(blend(p, again, tuneOf(p, again), 'x'), HAT)).toContain(other(p, HAT).preset);
  });
  it('goes through a ride from one sound to the other', () => {
    const p = two();
    give(p, 1, HAT, other(p, HAT));
    give(p, 1, BASS, other(p, BASS));
    const ride = between(p, 0, 1, 4, 'even', 'x');
    const bar = (t: number, k: number) => soundsIn({ ...ride, steps: ride.steps.map((row) => row.slice(k * 16, k * 16 + 16)) }, t);
    const theirs = (t: number, k: number) => bar(t, k).filter((x) => x !== 'own').length / bar(t, k).length;
    expect(theirs(HAT, 0)).toBeLessThan(theirs(HAT, 3));
    // the melody changes its sound with its notes
    ride.steps[BASS].forEach((s) => { if (s.on) expect(timbreOf(ride, BASS, s)?.preset === other(p, BASS).preset).toBe(s.notes[0] !== 41); });
  });
  it('survives saving, links and moving tracks, and what is broken is dropped', () => {
    const p = two();
    give(p, 1, HAT, { preset: other(p, HAT).preset, patch: { kind: 'hat' } as never });
    const mix = [{ state: sceneState(p, 0), w: 0.5 }, { state: sceneState(p, 1), w: 0.5 }];
    p.patterns[2] = blend(p, mix, tuneOf(p, mix), 'mid');
    const back = migrate(expand(JSON.parse(JSON.stringify(compact(p)))))!;
    expect(back.patterns[1].timbre).toEqual(p.patterns[1].timbre);
    expect(soundsIn(back.patterns[2], HAT)).toEqual(soundsIn(p.patterns[2], HAT));
    moveTrack(back, HAT, 0);
    expect(back.patterns[1].timbre![0]).toEqual(p.patterns[1].timbre![HAT]);
    const raw = JSON.parse(JSON.stringify(p));
    raw.patterns[1].timbre = [[{ preset: 3 }], 'x'];
    raw.patterns[1].steps[HAT][0].of = 7;
    const clean = migrate(raw)!;
    expect(clean.patterns[1].timbre).toBeUndefined();
    expect(clean.patterns[1].steps[HAT][0].of).toBeUndefined();
  });
});

describe('choosing a sound', () => {
  const at = (p: Project, scene: number) => {
    const st = new Store(p);
    st.here = sceneState(st.get(), scene);
    return st;
  };
  it('at a place changes that place only, and one undo brings it back', () => {
    const p = two();
    const st = at(p, 1);
    const own = st.get().tracks[HAT].preset;
    st.setPreset(HAT, other(p, HAT).preset);
    expect(st.get().tracks[HAT].preset).toBe(own);
    expect(st.get().patterns[1].timbre![HAT]).toEqual([other(p, HAT)]);
    expect(st.get().patterns[0].timbre).toBeUndefined();
    st.ownSoundAgain(HAT);
    expect(st.get().patterns[1].timbre).toBeUndefined();
    st.undo();
    st.undo();
    expect(st.get().patterns[1].timbre).toBeUndefined();
  });
  it('away from the map goes to the open scene when it has its own, else to the track', () => {
    const p = two();
    give(p, 1, HAT, other(p, HAT));
    const st = new Store(p);
    st.selectPattern(1);
    const own = st.get().tracks[HAT].preset;
    st.setPreset(HAT, own);
    expect(st.get().patterns[1].timbre).toBeUndefined();
    st.setPreset(HAT, other(p, HAT).preset);
    expect(st.get().tracks[HAT].preset).toBe(other(p, HAT).preset);
  });
  it('a clip takes it along when it is copied, and loses it when it is cleared', () => {
    const p = two();
    give(p, 1, HAT, other(p, HAT));
    const st = new Store(p);
    const to = st.duplicateClip(HAT, 1);
    expect(st.get().patterns[to].timbre![HAT]).toEqual([other(p, HAT)]);
    st.clearClips([{ track: HAT, scene: to }]);
    expect(st.get().patterns[to].timbre).toBeUndefined();
  });
  it('stops at the most a track can be heard with', () => {
    const p = two();
    for (let s = 2; s < 6; s++) p.patterns[s] = structuredClone(p.patterns[1]);
    const st = new Store(p);
    let told = 0;
    st.onNoSound = () => told++;
    const presets = ['808', '909', 'lofi', 'tech', 'open'].filter((x) => x !== st.get().tracks[HAT].preset);
    presets.slice(0, MAX_TIMBRES).forEach((id, i) => {
      st.here = sceneState(st.get(), 1 + i);
      st.setPreset(HAT, id);
    });
    expect(timbresOf(st.get(), HAT).size).toBe(MAX_TIMBRES - 1);
    expect(told).toBe(1);
  });
});
