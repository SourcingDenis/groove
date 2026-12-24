// node promo/reels/takes.cjs: every lead take the generator made for Paper Moon with the critic's score, into takes.json (the reel shows real ones).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  await page.goto('http://localhost:5199/promo/render.html');
  const r = await page.evaluate(async () => {
    const { compose, TALK } = await import('/promo/beats/patterns.js');
    const { PAPERMOON } = await import('/promo/beats/index.js');
    const c = compose({ ...PAPERMOON, pool: true });
    return { tried: +c.report[0].split(' ')[0], best: { style: c.lead.style, critic: c.lead.critic }, takes: c.pool.map((t) => ({ style: t.style, critic: +t.critic.toFixed(3), interest: +t.interest.toFixed(3), hits: t.hits.filter((h) => h.step < 64).map((h) => [h.step, Math.max(...h.notes), h.len]) })) };
  });
  require('fs').writeFileSync(require('path').join(__dirname, 'takes.json'), JSON.stringify(r));
  console.log(r.tried, r.takes.length, r.best, r.takes[0].critic, r.takes.at(-1).critic);
  await b.close();
})();
