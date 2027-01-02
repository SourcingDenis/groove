// node promo/looks/list.mjs: the fifty ideas to read, promo/looks/ideas.md, and the same as data, promo/out/ideas.json. Both come from ideas.ts.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const here = import.meta.dirname, out = path.resolve(here, '../out');
// a style's own name as a hashtag, unless under that word Instagram mostly shows something that is not music
const TAG = { house: 'housemusic', footwork: 'chicagofootwork', minimal: 'minimaltechno', ballroom: 'ballroombeats', snap: 'snapmusic', dub: 'dubmusic', trance: 'trancemusic', drill: 'drillbeat', electro: 'electromusic', disco: 'discomusic', rock: 'rockdrums', soul: 'soulmusic', metal: 'metaldrums', salsa: 'salsamusic', jungle: 'junglemusic', 'lo-fi': 'lofibeats', funk: 'funkmusic', trap: 'trapbeat' };
const server = await createServer({ configFile: false, root: path.resolve(here, '../..'), server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/promo/looks/${f}`);
  const [{ IDEAS, ideaReel }, { Score }, { feel, NAME, steps, under }, { HUE }] = await Promise.all(['ideas.ts', 'score.ts', 'type.ts', 'crown.ts'].map(load));
  const all = IDEAS.map((x, i) => {
    const score = new Score(ideaReel(x.id)), { bpm, late = {} } = x.beat;
    const rows = Object.keys(x.beat.rows).map((id) => { const note = under(score, id); return { name: NAME[id], hue: HUE[id], late: late[id] ?? 0, steps: steps(score, id).map((n) => ({ n, note: note?.get(n) ?? '', soft: Math.max(...score.bar(id).filter((h) => h.n === n).map((h) => h.vel)) < 0.31 })) }; });
    const time = `${bpm} BPM, ${feel(x.beat)}${score.round > 16 ? ', 2 bars' : ''}`, plain = (w) => w.join(' ').replace(/\*/g, '');
    const tuned = (r) => r.name === 'Bass' || r.name === 'Guitar', line = (r) => `${r.name}${r.late ? ` (${r.late} ms late)` : ''}: ${r.steps.map((s) => (tuned(r) ? `${s.n} ${s.note}` : s.soft ? `(${s.n})` : s.note ? `${s.n}${s.note}` : s.n)).join(tuned(r) ? ', ' : ' ')}`;
    const pattern = rows.map(line), quiet = pattern.some((l) => l.includes('(') && !l.includes('ms late'));
    const caption = [plain(x.say[0]), '', `${x.name}, ${time}`, ...pattern, '', `${score.round > 16 ? 'Two bars of 16 steps, the second starts on 17.' : '16 steps to a bar, the beats are 1, 5, 9 and 13.'}${quiet ? ' Numbers in brackets are played quietly.' : ''}${pattern.some((l) => l.includes('/')) ? ' Two notes at one number: the first bar and the second.' : ''}`, 'Save it for your next beat. Program it in your browser: groovebox.online (link in bio)', '', `#${TAG[x.id] ?? x.name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')} #drumpattern #beatmaking #musicproduction`].join('\n');
    return { no: i + 1, id: x.id, name: x.name, group: x.group, why: x.why, time, seconds: +score.seconds.toFixed(1), say: x.say.map(plain), rows, pattern, caption };
  });
  const md = ['# 50 идей для короны', '', 'Собрано из `ideas.ts` командой `node promo/looks/list.mjs`, руками не править. Собрать рилс: `node promo/looks/make.mjs salsa --samples 10`.', '', 'Мысль рилса всегда видна по форме: чем дольше инструмент молчит, тем выше прыгает его шар. Всё, что тексты говорят о паттерне, проверяет `tests/reel-ideas.test.ts`.'];
  let group = '';
  for (const x of all) {
    if (x.group !== group) md.push('', `## ${(group = x.group)}`);
    md.push('', `### ${x.no}. ${x.name}`, '', `\`${x.id}\`, ${x.time}, ${x.seconds} с`, '', `**Мысль.** ${x.why}.`, '', `**На экране.** ${x.say.join(' / ')}`, '', '```', ...x.pattern, '```');
  }
  fs.writeFileSync(path.join(here, 'ideas.md'), `${md.join('\n')}\n`);
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'ideas.json'), `[\n${all.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${all.length} ideas`);
} finally { await server.close(); }
