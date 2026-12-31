// "Generate & develop": three lessons for record.cjs. `seed` steadies the generator's dice; h.dice(n) sets them again
// right before a roll. `from` is the lesson whose project this one starts with, 0 = `start`.
const nav = (h, name) => h.tap(h.page.getByText(name, { exact: true }).last());
const press = (h, name, after) => h.tap(h.button(name), after);
/** opens the notes of a clip that is there already */
const notes = async (h, col) => {
  await h.tap(h.page.locator(`[aria-label="${col}, scene 1"]`), 0.6);
  await press(h, 'Notes', 0.6);
};
const barsButton = (h) => h.page.getByRole('button', { name: /Length/ }).last();

module.exports = [
  { title: 'A LOOP FROM EMPTY', from: 0, seed: 11, pace: 1.25, hears: 'Lead', start: { bpm: 124, key: { root: 0, scale: 'minor' } }, async run(h) {
    h.mark('empty project, 124, C minor'); await h.wait(1);
    h.mark('open the drums, press Generate'); await h.tap(h.button('New clip: Drums, scene 1'), 0.8); await h.dice(21); await press(h, 'Generate', 2.5);
    h.mark('dashed notes: a take, already playing'); await h.wait(1.5); await h.shot('take');
    h.mark('four on the floor, two bars'); await h.dice(22); await press(h, 'Four on the floor', 1.5); await h.tap(barsButton(h), 0.6); await press(h, '2 bars', 2);
    h.mark('another take'); await h.dice(23); await press(h, 'Another', 3); await press(h, 'Use', 1.2);
    h.mark('next: bass, made for these drums'); await h.dice(24); await press(h, 'Next: Bass ›', 3.5); await h.shot('bass');
    await h.dice(25); await press(h, 'Another', 3); await press(h, 'Use', 1);
    h.mark('next: chords'); await h.dice(26); await press(h, 'Next: Chords ›', 4); await h.shot('chords'); await press(h, 'Use', 1);
    h.mark('next: melody'); await h.dice(27); await press(h, 'Next: Lead ›', 3); await h.dice(28); await press(h, 'Another', 3.5); await h.shot('lead'); await press(h, 'Use', 1);
    h.mark('the whole loop'); await h.wait(4);
  } },

  { title: 'STEER THE GENERATOR', from: 1, seed: 12, pace: 1.2, hears: 'Bell',
    // where part 1 left the app: a take is heard over the parts accepted before it. The project keeps the notes and
    // not that chain, so it is linked again here, one part after another.
    async prep(h) {
      await notes(h, 'Drums'); await press(h, 'Develop', 0.8);
      for (const tab of ['Bass', 'Chord', 'Lead']) { await press(h, 'Next: Bells ›', 0.8); await h.tap(h.page.getByText(tab, { exact: true }).first(), 0.8); }
      await press(h, 'Next: Bells ›', 0.8);
      for (let i = 0; i < 3 && !(await h.page.getByText('Clips', { exact: true }).count()); i++) await press(h, 'Back', 0.8);
      await press(h, 'Stop', 0.5).catch(() => {});
    },
    async run(h) {
    h.mark('a new part: bells'); await h.tap(h.button('New clip: Bell, scene 1'), 0.8).catch(async () => { await h.tap(h.button('Add an instrument')); throw new Error('the Bell column is off the screen'); });
    await h.dice(31); if (!(await h.button('Another').count())) await press(h, 'Generate', 3); else await h.wait(2); await h.shot('take');
    h.mark('open the settings'); await h.tap(h.page.locator('.gen .sum'), 1); await h.shot('tune');
    h.mark('mood'); await h.dice(32); await press(h, 'Hypnotic', 2.8);
    h.mark('density'); await h.dice(33); await press(h, 'Sparse', 2.8); await h.tap(h.page.locator('.gen .sum'), 0.8);
    h.mark('another, and another'); await h.dice(34); await press(h, 'Another', 2.5); await h.dice(35); await press(h, 'Another', 2.5);
    h.mark('liked the last one? go back'); await press(h, 'Previous take', 3);
    h.mark('similar: a small change'); await h.dice(36); await press(h, 'Similar', 3.5); await h.shot('similar');
    h.mark('drag the ruler: only this piece changes');
    const view = await h.page.locator('.clip .scroll').boundingBox(), r = await h.page.locator('.clip .ruler').boundingBox();
    const y = r.y + r.height / 2, x = (f) => view.x + 44 + f * (view.width - 44);
    await h.drag({ x: x(0.53), y }, { x: x(0.97), y }, 0.9); await h.dice(37); await press(h, 'The piece', 2.5); await h.shot('piece'); await h.dice(38); await press(h, 'The piece', 2.5);
    h.mark('use it'); await press(h, 'Use', 1); await h.wait(3); await h.shot('used');
    h.mark('next: develop'); await h.wait(1);
  } },

  { title: 'DEVELOP', from: 1, seed: 13, pace: 1.1, async run(h) {
    h.mark('open the melody'); await notes(h, 'Lead'); await h.play(); await h.wait(1.5);
    h.mark('Develop'); await press(h, 'Develop', 1.2); await h.shot('develop');
    h.mark('octave up, and back'); await press(h, '+ octave', 2.5); await press(h, '− octave', 1.5);
    h.mark('backwards'); await press(h, 'Backwards', 3); await h.tap(h.button('Undo'), 1.2);
    h.mark('four variations'); await h.dice(41); await press(h, '×4', 1.5);
    await press(h, 'Dismiss', 0.5); await h.page.locator('.made').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })); await h.wait(3); await h.shot('made');
    h.mark('the bass: contrast'); await press(h, 'Back', 0.6); if (await h.button('Back').count()) await press(h, 'Back', 0.8);
    await notes(h, 'Bass'); await press(h, 'Develop', 0.8); await press(h, 'Contrast', 0.8); await h.dice(42); await press(h, '×4', 2);
    h.mark('new clips in the rows below'); await press(h, 'Back', 0.6); if (await h.button('Back').count()) await press(h, 'Back', 0.8);
    await h.wait(1); await h.shot('grid');
    h.mark('song from the rows'); await nav(h, 'Song'); await press(h, 'Make a song from the rows', 1);
    for (const c of ['Drums', 'Chord']) for (const n of [2, 3]) await press(h, `${c} in part ${n}`, 0.6);
    await h.shot('song');
    h.mark('listen'); if (await h.button('Stop').count()) await press(h, 'Stop', 0.4); await h.play(); await h.wait(11); await h.shot('end');
  } },
];
