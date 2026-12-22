import { describe, expect, it } from 'vitest';
import { arrBars, blockAt } from '../src/arrangement';
import { holdsNotes } from '../src/engine/sequencer';
import { ORDER, type Role } from '../src/lab/build';
import { completeScene, ensureRole, filledRoles, formFor, guideProject, nextStage, planSong, roleTracks, sceneBars, SONG_FORMS, takesFor, writeTake } from '../src/lab/guide';
import { GENRES } from '../src/lab/starter';
import { migrate } from '../src/model';
import { Store } from '../src/store/store';

const none = { beat: false, bass: false, chords: false, lead: false, bells: false } as Record<Role, boolean>;
const settings = (style = 'auto', seed = 7) => () => ({ mood: 'hypnotic' as const, bars: 2, density: 0.6, style, seed });
const built = (skipped: Role[] = [], genre = GENRES[0]) => {
  const s = new Store(guideProject(genre));
  completeScene(s, 0, skipped, settings());
  return s;
};

describe('the guide starts clean', () => {
  it('every style gives its tempo, key and sounds, every instrument and no notes', () => {
    for (const g of GENRES) {
      const p = guideProject(g);
      expect([p.bpm, p.key, p.swing]).toEqual([g.bpm, g.key, g.swing]);
      expect(filledRoles(p, 0)).toEqual(none);
      expect(p.patterns.every((pt) => pt.has.every((h) => !h))).toBe(true);
      for (const r of ORDER) expect(roleTracks(p, r).length, r).toBe(r === 'beat' ? 3 : 1);
      if (g.sound?.presets?.bass) expect(p.tracks[roleTracks(p, 'bass')[0]].preset).toBe(g.sound.presets.bass);
    }
  });
});

describe('what comes next', () => {
  it('walks the parts, passes over the skipped ones and ends at the song', () => {
    expect(nextStage(none, [])).toBe('beat');
    expect(nextStage({ ...none, beat: true }, [], 'beat')).toBe('bass');
    expect(nextStage({ ...none, beat: true }, ['bass'], 'bass')).toBe('chords');
    expect(nextStage({ ...none, beat: true, bass: true, chords: true, lead: true }, ['bells'], 'lead')).toBe('song');
  });
  it('comes back to a part that was jumped over', () => {
    expect(nextStage({ beat: true, bass: false, chords: true, lead: true, bells: true }, [], 'bells')).toBe('bass');
  });
  it('has no song without a part', () => {
    expect(nextStage(none, [...ORDER])).toBeNull();
  });
});

describe('takes', () => {
  it('are fitted to the parts already there and replace the part, not add to it', () => {
    const s = new Store(guideProject(GENRES[0]));
    const beat = takesFor(s.get(), 'beat', 0, settings('four')()).items[0];
    writeTake(s, 'beat', 0, 2, beat.part);
    const [kick, snare] = roleTracks(s.get(), 'beat');
    expect(holdsNotes(s.get().patterns[0], snare)).toBe(true);
    const bass = takesFor(s.get(), 'bass', 0, settings()());
    expect(bass.ctx.from).toEqual(['beat']);
    expect(bass.items.length).toBeGreaterThan(1);

    writeTake(s, 'beat', 0, 2, takesFor(s.get(), 'beat', 0, settings('kick')()).items[0].part);
    expect(holdsNotes(s.get().patterns[0], kick)).toBe(true);
    expect(holdsNotes(s.get().patterns[0], snare)).toBe(false);
    s.undo(); // one step back is the whole old beat
    expect(holdsNotes(s.get().patterns[0], snare)).toBe(true);
  });
  it('take the length of the scene', () => {
    const s = new Store(guideProject(GENRES[0]));
    expect(sceneBars(s.get(), 0)).toBe(2);
    writeTake(s, 'bass', 0, 4, takesFor(s.get(), 'bass', 0, { ...settings()(), bars: 4 }).items[0].part);
    expect(sceneBars(s.get(), 0)).toBe(4);
  });
  it('get an instrument when the project has none', () => {
    const s = new Store(guideProject(GENRES[0]));
    s.removeTrack(roleTracks(s.get(), 'bells')[0]);
    expect(roleTracks(s.get(), 'bells')).toEqual([]);
    expect(ensureRole(s, 'bells')).toBe(true);
    expect(roleTracks(s.get(), 'bells').length).toBe(1);
  });
});

