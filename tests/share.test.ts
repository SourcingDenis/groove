import { describe, expect, it } from 'vitest';
import { shareData, shareFile, shareLink } from '../src/share';
import { shareBeat } from '../src/beatlink';
import { defaultProject } from '../src/model';
import { MAX_SHARE_URL, SHARE_PREFIX } from '../src/projects';

const data = shareData({ origin: 'https://a.test', pathname: '/groove/' });

describe('shareData', () => {
  it('shares the page without query or hash', () => {
    expect(data.url).toBe('https://a.test/groove/');
    expect(data.title).toBeTruthy();
  });
});

describe('shareLink', () => {
  it('uses the share sheet when there is one', async () => {
    const got: string[] = [];
    expect(await shareLink({ share: async (d) => void got.push(d.url) }, data)).toBe('shared');
    expect(got).toEqual(['https://a.test/groove/']);
  });
  it('a closed sheet is not an error and does not copy', async () => {
    let copied = false;
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    const r = await shareLink({ share: async () => { throw abort; }, clipboard: { writeText: async () => { copied = true; } } }, data);
    expect(r).toBe('cancelled');
    expect(copied).toBe(false);
  });
  it('copies the link without a share sheet, or when the sheet breaks or refuses the data', async () => {
    const out: string[] = [];
    const clipboard = { writeText: async (s: string) => void out.push(s) };
    expect(await shareLink({ clipboard }, data)).toBe('copied');
    expect(await shareLink({ share: async () => { throw new Error('boom'); }, clipboard }, data)).toBe('copied');
    expect(await shareLink({ share: async () => {}, canShare: () => false, clipboard }, data)).toBe('copied');
    expect(out).toEqual(Array(3).fill('https://a.test/groove/'));
  });
  it('reports failure when nothing works', async () => {
    expect(await shareLink({}, data)).toBe('failed');
    expect(await shareLink({ clipboard: { writeText: async () => { throw new Error('denied'); } } }, data)).toBe('failed');
  });
});

describe('shareFile', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'beat.wav', { type: 'audio/wav' });
  it('hands the file to the share sheet', async () => {
    const got: File[][] = [];
    const nav = { canShare: () => true, share: async (d: { files: File[] }) => void got.push(d.files) };
    expect(await shareFile(nav, file, { title: 'Beat' })).toBe('shared');
    expect(got).toEqual([[file]]);
  });
  it('asks the browser whether it takes this file, and says unsupported when it does not', async () => {
    let shared = false;
    const share = async () => { shared = true; };
    expect(await shareFile({ share, canShare: () => false }, file)).toBe('unsupported');
    expect(await shareFile({ share }, file)).toBe('unsupported'); // no way to ask: do not guess
    expect(await shareFile({}, file)).toBe('unsupported');
    expect(shared).toBe(false);
  });
  it('a closed sheet is cancelled, any other error is a failure', async () => {
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    expect(await shareFile({ canShare: () => true, share: async () => { throw abort; } }, file)).toBe('cancelled');
    expect(await shareFile({ canShare: () => true, share: async () => { throw new Error('NotAllowedError'); } }, file)).toBe('failed');
  });
});

describe('shareBeat', () => {
  const loc = { origin: 'https://a.test', pathname: '/groove/' };
  const words = { title: 'A beat', text: 'Open it' };
  it('shares a link that carries the beat', async () => {
    const got: string[] = [];
    const r = await shareBeat(defaultProject(), words, loc, { share: async (d) => void got.push(d.url) });
    expect(r.status).toBe('shared');
    expect(r.url.startsWith('https://a.test/groove/' + SHARE_PREFIX)).toBe(true);
    expect(got).toEqual([r.url]);
    expect(r.samples).toEqual([]);
  });
  it('copies the link when there is no share sheet, and returns it when nothing works', async () => {
    const out: string[] = [];
    const copied = await shareBeat(defaultProject(), words, loc, { clipboard: { writeText: async (t) => void out.push(t) } });
    expect(copied.status).toBe('copied');
    expect(out).toEqual([copied.url]);
    expect((await shareBeat(defaultProject(), words, loc, {})).status).toBe('failed');
  });
  it('names the tracks whose samples a link cannot carry', async () => {
    const p = defaultProject();
    p.tracks[7].sample = 'smp1';
    expect((await shareBeat(p, words, loc, {})).samples).toEqual([p.tracks[7].name]);
  });
  it('does not send a beat that is too big for a link', async () => {
    const p = defaultProject();
    // a long, unrepetitive project: every step of every scene on every track with its own pitch and length
    p.patterns.forEach((pt, i) => pt.steps.forEach((row, t) => row.forEach((st, k) => { st.on = true; st.notes = [30 + ((i * 7 + t * 13 + k * 5) % 60)]; st.vel = ((i + t + k) % 9) / 10; st.len = 1 + ((i + k) % 3); })));
    let called = false;
    const r = await shareBeat(p, words, loc, { share: async () => { called = true; } });
    expect(r.url.length).toBeGreaterThan(MAX_SHARE_URL);
    expect(r.status).toBe('toobig');
    expect(called).toBe(false);
  });
});
