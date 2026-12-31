// node promo/film/takes.cjs <take> [dry]: what the hands do, bar by bar, in every take. `dry` keeps a picture twice a bar instead of every frame.
const { open } = require('./cam.cjs');
const [name, dry] = process.argv.slice(2);
const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

/** a script written in bars */
function score(bar) {
  const list = [], at = (b, run) => list.push({ at: b * bar, do: run });
  return {
    list, at,
    tap: (b, sel, text, fx, fy) => at(b, (c) => c.tap(sel, text, fx, fy)),
    jump: (b, sel, text) => at(b, (c) => c.jump(sel, text)),
    flip: (b, kind) => at(b, (c) => c.flip(kind)),
    mark: (b, as, sel, text) => at(b, (c) => c.mark(as, sel, text)),
    /** press at one place of an element and drag through others: [[fx, fy] …] */
    drag: (b, bars, sel, text, way) => {
      let box; const p = ([fx, fy]) => [box.x + box.w * fx, box.y + box.h * fy];
      list.push({ at: b * bar, for: bars * bar,
        start: async (c) => { box = await c.box(sel, text, true); await c.down(...p(way[0])); },
        move: async (k, c) => { const n = way.length - 1, i = Math.min(n - 1, Math.floor(k * n)), q = inOut(k * n - i), [x0, y0] = p(way[i]), [x1, y1] = p(way[i + 1]); await c.move(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); },
        end: (c) => c.up() });
    },
  };
}
const PLAY = { phone: '[data-tour=simple-play]', desk: '.play' };
const roll = async (c, s, bar, from, bars, o = {}) => { await c.toBar(from, bar); await c.roll(name, bars * bar, s.list, { dry: !!dry, every: Math.round((bar * 30) / 2), ...o }); await c.close(); };

/** the app's own tour: its light stays, its card gives way to the reel's words, and the hand may reach under it */
const TOUR = `.tour { pointer-events: none; transition: opacity .16s; } .tour .card { visibility: hidden; }
  html[data-card] .tour { pointer-events: auto; } html[data-card] .tour .card { visibility: visible; } html[data-live] .tour { opacity: 0; }
  .tour .hole { outline-width: 3px; }`;
const light = (c, on) => c.page.evaluate((on) => { document.documentElement.toggleAttribute('data-live', !on); document.documentElement.removeAttribute('data-card'); }, on);
// the parts written before in the same generator go on under the next one: it is not heard alone
const over = (c, scene, but) => c.page.evaluate(async ([scene, but]) => {
  const { gen } = await import('/src/ui/simple/gen.svelte.ts'), p = api.store.project;
  gen.chain = { scene, parts: p.tracks.flatMap((x, track) => (x.name !== but && p.patterns[scene].has[track] ? [{ track, name: x.name }] : [])) };
}, [scene, but]);
async function tour(c) { // Settings → Show the tour again
  await c.css(TOUR);
  await c.page.evaluate(() => { document.documentElement.toggleAttribute('data-card', true); });
  if (c.kind === 'phone') { await c.jump('[data-tour=simple-more]'); await c.idle(400); await c.jump('button', 'Settings'); } else await c.jump('[data-tour=settings]');
  await c.idle(400); await c.jump('[data-tour=tour-again]'); await c.idle(500);
}
const step = (s, b, live = 0.7) => { s.at(b, async (c) => { await light(c, true); await c.key('ArrowRight'); }); if (live !== null) s.at(b + live, (c) => light(c, false)); };

