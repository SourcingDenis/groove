// "Six presses": the site's Make page under a finger, from an empty page to a song. The presses are real clicks on the real page
// (make-page.js), and what is heard is what its own player wrote. The reel opens on the song that the presses will make.
import { C, W, H, seg, lerp, out, inOut, clamp, say, endCard, font, fit } from './kit.js';

const STYLE = 'techno', BPM = 130, bar = 240 / BPM, END = 19;
const S = 2.2, PAGE = { w: 410, h: 480 }, X = 60, X0 = X - 12 * S + 24, Y0 = 535;
const LEAD = 0.18; // the player writes ahead: a press this early is heard on the beat
const PRE = 3; // seconds of the page before the first frame
const TAIL = 3;
const cover = new URLSearchParams(location.search).has('cover');

// the links in the order they are pressed, and the number each is drawn from
// Chosen from some 300 takes in this style: the critic's score, and how the parts sit together. The first bass is a plain one, for the dice.
const MOVES = [['beat', 7930], ['bass', 2], ['roll:bass', 593936], ['chords', 966129], ['lead', 583811], ['develop', 979761], ['pick:2'], ['song', 1]];
const GO = ['.go'], DICE = ['.grid li:nth-child(2) button.roll'];
// `at`: the bar it is heard on; `early`: seconds before it; `lane`: what lights up
const PRESSES = [
  { at: 2, el: GO, early: 0.09, lane: 1 }, { at: 4, el: GO, lane: 2 }, { at: 6, el: DICE, lane: 2 }, { at: 8, el: GO, lane: 3 }, { at: 10, el: GO, lane: 4 },
  { at: 12, el: GO, lane: 4 }, { at: 13, el: ['.picks button:nth-child(3)'], lane: 4 }, { at: 14, el: GO }, { at: 15, el: ['.song button', 'Drop'] },
];
const SECTIONS = [
  { at: 0, title: ['6 presses.', '1 whole song.'], marks: { 6: C.amber } },
  { at: 2, n: 1, title: ['Start with', 'a beat'] },
  { at: 4, n: 2, title: ['Bass that', 'fits the kick'] },
  { at: 6, tip: 2, title: ["Don't like it?", 'Roll the dice'], marks: { dice: C.amber } },
  { at: 8, n: 3, title: ['Add the', 'chords'] },
  { at: 10, n: 4, title: ['Then the', 'melody'] },
  { at: 12, n: 5, title: ['Pick a', 'variation'] },
  { at: 14, n: 6, title: ['Make it', 'a song'] },
  { at: 15, title: ['And there is', 'your drop'], marks: { drop: C.amber } },
  { at: 17, title: ['Now open it and', 'change any note'], marks: { any: C.amber, note: C.amber } },
];

