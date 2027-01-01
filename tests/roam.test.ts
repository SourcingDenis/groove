import { describe, expect, it } from 'vitest';
import { activeValues, storedValue } from '../src/automation';
import { BEATS } from '../src/beats/catalogue';
import { beatProject } from '../src/beats/project';
import { type TrackLaunch, trackLength, triggerForTrack } from '../src/engine/sequencer';
import { Roam, type Walk } from '../src/live/roam';
import { blend, mixOf, placesOf, sceneState, sharesAt, tuneOf } from '../src/map';
import { emptyPattern, hit, isMelodic, type Project } from '../src/model';
import { neighbours } from '../src/neighbours';
import { plainProject } from './fixtures';

const NAMES = { bare: 'Bare', denser: 'Denser', darker: 'Darker', contrast: 'Contrast' };
const HAT = 2, BASS = 3, CHORD = 5;
/** two places far apart, in different keys: 0 at the left, 1 at the right */
function two(): Project {
  const p = plainProject();
  p.patterns[0].at = [0.2, 0.5];
  const other = emptyPattern('Other', p.tracks.length);
  other.at = [0.8, 0.5];
  const put = (t: number, steps: number[], notes: number[] = [], len?: number) => { for (const s of steps) other.steps[t][s] = { ...hit([...notes], 0.7), ...(len && { len }) }; other.has[t] = true; };
  put(HAT, [2, 6, 10, 14]);
  put(BASS, [0, 4, 8, 12], [39]);
  put(CHORD, [4], [51, 55, 58], 12);
  other.auto = [{ track: CHORD, param: 'tone', points: [{ t: 0, v: 0.1 }] }, { track: BASS, param: 'vol', points: [{ t: 0, v: -30 }] }];
  p.patterns[1] = other;
  return p;
}
const none = (p: Project): TrackLaunch[] => p.tracks.map(() => ({ clip: null, started: 0, queued: null }));
/** what is heard on a step of the walk, track by track */
const heard = (w: Walk, g: number) => w.launch.map((l, t) => (l.clip === null ? null : triggerForTrack(w.project, l.clip, t, g - l.started)));
function walk(p: Project, roam: Roam, steps: number, each: (w: Walk, g: number) => void, launch = none(p), from = 0) {
  for (let g = from; g < from + steps; g++) {
    const w = roam.step(p, g, launch)!;
    launch = w.near;
    each(w, g);
  }
  return launch;
}