const TAKES = {
  // ---- the tour, on a phone: bars 0..18
  async 'tour-phone'() {
    const bar = 240 / 132, s = score(bar);
    const c = await open('phone', 'papermoon', { seconds: 75, name: 'Paper Moon', edit: "p.mode='session'; p.current=3; p.tracks.forEach((t)=>t.name==='Flute'&&(t.name='Lead'));" });
    await c.tap(PLAY.phone); await c.idle(300);
    await tour(c);
    s.at(0.05, (c) => c.mark('start', '.tour .next'));
    s.tap(1.5, '.tour .next');
    s.at(1.5, (c) => c.page.evaluate(() => api.engine.launchScene(1)));
    s.at(1.6, (c) => light(c, true)); s.at(2.6, (c) => light(c, false)); // clips
    s.tap(2.72, '.cell', 'Tape, scene 3'); s.tap(3.45, '.cell', 'Choir, scene 3');
    step(s, 4, 0.5); s.tap(4.6, '.scene', 'Play scene 3'); // rows
    step(s, 6, 0.6); s.tap(6.65, '.head', 'Sound of Drums'); s.tap(7.0, '.list button', 'Lo-fi+'); s.tap(7.95, '.list button', '909+');
    s.at(8.4, (c) => c.page.evaluate(() => api.engine.launchScene(1)));
    s.at(9, async (c) => { await c.jump('button', 'Back'); await c.key('ArrowRight'); await c.key('ArrowRight'); await light(c, false); await over(c, 1, 'Choir'); await c.jump('button', 'New clip: Choir, scene 2'); }); // let Groove write it
    s.tap(9.6, '.tool', 'Generate'); s.tap(10.7, '.gen .roll', 'Another'); s.tap(12.1, '.gen .keep', 'Use');
    s.at(12.95, async (c) => { await c.jump('button', 'Back'); await c.key('ArrowRight'); await light(c, true); });
    s.tap(13.4, '.tool', 'Pads'); s.at(13.45, (c) => light(c, false));
    ['Kick', 'Snare', 'Rim', 'Hat', 'Snare', 'Open'].forEach((p, i) => s.tap(13.75 + [0, 0.25, 0.4375, 0.625, 0.75, 1][i], '.pads button, .pads .pad', p));
    s.at(14.4, (c) => c.page.evaluate(() => api.engine.launchScene(5)));
    s.tap(15, '[role=tab]', 'XY'); s.drag(15.2, 1.7, '.xy .pad', undefined, [[0.9, 0.7], [0.2, 0.45], [0.12, 0.3], [0.5, 0.2], [0.97, 0.12]]);
    s.at(16.95, async (c) => { await c.key('ArrowRight'); await c.key('ArrowRight'); await light(c, true); });
    s.tap(17.3, '.tool', 'Song'); s.tap(17.95, '.song button', 'Bass in part 1'); s.tap(18.35, '.song button', 'Lead in part 1'); s.at(17.35, (c) => light(c, false));
    s.at(18.4, (c) => c.page.evaluate(() => api.engine.launchScene(3)));
    await roll(c, s, bar, 2, 19);
  },
  // ---- the tour, on a computer: bars 19..31
  async 'tour-desk'() {
    const bar = 240 / 132, s = score(bar);
    const c = await open('desk', 'papermoon', { seconds: 70, name: 'Paper Moon', device: { deviceScaleFactor: 2.5 }, edit: "p.mode='session'; p.current=5;" });
    await c.tap(PLAY.desk); await c.idle(300);
    await tour(c);
    await light(c, true);
    for (let i = 0; i < 4; i++) { await c.key('ArrowRight'); await c.idle(100); } // the clips
    s.at(0.5, (c) => light(c, false)); [2, 6, 10, 14].forEach((k, i) => s.tap(1.06 + i * 0.2, '[data-tour=grid] button', `Open step ${k + 17}`));
    s.at(1.95, async (c) => { await c.jump('nav button', 'Rack'); });
    s.drag(2.7, 1.1, '.cap', 'Brightness: Bass', [[0.5, 0.5], [0.5, 3.2], [0.5, -1.5]]);
    s.at(3.95, async (c) => { await c.key('ArrowRight'); await light(c, true); }); s.at(4.6, (c) => light(c, false)); // song
    s.at(3.9, (c) => song(c, 24));
    s.drag(4.75, 0.9, '.cell.blk.last', 'Bell, scene 2', [[0.93, 0.5], [7.8, 0.5]]);
    s.at(5.95, async (c) => { for (let i = 0; i < 5; i++) await c.key('ArrowRight'); await c.jump('.name.pick', 'Tape'); await c.page.selectOption('.lane select', 'tone', { timeout: 1500 }).catch((e) => console.log(e.message)); await light(c, true); }); s.at(6.6, (c) => light(c, false)); // automation
    [[0.04, 0.85], [0.28, 0.2], [0.5, 0.7], [0.74, 0.12], [0.97, 0.5]].forEach(([x, y], i) => s.tap(6.7 + i * 0.22, '.lane .area', undefined, x, y));
    s.at(7.95, async (c) => { for (let i = 0; i < 6; i++) await c.key('ArrowRight'); await light(c, true); }); s.at(8.6, (c) => light(c, false)); // mixer
    s.drag(8.75, 1.1, '.track', 'Volume Tape', [[0.5, 0.42], [0.5, 0.2], [0.5, 0.42]]);
    s.at(9.95, async (c) => { for (let i = 0; i < 4; i++) await c.key('ArrowRight'); await light(c, true); }); s.at(10.6, (c) => light(c, false)); // export
    s.tap(10.8, 'button', 'Export');
    await c.toBar(7.3, bar); await c.page.evaluate(() => api.engine.launchScene(3)); // heard from the first bar of the take
    await roll(c, s, bar, 8, 12);
  },
  // ---- one beat on two screens: 29 bars
  async jump() {
    const bar = 240 / 124, s = score(bar);
    const c = await open('desk', 'firstlight', { seconds: 100, name: 'First Light', device: { deviceScaleFactor: 2.5 }, edit: "p.mode='session'; p.current=3; p.patterns[1].trackLen[p.tracks.findIndex((t)=>t.name==='Shaker')]=16;" });
    await c.jump('button', 'Fold drums'); await c.tap(PLAY.desk); await c.idle(500);
    const E = 0.0; // the cut is on the beat
    s.flip(0.5, 'phone'); s.flip(1, 'desk'); s.flip(1.5, 'phone');
    s.at(0, (c) => c.mark('grid', '.slot', 'Bass, Drop')); s.mark(0.5, 'grid', '.cell', 'Bass, scene 4'); s.mark(1, 'grid', '.slot', 'Bass, Drop'); s.mark(1.5, 'grid', '.cell', 'Bass, scene 4');
    s.at(1.4, (c) => c.page.evaluate(() => api.engine.launchScene(1)));
    // steps
    s.at(2 + E, async (c) => { await c.flip('desk'); await c.jump('button', 'Steps 1–16'); });
    s.at(2.02, (c) => c.mark('steps', '[data-tour=grid]'));
    await c.page.evaluate(() => 0);
    [0, 2, 4, 6, 8, 10, 12, 14, 15].forEach((k, i) => s.at(2.4 + i * 0.125, (c) => stepTap(c, 'Shaker', k)));
    // pads
    s.at(4, async (c) => { await c.flip('phone'); await c.jump('.tool', 'Pads'); });
    s.mark(4.02, 'pads', '.pads');
    ['Kick', 'Conga', 'Clap', 'Conga', 'Conga', 'Clap', 'Open', 'Clap'].forEach((p, i) => s.tap(4.25 + [0, 0.1875, 0.25, 0.4375, 0.625, 0.75, 1.125, 1.5][i], '.pads button, .pads .pad', p));
    // the roll
    s.at(6, async (c) => { await c.jump('.tool', 'Clips'); await c.flip('desk'); await c.jump('nav button', 'Clips'); await c.jump('.name.pick', 'Bass'); });
    s.at(6.02, (c) => c.mark('roll', '[data-tour=grid]'));
    s.at(6.55, (c) => draw(c, 3)); s.at(6.8, (c) => draw(c, 2)); s.at(7.15, (c) => draw(c, 3));
    // chords, written by the app
    s.at(8, async (c) => { await c.flip('phone'); await over(c, 1, 'Pad'); await c.jump('button', 'New clip: Pad, scene 2'); });
    s.tap(8.35, '.tool', 'Generate'); s.tap(9.55, '.gen .keep', 'Use'); s.mark(8.02, 'roll', '.simple');
    s.at(9.5, (c) => c.page.evaluate(() => api.engine.launchScene(2)));
    // the rack
    s.at(10, async (c) => { await c.jump('button', 'Back'); await c.flip('desk'); await c.jump('nav button', 'Rack'); });
    s.mark(10.02, 'knob', '.cap', 'Brightness: Bass'); s.drag(10.7, 1.15, '.cap', 'Brightness: Bass', [[0.5, 0.5], [0.5, 3.4]]);
    // the knob goes on under a finger
    s.at(12, async (c) => { await c.flip('phone'); await c.jump('.head', 'Sound of Bass'); await c.jump('[role=tab]', 'Knobs'); });
    s.mark(12.02, 'knob', '.dial', 'Brightness'); s.drag(12.4, 1.3, '.dial', 'Brightness', [[0.5, 0.6], [0.5, -1.6]]);
    // the filter
    s.at(14, async (c) => { await c.jump('button', 'Back'); await c.flip('desk'); await c.jump('nav button', 'Pads'); });
    s.mark(14.02, 'xy', '[aria-label="Effects XY pad"]'); s.drag(14.3, 1.65, '[aria-label="Effects XY pad"]', undefined, [[0.95, 0.5], [0.45, 0.5], [0.12, 0.35]]);
    s.at(16, async (c) => { await c.flip('phone'); await c.jump('.tool', 'Pads'); await c.jump('[role=tab]', 'XY'); });
    s.mark(16.02, 'xy', '[aria-label="Effects XY pad"]'); s.drag(16.1, 1.85, '[aria-label="Effects XY pad"]', undefined, [[0.12, 0.35], [0.4, 0.2], [0.97, 0.1]]);
    s.at(17.4, (c) => c.page.evaluate(() => api.engine.launchScene(3)));
    // the drop: clips
    s.at(18, async (c) => { await c.jump('.tool', 'Clips'); await c.flip('desk'); await c.jump('nav button', 'Clips'); });
    s.mark(18.02, 'grid', '.slot', 'Pad, Drop'); s.tap(18.5, '.slot', 'Hook, Break'); s.tap(19.5, '.slot', 'Hook, Drop B');
    s.flip(20, 'phone'); s.mark(20.02, 'grid', '.cell', 'Pad, scene 4'); s.tap(20.5, '.scene', 'Play scene 5');
    // mix
    s.at(22, async (c) => { await c.flip('desk'); await c.jump('nav button', 'Mix'); });
    s.mark(22.02, 'fader', '.track', 'Volume Bass'); s.tap(22.72, '.m', 'Mute Kick'); s.tap(23.45, '.m', 'Mute Kick');
    s.at(24, async (c) => { await c.flip('phone'); await c.jump('.tool', 'Mix'); });
    s.mark(24.02, 'fader', '.fader', 'Volume Bass'); s.drag(24.5, 1.2, '.fader', 'Volume Brass', [[0.5, 0.45], [0.5, 0.25], [0.5, 0.33]]);
    // song
    s.at(26, async (c) => { await c.jump('.tool', 'Clips'); await c.flip('desk'); await c.jump('nav button', 'Song'); });
    s.at(25.9, (c) => song(c, 24)); s.mark(26.02, 'song', '[data-tour=arr-switch]');
    s.at(27.5, async (c) => { await c.flip('phone'); await c.jump('.tool', 'Song'); });
    s.mark(27.52, 'song', '[data-tour=simple-song]');
    await roll(c, s, bar, 8, 29);
  },
};
/** a step of a drum's row on the computer: the rows have no names of their own to press */
async function stepTap(c, row, k) { await c.tap('[data-tour=grid] button', `${row} step ${k + 1}`); }
/** from the next step on the timeline plays, from `bar` on */
const song = (c, bar) => c.page.evaluate((bar) => { api.engine.songFrom = bar; api.store.setMode('arrangement'); }, bar);
/** a note drawn into the roll, ahead of the playhead, on the row of a note that is there */
async function draw(c, ahead) {
  const p = await c.page.evaluate((ahead) => {
    const f = document.querySelector('.surface'), r = f.getBoundingClientRect(), v = f.closest('.scroller').getBoundingClientRect(), cell = parseFloat(getComputedStyle(f).getPropertyValue('--cell'));
    const notes = [...f.querySelectorAll('.note')].map((n) => n.getBoundingClientRect()).filter((n) => n.left >= v.left && n.right <= v.right && n.top > v.top + 20 && n.bottom < v.bottom);
    const head = f.querySelector('.play')?.getBoundingClientRect().left ?? v.left, row = notes[0];
    for (let x = Math.max(head, v.left) + cell * (ahead + 0.5); x < v.right - cell; x += cell) if (!notes.some((n) => n.left - 2 <= x && n.right + 2 >= x)) return [x, row.top + row.height / 2 - (ahead % 2 ? 0 : row.height * 3)];
    return null;
  }, ahead);
  if (p) await c.tap(p); else console.log('no room in the roll');
}
TAKES[name]().catch((e) => { console.log(e); process.exit(1); });