export default async function () {
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:0;top:0;width:${PAGE.w}px;height:${PAGE.h}px;transform-origin:0 0;overflow:hidden`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'border:0;width:100%;height:100%;display:block';
  frame.src = './make-page.html';
  box.append(frame);
  document.getElementById('front').before(box);
  await new Promise((r) => { frame.onload = r; });
  while (!frame.contentWindow.up) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const page = frame.contentWindow.api;
  page.seconds = PRE + END * bar + 1;
  await page.open(await page.chain(STYLE, MOVES));

  const seeds = MOVES.filter(([, n]) => n !== undefined).map(([, n]) => n);
  const ms = (b, early = 0) => (PRE + b * bar - early) * 1000;
  let nth = 0;
  const events = [
    { t: ms(-1, 0.09), do: () => page.click('.keys .side:last-child') },
    { t: ms(0, LEAD), do: () => page.click('.song button', 'Drop') },
    { t: ms(2, 0.42), do: () => { page.click('.meta button', 'Start over'); page.seed(seeds[nth++]); } },
    ...PRESSES.map((p) => ({ t: ms(p.at, p.early ?? LEAD), do: () => {
      if (p.el === DICE) page.seed(seeds[nth++]); // a dice draws its number now, the big button has had its own ready
      page.click(...p.el);
      if (p.at !== 4 && nth < seeds.length && (p.el === GO || p.el === DICE)) page.seed(seeds[nth++]);
    } })),
  ];
  let done = 0;
  const run = (to) => { while (done < events.length && events[done].t <= to) { page.to(events[done].t); events[done++].do(); } page.to(to); };
  run(PRE * 1000 - 1);

  const dot = document.getElementById('finger');
  const spot = (el) => { const r = page.box(...el); return { x: X0 + r.x * S, y: Y0 + r.y * S }; };
  let from = null, target = null, goal = -1;
  const pressed = []; // where each press was: the page moves on under it

  const heading = (f, b) => {
    const i = cover ? 0 : SECTIONS.findLastIndex((s) => b >= s.at - 0.02), s = SECTIONS[i], d = b - s.at;
    const t = cover || !i ? 1 : seg(d, -0.02, 0.16), text = cover ? ['Make a song', 'in 6 presses'] : s.title, left = s.n && !cover ? 250 : X;
    const size = Math.min(112, ...text.map((l) => fit(f, l, 1000 - left)));
    if (s.n && !cover) { font(f, 300); f.save(); f.beginPath(); f.rect(0, 200, W, 262); f.clip(); f.fillStyle = C.amber; f.fillText(String(s.n), 50, 446 + (1 - out(t)) * 260); f.restore(); }
    say(f, text, left, 430 - size * 1.04, size, { t, marks: cover ? { 6: C.amber, presses: C.amber } : { ...s.marks, '6': C.amber } });
    if (cover || !i) return;
    const w = (900 - 5 * 12) / 6, n = s.n ?? s.tip ?? 7, till = SECTIONS.find((x) => x.at > s.at && x.n)?.at ?? 15, since = SECTIONS.find((x) => x.n === n)?.at ?? 0;
    for (let k = 1; k <= 6; k++) { const x = X + (k - 1) * (w + 12); f.fillStyle = C.line; f.fillRect(x, 490, w, 10); f.fillStyle = C.amber; f.fillRect(x, 490, w * (k < n ? 1 : k > n ? 0 : clamp((b - since) / (till - since))), 10); }
  };

  return {
    frames: Math.round((END * bar + TAIL) * 30), bar,
    async pcm() { const x = await page.pcm(), a = Math.round(PRE * 44100) * 2; return new Int16Array(x.slice(a, a + Math.round(END * bar * 44100) * 2)); },
    audio: () => ({ bar, parts: [{ src: 'how-make/page', from: 0, at: 0, bars: END }], hit: 15, end: { at: END, start: 15 * bar, src: ['how-make/page'] }, seconds: END * bar + TAIL }),
    draw(t, g, f) {
      const b = t / bar;
      if (b >= END && !cover) { box.style.visibility = dot.style.visibility = 'hidden'; endCard(f, t - END * bar, ['Make yours.'], { size: 140, pill: 'groovebox.online/make', sub: 'free, in your browser' }); return; }
      run((PRE + t) * 1000); page.paint();
      // the song needs more room than the window has: the styles go up out of it
      const song = b < 2 - 0.42 / bar || b >= 14;
      frame.contentWindow.scrollTo(0, b >= 14 ? 62 * inOut(seg(b, 14, 14.3)) : song ? 62 : 0);
      g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
      const cuts = PRESSES.map((p) => b - p.at).filter((d) => d >= 0), z = 1 + 0.018 * (1 - out(clamp((cuts.length ? Math.min(...cuts) : 1) / 0.35)));
      const ox = X0 + (PAGE.w * S) / 2, oy = Y0 + (PAGE.h * S) / 2, at = (x, y) => [ox + (x - ox) * z, oy + (y - oy) * z];
      const [bx, by] = at(X0, Y0);
      box.style.transform = `translate(${bx}px,${by}px) scale(${S * z})`;
      // the lane that has just been written
      const last = PRESSES.findLast((p) => b >= p.at);
      if (last?.lane && b - last.at < 0.5) {
        const r = page.box(`.grid li:nth-child(${last.lane}) .lane`), k = 1 - seg(b - last.at, 0.1, 0.5), [x, y] = at(X0 + (r.x - r.w / 2) * S, Y0 + (r.y - r.h / 2) * S);
        f.globalAlpha = k; f.strokeStyle = C.amber; f.lineWidth = 7; f.beginPath(); f.roundRect(x - 8, y - 8, r.w * S * z + 16, r.h * S * z + 16, 22); f.stroke(); f.globalAlpha = 1;
      }
      // the finger comes for a press and leaves after it, so that it does not lie on the words
      const time = (p) => p.at - (p.early ?? LEAD) / bar, i = PRESSES.findIndex((p) => b < time(p) + 0.3), p = PRESSES[i];
      dot.style.visibility = 'hidden';
      if (p && !cover) {
        const till = time(p) - b;
        if (goal !== i) { from = target ? { x: target.x + 60, y: target.y + 150 } : { x: 760, y: 1600 }; goal = i; }
        if (till > 0 && page.has(...p.el)) pressed[i] = target = spot(p.el);
        const seen = Math.min(seg(-till, -0.62, -0.5), 1 - seg(-till, 0.16, 0.3)), w = inOut(seg(-till, -0.62, -0.12)), down = till < 0.05 && till > -0.1;
        if (seen > 0 && target) {
          const [x, y] = at(lerp(from.x, target.x, w), lerp(from.y, target.y, w));
          dot.style.visibility = 'visible'; dot.style.opacity = seen; dot.style.transform = `translate(${x}px,${y}px) scale(${down ? 1 : 1.35})`;
        }
      }
      if (!cover) PRESSES.forEach((q, k) => { const d = (b - time(q)) / 0.3; if (d >= 0 && d < 1 && pressed[k]) { const [x, y] = at(pressed[k].x, pressed[k].y); f.globalAlpha = 1 - d; f.strokeStyle = '#fff'; f.lineWidth = 6; f.beginPath(); f.arc(x, y, 50 + 90 * out(d), 0, 7); f.stroke(); f.globalAlpha = 1; } });
      if (b >= 17 && !cover) { // the way into the app
        const r = page.box('.keys .cta'), k = 0.5 + 0.5 * Math.cos((b * 4 % 1) * Math.PI), [x, y] = at(X0 + (r.x - r.w / 2) * S, Y0 + (r.y - r.h / 2) * S), e = 10 + 8 * (1 - k);
        f.globalAlpha = 0.35 + 0.65 * k; f.strokeStyle = C.amber; f.lineWidth = 8; f.beginPath(); f.roundRect(x - e, y - e, r.w * S * z + 2 * e, r.h * S * z + 2 * e, 30 + e); f.stroke(); f.globalAlpha = 1;
      }
      heading(f, b);
    },
  };
}