describe('the walk over the map', () => {
  it('at a place plays its scene, untouched', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    walk(p, roam, 20, (w) => {
      expect(w.project).toBe(p);
      expect(w.launch.map((l) => l.clip)).toEqual(sceneState(p, 0));
      expect(w.near).toBe(w.launch);
    });
  });
  it('says it is going while it flies, and no longer when it is there', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    walk(p, roam, 2, (w) => expect(w.going).toBe(false));
    roam.go(0.8, 0.5, 24);
    const going: boolean[] = [];
    walk(p, roam, 30, (w) => going.push(w.going), none(p), 2);
    expect(going.indexOf(false)).toBe(23);
    expect(going.slice(23).some(Boolean)).toBe(false);
    // sent to where it is already
    roam.go(0.8, 0.5, 16);
    walk(p, roam, 4, (w) => expect(w.going).toBe(false), none(p), 32);
  });
  it('goes on with what plays, on its clock', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    const playing = none(p).map((l, t) => (p.patterns[0].has[t] ? { ...l, clip: 0, started: 32 } : l));
    expect(roam.step(p, 40, playing)!.launch).toEqual(sceneState(p, 0).map((clip, t) => ({ clip, started: 32, queued: null, ...(clip === null && { started: p.patterns[0].has[t] ? 32 : 32 }) })));
  });
  it('between two places plays the same as a scene written down there', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.45, 0.5);
    const places = placesOf(p);
    const mix = mixOf(places, sharesAt(places, 0.45, 0.5));
    const pt = blend(p, mix, tuneOf(p, mix), 'Here');
    const q = { ...p, patterns: [...p.patterns, pt] };
    walk(p, roam, 48, (w, g) => {
      heard(w, g).forEach((t, track) => {
        const own = pt.has[track] ? triggerForTrack(q, p.patterns.length, track, g) : null;
        expect(t).toEqual(own);
      });
      expect(w.near.map((l) => l.clip)).toEqual(sceneState(p, 0));
      expect(w.place.name).toBe(p.patterns[0].name);
    });
  });
  it('changes the harmony on a bar line, and says when the old one must not ring on', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    const at: [number, number[]][] = [];
    const roots: Set<number>[] = [new Set(), new Set(), new Set()];
    walk(p, roam, 48, (w, g) => {
      if (g === 5) roam.go(0.78, 0.5);
      if (w.cut.length) at.push([g, w.cut]);
      for (const n of heard(w, g)[BASS]?.notes ?? []) roots[Math.floor(g / 16)].add(n);
    });
    expect(at).toEqual([[16, [BASS, CHORD]]]);
    expect(roots.map((r) => [...r])).toEqual([[36], [39], [39]]);
  });
  it('a chord of the new place that began before the bar line is struck again there', () => {
    const p = two();
    p.patterns[1].steps[CHORD] = p.patterns[1].steps[CHORD].map((s, i) => (i === 12 ? { ...hit([51, 55, 58], 0.7), len: 8 } : { ...s, on: false }));
    const roam = new Roam();
    roam.go(0.2, 0.5);
    const chords: number[] = [];
    walk(p, roam, 64, (w, g) => {
      if (g === 5) roam.go(0.8, 0.5);
      if (g >= 16 && heard(w, g)[CHORD]) chords.push(g);
    });
    expect(chords).toEqual([16, 28, 44, 60]);
  });
  it('a chord both places hold goes on over the bar line', () => {
    const p = two();
    const same = p.patterns[0].steps.map((row) => row.map((s) => ({ ...s, notes: [...s.notes] })));
    same[CHORD] = same[CHORD].map((s, i) => (i === 0 ? { ...hit([57, 60, 64], 0.7), len: 32 } : { ...s, on: false }));
    for (const sc of [0, 1]) {
      const pt = p.patterns[sc] = { ...p.patterns[sc], length: 32, steps: same.map((row) => [...row, ...row.map((s) => ({ ...s, on: false }))]), has: [...p.patterns[0].has], trackLen: p.patterns[0].trackLen.map((n, t) => (t === CHORD ? 32 : n)) };
      if (sc) pt.auto = [{ track: CHORD, param: 'tone', points: [{ t: 0, v: 0.1 }] }];
    }
    const roam = new Roam();
    roam.go(0.2, 0.5);
    const chords: number[] = [];
    walk(p, roam, 64, (w, g) => {
      if (g === 5) roam.go(0.8, 0.5);
      expect(w.cut).not.toContain(CHORD);
      if (heard(w, g)[CHORD]) chords.push(g);
    });
    expect(chords).toEqual([0, 32]);
  });
  it('a far point is reached exactly in the steps it was given, without a jump', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    let x = 0.2;
    walk(p, roam, 40, (_, g) => {
      if (g === 9) roam.go(0.8, 0.5, 22);
      expect(Math.abs(roam.x - x)).toBeLessThan(0.03);
      x = roam.x;
      if (g < 30) expect(roam.x).toBeLessThan(0.79);
      if (g > 31) expect(roam.x).toBe(0.8);
    });
  });
  it('knobs glide from step to step, whatever the finger does', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.2, 0.5);
    /** where the last step left the knob */
    const last = new Map<string, number>();
    walk(p, roam, 96, (w, g) => {
      roam.go(0.2 + 0.6 * Math.abs(Math.sin(g / 7)), 0.5);
      w.launch.forEach((l, t) => {
        if (l.clip === null || l.clip < p.patterns.length) { for (const k of last.keys()) if (k.startsWith(`${t}|`)) last.delete(k); return; }
        const pt = w.project.patterns[l.clip];
        const n = trackLength(pt, t);
        for (const a of activeValues(pt, t, (g - l.started) % n, n)) {
          const was = last.get(`${t}|${a.param}`);
          if (was !== undefined) expect(a.v0).toBeCloseTo(was, 6);
          last.set(`${t}|${a.param}`, a.v1);
        }
      });
    });
    expect(last.size).toBeGreaterThan(0);
  });
  it('the map is closed: it comes to the nearest place on a bar line and is over', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.4, 0.5);
    let launch = walk(p, roam, 9, () => {});
    roam.leave(p, 23);
    expect(roam.on).toBe(true);
    launch = walk(p, roam, 30, () => {}, launch, 9);
    expect(roam.on).toBe(false);
    expect(launch.map((l) => l.clip)).toEqual(sceneState(p, 0));
  });
  it('takes you along when the place you stand at moves', () => {
    const p = two();
    delete p.patterns[0].at;
    const roam = new Roam();
    const [me] = roam.places(p);
    roam.put(me.x, me.y);
    const q = { ...p, tracks: p.tracks.map((t) => ({ ...t, vol: t.vol - 12 })) };
    const [now] = roam.places(q);
    expect(now.x).toBeLessThan(me.x);
    expect([roam.x, roam.y]).toEqual([now.x, now.y]);
  });
  it('survives an edit in the middle of it, and an empty map', () => {
    const p = two();
    const roam = new Roam();
    roam.go(0.5, 0.5);
    walk(p, roam, 8, () => {});
    const q = structuredClone(p);
    q.patterns[1].has[BASS] = false;
    q.patterns[1].steps[BASS] = q.patterns[1].steps[BASS].map((s) => ({ ...s, on: false }));
    q.tracks.pop();
    for (const pt of q.patterns) { pt.steps.pop(); pt.has.pop(); pt.trackLen.pop(); }
    walk(q, roam, 24, (w) => expect(w.launch.length).toBe(q.tracks.length), undefined, 8);
    for (const pt of q.patterns) { pt.has.fill(false); pt.steps = pt.steps.map((row) => row.map((s) => ({ ...s, on: false }))); }
    expect(roam.step({ ...q, patterns: [...q.patterns] }, 40, none(q))).toBeNull();
    expect(roam.on).toBe(false);
  });
  it('wanders over the beats of the shelf: something always plays, and the volume stays in its bounds', () => {
    for (const b of BEATS.filter((_, i) => i % 6 === 0)) {
      const p = beatProject(b);
      for (const m of neighbours(p, 0, 7, NAMES) as { scene: number; pattern: Project['patterns'][number] }[]) p.patterns[m.scene] = m.pattern;
      const roam = new Roam();
      roam.go(0.5, 0.5);
      let hits = 0;
      walk(p, roam, 256, (w, g) => {
        roam.go(0.5 + 0.45 * Math.sin(g / 17), 0.5 + 0.45 * Math.cos(g / 11));
        const on = heard(w, g);
        hits += on.filter(Boolean).length;
        on.forEach((t, i) => { if (t && isMelodic(p.tracks[i].kind)) expect(t.notes.length).toBeGreaterThan(0); });
        w.launch.forEach((l, i) => {
          if (l.clip === null) return;
          const pt = w.project.patterns[l.clip];
          for (const a of activeValues(pt, i, (g - l.started) % trackLength(pt, i), trackLength(pt, i))) if (a.param === 'vol') {
            expect(a.v0).toBeLessThanOrEqual(storedValue(p.tracks[i], 'vol')! + 0.01);
            expect(a.v0).toBeGreaterThan(storedValue(p.tracks[i], 'vol')! - 20);
          }
        });
      });
      expect(hits / 256).toBeGreaterThan(1);
    }
  });
});
