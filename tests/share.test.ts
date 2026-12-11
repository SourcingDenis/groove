import { describe, expect, it } from 'vitest';
import { shareData, shareLink } from '../src/share';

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
