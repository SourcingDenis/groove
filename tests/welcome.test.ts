import { describe, expect, it } from 'vitest';
import { defaultProject, migrate } from '../src/model';
import { GENRES, starterProject } from '../src/lab/starter';
import { UK } from '../src/lang/uk';
import { columns } from '../src/simple';
import { markTourSeen, tourSeen, tourToOffer } from '../src/tour';
import {
  autoGenerateLeft, countLaunch, INSTALL_AFTER_LAUNCHES, INSTALL_HINT, installOffer, markWelcomeSeen, phoneHintsOn, phoneProject, PHONE_HINTS,
  usedAutoGenerate, welcomeLikely, welcomeSeen, welcomeToOffer, type InstallEnv, type PhoneHint,
} from '../src/welcome';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const blocked = {
  getItem: () => { throw new Error('storage blocked'); },
  setItem: () => { throw new Error('storage blocked'); },
};

describe('when the start screen opens', () => {
  it('is likely on a phone that has never seen a start screen or a tour', () => {
    expect(welcomeLikely({ storage: mem(), phone: true })).toBe(true);
    expect(welcomeToOffer({ storage: mem(), phone: true }, true)).toBe(true);
  });

  it('waits for the library: a saved project means someone who has been here', () => {
    expect(welcomeToOffer({ storage: mem(), phone: true }, false)).toBe(false);
  });

  it('is for the phone interface only', () => {
    expect(welcomeLikely({ storage: mem(), phone: false })).toBe(false);
  });

  it('stays out of automated browsers and shared beat links', () => {
    expect(welcomeLikely({ storage: mem(), phone: true, webdriver: true })).toBe(false);
    expect(welcomeLikely({ storage: mem(), phone: true, sharedLink: true })).toBe(false);
  });

  it('does not come back once answered, nor after the tour was seen', () => {
    const s = mem();
    markWelcomeSeen(s);
    expect(welcomeSeen(s)).toBe(true);
    expect(welcomeLikely({ storage: s, phone: true })).toBe(false);
    const toured = mem();
    markTourSeen(toured);
    expect(welcomeLikely({ storage: toured, phone: true })).toBe(false);
  });

  it('answering it also settles the modal tour', () => {
    const s = mem();
    expect(tourToOffer({ storage: s })).toBe('full');
    markWelcomeSeen(s);
    expect(tourSeen(s)).toBe(true);
    expect(tourToOffer({ storage: s })).toBeNull();
  });

  it('never opens when nothing can be remembered', () => {
    expect(welcomeLikely({ storage: blocked, phone: true })).toBe(false);
    expect(welcomeLikely({ storage: null, phone: true })).toBe(false);
    expect(welcomeLikely({ phone: true })).toBe(false);
    expect(() => markWelcomeSeen(blocked)).not.toThrow();
    expect(welcomeSeen(blocked)).toBe(false);
  });
});