describe('finish it for me', () => {
  it('fills what is missing and leaves alone what is there or was skipped', () => {
    const s = new Store(guideProject(GENRES[1]));
    writeTake(s, 'beat', 0, 2, takesFor(s.get(), 'beat', 0, settings()()).items[0].part);
    const kick = roleTracks(s.get(), 'beat')[0];
    const before = JSON.stringify(s.get().patterns[0].steps[kick]);
    const made = completeScene(s, 0, ['bells'], settings());
    expect(made.map((m) => m.role)).toEqual(['bass', 'chords', 'lead']);
    expect(JSON.stringify(s.get().patterns[0].steps[kick])).toBe(before);
    expect(filledRoles(s.get(), 0)).toEqual({ beat: true, bass: true, chords: true, lead: true, bells: false });
  });
});

describe('the song', () => {
  it('no form has a silent bar, and every block has a clip to play', () => {
    for (const skipped of [[], ['bells'], ['chords', 'lead', 'bells'], ['beat', 'bass', 'chords', 'bells']] as Role[][]) {
      const s = built(skipped);
      for (const f of SONG_FORMS) {
        s.arrSong(planSong(s.get(), 0, f.id, 3)!);
        const p = s.get();
        for (let bar = 0; bar < arrBars(p.arr); bar++) expect(p.tracks.some((_, t) => blockAt(p.arr, t, bar)), `${f.id} ${bar}`).toBe(true);
        for (const b of p.arr) expect(holdsNotes(p.patterns[b.scene], b.track)).toBe(true);
        expect(p.marks?.[0]).toEqual({ bar: 0, label: 'Intro' });
        expect(p.mode).toBe('arrangement');
        s.undo();
      }
    }
  });
  it('varies the repeat but keeps the kick and the chords', () => {
    const s = built();
    const plan = planSong(s.get(), 0, 'song', 3)!;
    s.arrSong(plan);
    const p = s.get();
    const row = (scene: number, t: number) => JSON.stringify(p.patterns[scene].steps[t]);
    expect(plan.alt).toBe(1);
    expect(row(1, roleTracks(p, 'beat')[0])).toBe(row(0, roleTracks(p, 'beat')[0]));
    expect(row(1, roleTracks(p, 'chords')[0])).toBe(row(0, roleTracks(p, 'chords')[0]));
    expect(row(1, roleTracks(p, 'lead')[0])).not.toBe(row(0, roleTracks(p, 'lead')[0]));
    s.undo(); // the copy, the timeline and the sections are one step
    expect(s.get().arr).toEqual([]);
    expect(s.get().patterns[1].has.some(Boolean)).toBe(false);
  });
  it('laid out again, it reuses the scene of the copy', () => {
    const s = built();
    const a = planSong(s.get(), 0, 'song', 3)!;
    s.arrSong(a);
    s.arrSong(planSong(s.get(), 0, 'club', 4, a.alt)!);
    expect(s.get().patterns.filter((pt) => pt.has.some(Boolean)).length).toBe(2);
  });
  it('plays the loop itself when no scene is free, and is nothing without notes', () => {
    const s = built();
    for (let i = 1; i < s.get().patterns.length; i++) s.createClip(0, i);
    const plan = planSong(s.get(), 0, 'song', 3)!;
    expect(plan.alt).toBe(-1);
    expect(plan.arr.every((b) => b.scene === 0)).toBe(true);
    expect(planSong(guideProject(GENRES[0]), 0, 'song', 1)).toBeNull();
  });
  it('survives saving', () => {
    const s = built();
    s.arrSong(planSong(s.get(), 0, 'club', 3)!);
    const back = migrate(JSON.parse(JSON.stringify(s.get())))!;
    expect(back.arr).toEqual(s.get().arr);
    expect(back.marks).toEqual(s.get().marks);
  });
  it('suits the style', () => {
    expect(formFor('techno')).toBe('club');
    expect(formFor('lofi')).toBe('song');
    expect(formFor(null)).toBe('song');
  });
});
