// The six lessons: a title and what the hands do. Steps are 16ths of one bar, counted from 0. The key is C minor.
// A clip made while the loop runs is not heard until the next Play, so a new instrument gets its first notes before Play.
// `hears` is the instrument the part adds: the recorder puts it on solo afterwards and fails when it is silent.
const tab = (h, name) => h.tap(h.page.getByRole('tab', { name }));
const nav = (h, name) => h.tap(h.page.getByText(name, { exact: true }).last());
const clip = async (h, col) => {
  const empty = h.button(`New clip: ${col}, scene 1`);
  if (await empty.count()) return h.tap(empty);
  // a clip with notes plays on a tap; its notes are a button in the strip under the grid
  await h.tap(h.page.locator(`[aria-label^="${col}"][aria-label*="scene 1"]`), 0.5);
  await h.tap(h.button('Notes'));
};
const roll = (h, col) => h.tap(h.page.getByRole('button', { name: col, exact: true }));

module.exports = [
  { title: 'KICK &amp; CLAP', pace: 1.9, async run(h) {
    h.mark('empty project'); await h.wait(1.5);
    h.mark('tempo 124'); await h.tap(h.button('Tempo and key'), 0.9); await h.tap(h.button('Faster'), 1.2); await h.tap(h.button('Back'));
    h.mark('open the drum clip'); await clip(h, 'Drums');
    h.mark('kick on every beat'); await h.steps('Kick', [0], 0.6); await h.play(); await h.steps('Kick', [4, 8, 12], 0.9);
    h.mark('listen: four on the floor'); await h.wait(4); await h.shot('kick');
    h.mark('clap on 2 and 4'); await h.steps('Clap', [4, 12], 1.2);
    h.mark('listen'); await h.wait(6); await h.shot('clap');
    h.mark('next: hats'); await h.wait(2);
  } },
  { title: 'HATS &amp; SWING', pace: 1.75, async run(h) {
    h.mark('open the drums'); await clip(h, 'Drums'); await h.play(); await h.wait(1.5);
    h.mark('open hat between the kicks'); await h.steps('Open hat', [2, 6, 10, 14], 0.7); await h.wait(2.5);
    h.mark('closed hats on the last 16th'); await h.steps('Closed hat', [3, 7, 11, 15], 0.6); await h.wait(2); await h.shot('hats');
    h.mark('hold a hat: softer'); await h.hold('Closed hat', 3); await h.shot('hold'); await h.slide(h.page.locator('dialog input[type=range]'), 0.25); await h.wait(0.5); await h.tap(h.button('Done'));
    await h.hold('Closed hat', 11); await h.slide(h.page.locator('dialog input[type=range]'), 0.25); await h.tap(h.button('Done'));
    h.mark('swing'); await h.tap(h.button('Back'), 0.6); await h.tap(h.button('Tempo and key'), 0.8); await h.slide(h.page.locator('.page input[type=range]'), 0.38); await h.shot('swing');
    h.mark('listen: it rolls now'); await h.wait(5);
    h.mark('next: bass'); await h.tap(h.button('Back')); await h.wait(1.5);
  } },
  { title: 'THE BASSLINE', pace: 1.3, hears: 'Bass', async run(h) {
    h.mark('key: C minor'); await h.tap(h.button('Tempo and key'), 0.7);
    await h.tap(h.button('C'), 0.6); await h.tap(h.button('Minor'), 0.9); await h.tap(h.button('Back'));
    h.mark('open the bass clip'); await clip(h, 'Bass'); await h.wait(0.5); await h.shot('bassroll');
    h.mark('bass answers the kick: off the beat'); await h.note('C2', 2, 2); await h.play(); await h.wait(0.8); await h.note('C2', 6, 2); await h.wait(1.5);
    h.mark('move up, then down'); await h.note('D♯2', 10, 2); await h.wait(0.8); await h.note('F2', 14, 1); await h.wait(0.5); await h.note('D♯2', 15, 1); await h.floor('C2'); await h.shot('bass');
    h.mark('listen'); await h.wait(7);
    h.mark('solo: hear it alone'); await h.tap(h.button('Back')); await nav(h, 'Mix'); await h.tap(h.button('Solo Bass'), 3.5); await h.tap(h.button('Solo Bass'), 2.5);
    h.mark('next: chords'); await h.wait(1.5);
  } },
  { title: 'THE CHORDS', pace: 1.55, hears: 'Chord', async run(h) {
    h.mark('open the chord clip'); await clip(h, 'Chord'); await h.wait(0.5); await h.shot('chordroll');
    h.mark('C minor: three notes at once'); for (const n of ['C4', 'D♯4', 'G4']) { await h.steps(n, [2], 0.7); } await h.play(); await h.wait(3);
    h.mark('second chord: move one note'); for (const n of ['C4', 'D♯4', 'G♯4']) { await h.steps(n, [10], 0.7); } await h.shot('chords');
    h.mark('listen'); await h.floor('C4'); await h.wait(6);
    h.mark('one more stab'); for (const n of ['D4', 'F4', 'A♯4']) { await h.steps(n, [7], 0.6); }
    h.mark('listen'); await h.floor('C4'); await h.wait(7); await h.shot('chords2');
    h.mark('next: melody'); await h.wait(2);
  } },
  { title: 'MELODY &amp; SOUND', pace: 1.6, hears: 'Lead', async run(h) {
    h.mark('open the lead clip'); await clip(h, 'Lead'); await h.wait(0.4); await h.shot('leadroll');
    h.mark('a few notes, leave space'); await h.note('G4', 0, 2); await h.play(); await h.note('D♯4', 3, 2); await h.note('F4', 6, 1); await h.note('G4', 8, 2); await h.note('A♯4', 11, 2); await h.note('G4', 14, 2); await h.shot('melody');
    h.mark('listen'); await h.wait(4);
    h.mark('pick another sound'); await h.tap(h.button('Sound of Lead'), 0.8); await h.shot('presets'); await h.tap(h.page.locator('.sound .list button', { hasText: 'Pluck' }), 2.5);
    h.mark('knobs: delay and reverb'); await tab(h, 'Knobs'); await h.shot('knobs');
    await h.pull(h.page.getByRole('slider', { name: 'Delay' }), 45); await h.wait(1.5); await h.pull(h.page.getByRole('slider', { name: 'Reverb' }), 45); await h.wait(1.5);
    h.mark('brightness: close it, then open it'); await h.pull(h.page.getByRole('slider', { name: 'Brightness' }), -45); await h.shot('knobs2'); await h.wait(1.2); await h.pull(h.page.getByRole('slider', { name: 'Brightness' }), 70);
    h.mark('listen'); await h.wait(5);
    h.mark('next: mix and song'); await h.wait(1.5);
  } },
  { title: 'MIX &amp; SONG', pace: 1.3, async run(h) {
    h.mark('mix: bass up, chords up'); await nav(h, 'Mix'); await h.play(); await h.wait(1);
    await h.pull(h.page.getByRole('slider', { name: 'Volume Bass' }), 14); await h.wait(0.8); await h.pull(h.page.getByRole('slider', { name: 'Volume Chord' }), 18); await h.wait(1); await h.shot('mix');
    h.mark('sidechain: the chords duck under the kick'); await h.tap(h.button('Back'), 0.4);
    await h.tap(h.page.locator('[aria-label="Sound of Chord"]')); await tab(h, 'Knobs'); await h.pull(h.page.getByRole('slider', { name: 'Sidechain' }), 70); await h.wait(2.5); await h.shot('duck');
    h.mark('song: build it from the clips'); await nav(h, 'Song'); await h.tap(h.button('Make a song from the rows'), 0.8);
    const add = h.button('Add scene 1: Intro');
    const longer = async (n) => { for (let i = 0; i < n; i++) await h.tap(h.button('Longer'), 0.4); };
    const rail = (n) => h.page.locator(`.rail[aria-label^="Part ${n}:"]`);
    h.mark('three parts'); await h.tap(add, 0.6); await longer(1); await h.tap(add, 0.6); await longer(3); await h.tap(rail(3), 0.5);
    await h.tap(rail(1), 0.5); await longer(1); await h.tap(rail(1), 0.5); await h.shot('song3');
    h.mark('intro: drums only'); for (const c of ['Bass', 'Lead', 'Chord']) await h.tap(h.button(`${c} in part 1`), 0.4);
    h.mark('break: no drums'); await h.tap(h.button('Drums in part 2'), 0.5); await h.tap(h.button('Bass in part 2'), 0.5); await h.shot('song');
    h.mark('play the whole thing'); if (await h.button('Stop').count()) await h.tap(h.button('Stop'), 0.4); await h.play();
    await h.wait(13); await h.shot('end');
  } },
];