describe('the hints that replace the modal tour', () => {
  it('belong to people who came through the start screen', () => {
    const s = mem();
    expect(phoneHintsOn(s)).toBe(false);
    markWelcomeSeen(s);
    expect(phoneHintsOn(s)).toBe(true);
  });

  it('have a Ukrainian text each, and a Ukrainian button where they have one', () => {
    for (const h of Object.values(PHONE_HINTS) as PhoneHint[]) {
      expect(UK[h.text], h.id).toBeTruthy();
      if (h.action) expect(UK[h.action], `${h.id} button`).toBeTruthy();
    }
  });

  it('have distinct ids', () => {
    const ids = Object.values(PHONE_HINTS).map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the generator that opens by itself', () => {
  it('opens on the first two empty clips a newcomer visits, then leaves them alone', () => {
    const s = mem();
    const opened: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const on = autoGenerateLeft(s);
      opened.push(on);
      if (on) usedAutoGenerate(s);
    }
    expect(opened).toEqual([true, true, false, false]);
  });

  it('is off when storage cannot be read, so it never repeats', () => {
    expect(autoGenerateLeft(blocked)).toBe(false);
    expect(autoGenerateLeft(null)).toBe(false);
    expect(() => usedAutoGenerate(blocked)).not.toThrow();
  });
});

describe('the lean phone project', () => {
  const LEAN = ['kick', 'hat', 'hat', 'snare', 'snare', 'snare', 'bass', 'chord', 'lead'];
  const kinds = (p: ReturnType<typeof defaultProject>) => columns(p).map((c) => c.kind);

  it('drops the empty Bell and Sample and orders the kit, Bass, Chords, Lead', () => {
    const p = phoneProject(defaultProject());
    expect(kinds(p)).toEqual(LEAN);
    expect(p.tracks.map((t) => t.name)).toEqual(['Kick', 'Closed hat', 'Open hat', 'Snare', 'Clap', 'Tom', 'Bass', 'Chord', 'Lead']);
  });

  it('keeps every clip that was there', () => {
    const base = defaultProject();
    const p = phoneProject(base);
    const has = (kind: string) => p.patterns[0].has[p.tracks.findIndex((t) => t.kind === kind)];
    for (const k of ['kick', 'snare', 'hat', 'bass', 'chord']) expect(has(k), k).toBe(true);
    expect(has('lead')).toBe(false);
    // the notes moved with their tracks
    const chord = p.tracks.findIndex((t) => t.kind === 'chord');
    expect(p.patterns[0].steps[chord][0].notes).toEqual([57, 60, 64]);
    expect(p.patterns.every((pt) => pt.steps.length === p.tracks.length && pt.has.length === p.tracks.length && pt.trackLen.length === p.tracks.length)).toBe(true);
  });

  it('keeps an instrument that has a clip in it', () => {
    const base = defaultProject();
    const bell = base.tracks.findIndex((t) => t.kind === 'bell');
    base.patterns[2].steps[bell][0].on = true;
    base.patterns[2].has[bell] = true;
    expect(kinds(phoneProject(base))).toContain('bell');
  });

  it('keeps a sampler that holds a sample', () => {
    const base = defaultProject();
    base.tracks[base.tracks.findIndex((t) => t.kind === 'sampler')].sample = 'smp1';
    expect(kinds(phoneProject(base))).toContain('sampler');
  });

  it('does not change the project it is given', () => {
    const base = defaultProject();
    const before = JSON.stringify(base);
    phoneProject(base);
    expect(JSON.stringify(base)).toBe(before);
  });

  it.each(GENRES.map((g) => [g.id, g] as const))('%s: a starter beat keeps every part, tempo and sound', (_, g) => {
    const full = starterProject(g, 42);
    const p = phoneProject(full);
    expect(kinds(p)).toEqual(LEAN);
    expect(p.bpm).toBe(g.bpm);
    expect(p.key).toEqual(g.key);
    // every drum of the kit has something to play
    expect(p.patterns[0].has.slice(0, 6)).toEqual([true, true, true, true, true, true]);
    const at = (q: typeof p, kind: string) => q.tracks.findIndex((t) => t.kind === kind);
    for (const k of ['kick', 'snare', 'hat', 'chord', 'bass', 'lead']) {
      expect(p.patterns[0].has[at(p, k)], k).toBe(true);
      // presets and effects stayed with their tracks
      expect(p.tracks[at(p, k)].preset, k).toBe(full.tracks[at(full, k)].preset);
      expect(p.tracks[at(p, k)].devices.length, k).toBe(full.tracks[at(full, k)].devices.length);
    }
    expect(JSON.stringify(p.patterns[0].steps[at(p, 'bass')])).toBe(JSON.stringify(full.patterns[0].steps[at(full, 'bass')]));
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull(); // saves and loads
  });
});

describe('offering to install the app', () => {
  const base: InstallEnv = { launches: INSTALL_AFTER_LAUNCHES, installed: false, canInstall: true, ios: false, playing: false, dismissed: false };
  it('counts visits, this one included', () => {
    const storage = mem();
    expect(countLaunch(storage)).toBe(1);
    expect(countLaunch(storage)).toBe(2);
    expect(countLaunch(storage)).toBe(3);
  });
  it('counts nothing where nothing can be stored, so the offer never comes', () => {
    expect(countLaunch(null)).toBe(1);
    expect(countLaunch(blocked)).toBe(1);
    expect(installOffer({ ...base, launches: countLaunch(blocked) })).toBeNull();
  });
  it('waits for the third visit', () => {
    expect(installOffer({ ...base, launches: INSTALL_AFTER_LAUNCHES - 1 })).toBeNull();
    expect(installOffer(base)).toBe('prompt');
    expect(installOffer({ ...base, launches: 40 })).toBe('prompt');
  });
  it('uses the browser prompt when there is one and the Share-menu steps on iPhone', () => {
    expect(installOffer({ ...base, canInstall: false, ios: true })).toBe('ios');
    expect(installOffer({ ...base, canInstall: true, ios: true })).toBe('prompt');
    expect(installOffer({ ...base, canInstall: false, ios: false })).toBeNull();
  });
  it('stays quiet when installed, playing or already closed', () => {
    expect(installOffer({ ...base, installed: true })).toBeNull();
    expect(installOffer({ ...base, playing: true })).toBeNull();
    expect(installOffer({ ...base, dismissed: true })).toBeNull();
  });
  it('has Ukrainian text for both versions of the card', () => {
    for (const s of [INSTALL_HINT.prompt.text, INSTALL_HINT.prompt.action, INSTALL_HINT.ios.text]) expect(UK[s], s).toBeTruthy();
  });
});
