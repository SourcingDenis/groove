import { describe, expect, it } from 'vitest';
import { HUE } from '../promo/looks/crown';
import { ideaReel, IDEAS } from '../promo/looks/ideas';
import { Score } from '../promo/looks/score';
import { card, NAME, steps, under } from '../promo/looks/type';

const scores = new Map(IDEAS.map((x) => [x.id, new Score(ideaReel(x.id))]));
const at = (id: string, part: string) => steps(scores.get(id)!, part);
const gaps = (id: string, part: string) => at(id, part).map((n, i, l) => (l[i + 1] ?? l[0] + 16) - n);
const meet = (id: string, a: string, b: string) => at(id, a).filter((n) => at(id, b).includes(n));
const parts = (id: string) => scores.get(id)!.reel.parts.map((p) => p.id);
const loud = (id: string, part: string) => scores.get(id)!.bar(part).map((h) => h.vel);
const BEATS = [1, 5, 9, 13], all = (n: number, x: number) => Array.from({ length: n }, () => x);

describe('the fifty ideas', () => {
  it('are fifty, and no two share a name, an opening, a close or a beat', () => {
    expect(IDEAS).toHaveLength(50);
    for (const key of [(x) => x.id, (x) => x.name, (x) => x.say[0].join(' '), (x) => x.say.at(-1)!.join(' '), (x) => x.why, (x) => JSON.stringify(x.beat.rows)] as ((x: (typeof IDEAS)[number]) => string)[]) expect(new Set(IDEAS.map(key)).size).toBe(50);
  });
  it.each(IDEAS.map((x) => [x.id, x] as const))('%s: words for every drum in its turn, short enough to read, and a card that fits', (id, x) => {
    const score = scores.get(id)!, ids = parts(id);
    expect(x.say).toHaveLength(ids.length + 2);
    ids.forEach((p, i) => expect(x.say[i + 1][0].startsWith(`*${NAME[p]}`), `${id}: ${p}`).toBe(true));
    for (const line of x.say.flat()) expect(line.replace(/\*/g, '').length, line).toBeLessThanOrEqual(25);
    // no scene shorter than a second and a half, no reel longer than half a minute, the card long enough to be caught
    for (const s of score.stages) expect(s.to - s.from).toBeGreaterThan(1.5);
    expect(score.seconds).toBeLessThan(30);
    expect(score.stages.at(-1)!.to - score.stages.at(-1)!.from).toBeGreaterThan(3);
    const c = card(score); expect(c.size).toBeGreaterThan(58); // and nothing stands on anything else
    for (const r of c.rows) { const ys = [...new Set(r.at.map((q) => q.y))]; if (ys.length > 1) expect(ys[1] - ys[0]).toBeGreaterThan(c.size * (r.notes ? 1.5 : 1)); }
    expect(Math.max(...c.rows.flatMap((r) => r.at.map((q) => q.y)))).toBeLessThan(1480);
    // a colour a drum: no two in one reel
    expect(new Set(ids.map((p) => HUE[p])).size).toBe(ids.length);
  });
  it('say what is so: the shape of the kick', () => {
    gaps('house', 'bass').forEach((n, i, l) => expect(n).not.toBe(l[(i + 1) % l.length])); expect(gaps('house', 'clap')).toEqual([8, 8]); expect(meet('house', 'open', 'kick')).toEqual([]);
    expect(gaps('two-step', 'kick')).toEqual([10, 6]); expect([2, 6, 10, 14].filter((n) => at('two-step', 'hat').includes(n))).toEqual([]);
    expect(at('dnb', 'kick')).toEqual([1, 3, 11]); expect(at('dnb', 'hat').length).toBe(2 * at('dnb', 'bass').length);
    expect(gaps('jersey', 'kick')).toEqual([4, 4, 3, 3, 2]); expect(at('jersey', 'bass')).toEqual(at('jersey', 'kick'));
    expect(gaps('footwork', 'kick')).toEqual([3, 3, 3, 3, 3, 1]); expect(at('footwork', 'bass')).toEqual(at('footwork', 'kick').filter((_, i) => i % 2 === 0));
    expect(gaps('gqom', 'kick')).toEqual([3, 3, 3, 3, 2, 2]); expect(meet('gqom', 'tom', 'kick')).toEqual([]); expect(at('gqom', 'bass')).toEqual(at('gqom', 'kick'));
    expect(at('boom-bap', 'kick')).toEqual([1, 8, 11]); expect(at('boom-bap', 'hat')).toContain(9); expect(at('boom-bap', 'bass')).toEqual(at('boom-bap', 'kick'));
    expect(at('breakbeat', 'kick')).toEqual([1, 11, 12, 15]); expect(meet('breakbeat', 'kick', 'bass')).toEqual(at('breakbeat', 'kick'));
    expect(gaps('trip-hop', 'kick')).toEqual([2, 5, 3, 6]); expect(gaps('trip-hop', 'snare')).toEqual([8, 8]);
    expect(at('tech-house', 'kick')).toEqual([...BEATS, 16]); expect(at('tech-house', 'rim').filter((n) => BEATS.includes(n))).toEqual([]); expect(meet('tech-house', 'bass', 'kick')).toEqual([]);
  });
  it('say what is so: one jump', () => {
    for (const [id, p] of [['dubstep', 'snare'], ['reggae', 'kick'], ['reggae', 'rim'], ['minimal', 'rim'], ['ballroom', 'open']] as const) expect(gaps(id, p)).toEqual([16]);
    // the kick is half way through its jump, at the top of it, on the 1, where nobody plays
    expect(parts('reggae').flatMap((p) => at('reggae', p))).not.toContain(1); expect([at('reggae', 'kick'), at('reggae', 'rim'), at('reggae', 'hat'), at('reggae', 'guitar')]).toEqual([[9], [9], [3, 5, 7, 9, 11, 13, 15], [5, 13]]); expect(at('reggae', 'bass')[0]).toBe(at('reggae', 'guitar')[0]);
    expect([...under(scores.get('reggae')!, 'guitar').values()]).toEqual(['Am/G', 'Am/G']); expect(scores.get('reggae')!.bar('hat').map((h) => +h.at.toFixed(2))).toEqual([2.48, 4, 6.48, 8, 10.48, 12, 14.48]);
    expect(at('ballroom', 'open')).toEqual([13]); expect(gaps('ballroom', 'rim')).toEqual([3, 3, 4, 3, 3]); expect(meet('ballroom', 'bass', 'rim')).toEqual(at('ballroom', 'bass'));
    expect(new Set(parts('snap').flatMap((p) => at('snap', p))).size).toBe(6);
    expect(gaps('pop-80s', 'tom')).toEqual([1, 1, 1, 13]); expect(at('pop-80s', 'kick')).toEqual([1, 9, 11]);
    expect(at('dub', 'rim')).toEqual([1, 4, 7, 10]); expect(at('dub', 'guitar')).toEqual([5, 13]); expect(loud('dub', 'rim')).toEqual([...loud('dub', 'rim')].sort((a, b) => b - a)); expect(new Set(loud('dub', 'rim')).size).toBe(4);
  });
  it('say what is so: who meets whom', () => {
    expect(at('trance', 'bass')).toEqual(BEATS.map((n) => n + 2)); expect(meet('trance', 'kick', 'bass')).toEqual([]);
    expect(at('psytrance', 'bass')).toHaveLength(12); expect(meet('psytrance', 'kick', 'bass')).toEqual([]);
    expect(meet('latin-house', 'kick', 'cowbell')).toEqual([1, 13]); expect(gaps('latin-house', 'cowbell')).toEqual([3, 3, 4, 2, 4]); expect(meet('latin-house', 'bass', 'cowbell')).toEqual(at('latin-house', 'bass').slice(0, 3));
    expect(gaps('afro-house', 'conga')).toEqual([3, 3, 3, 3, 4]); expect(meet('afro-house', 'bass', 'conga')).toEqual(at('afro-house', 'bass'));
    expect(at('amapiano', 'bass')[0]).toBe(4); expect(at('amapiano', 'rim')).toEqual([4, 7, 11, 14]);
    expect(meet('jungle', 'kick', 'snare')).toEqual([]); expect([...at('jungle', 'kick'), ...at('jungle', 'snare')]).toHaveLength(9); expect(at('jungle', 'bass')).toHaveLength(2);
    expect(at('baile-funk', 'kick')).toEqual([1, 11]); expect(at('baile-funk', 'snare')).toEqual([4, 7, 13]);
    expect([at('bhangra', 'kick').length, at('bhangra', 'conga').length, meet('bhangra', 'kick', 'conga').length]).toEqual([6, 10, 0]); expect(at('bhangra', 'bass')).toEqual(at('bhangra', 'kick'));
    expect([at('samba', 'kick'), at('samba', 'tom')]).toEqual([[1, 9], [5, 13]]); expect(loud('samba', 'tom')[0]).toBeGreaterThan(loud('samba', 'kick')[0]); expect(at('samba', 'shaker')).toHaveLength(16);
    expect(at('afrobeats', 'kick')).toEqual(BEATS); expect(at('afrobeats', 'rim')).toEqual([4, 7, 11, 15]); expect(at('afrobeats', 'bass').map((n) => (at('afrobeats', 'kick').includes(n) ? 'kick' : at('afrobeats', 'rim').includes(n) ? 'rim' : ''))).toEqual(['kick', 'rim', 'kick', 'rim']);
    expect(at('drill', 'snare')).toEqual([9, 29]); expect(at('drill', 'hat')).toEqual([0, 8, 16, 24].flatMap((n) => [n + 1, n + 4, n + 7])); expect(meet('drill', 'kick', 'snare')).toEqual([]); expect(at('drill', 'bass')).toEqual(at('drill', 'kick'));
    // two bars go round together: 20 steps of 32, then 12
    expect(scores.get('drill')!.bar('snare').map((h) => h.at)).toEqual([4, 14]); expect(scores.get('drill')!.seconds).toBeCloseTo((14 * 240) / 142, 6);
    expect([...at('dancehall', 'kick'), ...at('dancehall', 'snare')].sort((a, b) => a - b)).toEqual([1, 4, 7, 9, 12, 15]); expect(at('dancehall', 'bass')).toEqual([1, 4, 7, 9, 12, 15]);
  });
  it('say what is so: counting and symmetry', () => {
    for (const p of parts('techno')) expect(new Set(gaps('techno', p)).size, p).toBe(1);
    for (const p of parts('electro')) expect(at('electro', p).map((n) => ((17 - n) % 16) + 1).sort((a, b) => a - b), p).toEqual(at('electro', p));
    for (const p of parts('phonk')) expect(at('phonk', p).map((n) => ((n + 7) % 16) + 1).sort((a, b) => a - b), p).toEqual(at('phonk', p));
    expect(gaps('disco', 'bass')).toEqual(all(8, 2));
    expect(parts('rock').map((p) => at('rock', p).length)).toEqual([2, 2, 8]);
    expect(at('miami-bass', 'hat')).toHaveLength(16); expect(at('miami-bass', 'kick')).toEqual([1, 7, 8, 11]);
    expect(gaps('hardgroove', 'tom')).toEqual([3, 2, 2, 3, 2, 2, 2]);
    expect(at('soul', 'snare')).toEqual(BEATS); expect(at('soul', 'kick')).toEqual([7, 15]); expect(gaps('soul', 'bass')).toEqual([3, 1, 3, 1, 3, 1, 3, 1]);
    expect(at('metal', 'kick')).toHaveLength(16); expect(at('metal', 'bass')).toHaveLength(4);
  });
  it('say what is so: claves and dances', () => {
    expect(gaps('salsa', 'rim')).toEqual([3, 3, 4, 2, 4]); expect(at('salsa', 'bass')).not.toContain(1);
    expect(at('bossa-nova', 'rim')).toEqual([1, 4, 7, 11, 14]); expect(gaps('bossa-nova', 'kick')).toEqual([3, 1, 3, 1, 3, 1, 3, 1]); expect(at('bossa-nova', 'bass')).toEqual(at('bossa-nova', 'kick'));
    expect(at('rumba', 'rim')).toEqual([1, 4, 8, 11, 13]); expect(at('rumba', 'conga').filter((n) => n < 9)).toHaveLength(3); expect(at('rumba', 'conga')).toHaveLength(6);
    expect(at('reggaeton', 'snare')).toEqual([4, 7, 12, 15]); expect(gaps('reggaeton', 'bass')).toEqual([3, 3, 2, 3, 3, 2]);
    expect(gaps('cumbia', 'shaker')).toEqual([2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1]);
    expect(at('cha-cha', 'conga')).toEqual([1, 13, 15]); expect(meet('cha-cha', 'bass', 'conga')).toEqual([1, 13, 15]);
    expect(gaps('soukous', 'snare')).toEqual([3, 3, 4, 1, 5]); expect(at('soukous', 'bass')).toEqual(at('soukous', 'snare'));
  });
  it('say what is so: time and loudness', () => {
    expect(IDEAS.find((x) => x.id === 'lo-fi')!.beat.late).toEqual({ rim: 32, hat: 14, bass: 20 });
    const hop = scores.get('new-jack-swing')!.bar('hat').map((h, i, l) => (l[i + 1]?.at ?? 16) - h.at); hop.forEach((n, i) => expect(n).toBeCloseTo(i % 2 ? 0.68 : 1.32, 6));
    expect(loud('funk', 'snare').filter((v) => v > 0.9)).toHaveLength(2); expect(loud('funk', 'snare').filter((v) => v < 0.31)).toHaveLength(4);
    expect(scores.get('trap')!.bar('hat').filter((h) => h.roll > 1).map((h) => [h.n, h.roll])).toEqual([...all(3, 7).map((n) => [n, 3]), ...all(4, 15).map((n) => [n, 4])]);
    expect(at('speed-garage', 'snare')).toEqual([5, 8, 10, 13]); expect(at('speed-garage', 'bass')[0]).toBeGreaterThan(1);
  });
});
