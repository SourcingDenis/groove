// The shape of a "how to" reel: a hook, numbered steps, before and after, the follow card. The drum machine on the screen is
// drawn from the steps that are playing (strength, swing, lateness), so the picture and the sound cannot differ.
import { C, W, H, seg, lerp, out, clamp, say, load, loadBeat, endCard, font, fit } from './kit.js';

const X = 60, WIDE = 900; // the right edge stays clear of the app's buttons
const REST = '#8a8a8a';
/** the render's limiter looks ahead: a stem comes this much later than its grid (measured, seconds) */
const LATE = 0.02;
const cover = new URLSearchParams(location.search).has('cover');
export const END_CARD = { lines: ['Follow for more', 'tips and tricks'], o: { size: 104, pill: 'Follow', sub: 'made in groovebox.online' } };

/**
 * `sections`: { bars, scene, beat?, from?, kind: 'hook' | 'step' | 'before' | 'after', title, marks?, note?, fresh?, only? }.
 * `voice` names a clip of beats/voice.js that is said over the scene; what it shows besides is drawn, not heard.
 * `fresh(hit, track)` says what is new: it is amber, the rest is grey. `lanes`: { track, label, color, grow?, pitch? }.
 */
export async function lesson({ beat: main, sections, lanes, cover: coverTitle, view = 16, top = 610, bottom = 1450, picture, extra, hit, rise, gains = () => 1 }) {
  const loaded = new Map();
  for (const s of sections) { const id = `${s.beat ?? main}/${s.scene}`; if (!loaded.has(id)) loaded.set(id, await loadBeat(s.beat ?? main, s.scene)); }
  const said = new Map();
  for (const s of sections) if (s.voice && !said.has(s.voice)) { const q = await fetch(`/promo/out/stems/${main}/Voice-${s.voice}.json`); said.set(s.voice, q.headers.get('content-type')?.includes('json') ? await q.json() : { hits: [] }); }
  const { bar } = [...loaded.values()][0];
  let at = 0, step = 0;
  const list = sections.map((s) => {
    const x = { from: at % 8, ...s, at, n: s.kind === 'step' ? ++step : 0, data: loaded.get(`${s.beat ?? main}/${s.scene}`) };
    x.tracks = s.only ? Object.fromEntries(s.only.map((n) => [n, x.data.tracks[n]])) : { ...x.data.tracks };
    if (s.voice) { const { hits, also = {} } = said.get(s.voice); x.tracks.Voice = { name: 'Voice', hits }; for (const n of Object.keys(also)) x.tracks[n] = { name: n, hits: also[n], drawn: true }; }
    at += s.bars;
    return x;
  });
  const end = at, steps = step;
  // the same clip in two scenes is one sound: it is rendered once and runs on through the change
  const first = new Map();
  const source = (s, name) => {
    if (name === 'Voice') return `${main}/Voice-${s.voice}`;
    const p = s.data.project, i = p.tracks.findIndex((t) => t.name === name), pt = p.patterns.find((x) => x.name === s.scene);
    const id = `${s.data.name}|${name}|${JSON.stringify([s.data.tracks[name].hits, (pt.auto ?? []).filter((a) => a.track === i).map((a) => [a.param, a.points])])}`;
    if (!first.has(id)) first.set(id, `${s.data.name}/${s.scene}-${name}`);
    return first.get(id);
  };
  const parts = [];
  for (const s of list) for (const name of Object.keys(s.tracks)) {
    if (s.tracks[name].drawn) continue;
    const src = source(s, name), gain = gains(name, s), bars = s.sound ?? s.bars;
    const last = parts.findLast((p) => p.src === src);
    if (last && last.at + last.bars === s.at && (last.from + last.bars) % 8 === s.from % 8 && last.gain === gain) last.bars += bars;
    else parts.push({ src, from: s.from, at: s.at, bars, gain });
  }
  // the loudness on the screen is read from the stem that is heard
  const stems = new Map();
  await Promise.all([...new Set(parts.map((p) => p.src))].map(async (src) => stems.set(src, await load(`/promo/out/stems/${src}.s16`, bar))));
  for (const s of list) s.tracks = Object.fromEntries(Object.entries(s.tracks).map(([n, t]) => [n, t.drawn ? t : { ...t, at: (b) => stems.get(source(s, n)).at(b + LATE / bar), wave: (b, len) => stems.get(source(s, n)).wave(b + LATE / bar, len) }]));
  const final = list.at(-1);

  const total = lanes.reduce((a, l) => a + (l.grow ?? 1), 0), unit = (bottom - top) / total;
  let y0 = top;
  const rows = lanes.map((l) => { const h = unit * (l.grow ?? 1), r = { ...l, y: y0 + 44, h: h - 62 }; y0 += h; return r; });
  const cell = WIDE / view;

  function machine(f, s, b) {
    const now = b * 16, page = Math.floor(now / view) * view, swing = (s.data.project.swing * 2) / 3, all = s.kind === 'after';
    for (const r of rows) {
      const tr = s.tracks[r.track] ?? s.tracks[r.or], news = tr && s.fresh && tr.hits.some((h) => s.fresh(h, tr.name));
      font(f, 34); f.fillStyle = !tr ? '#565656' : all ? r.color : news ? C.amber : C.soft; f.fillText(r.label + (r.name && tr ? `: ${tr.hits.find((h) => now < h.s + 16)?.text ?? ''}` : ''), X, r.y - 12);
      for (let i = 0; i < view; i++) { f.fillStyle = i % 4 ? '#1c1c1c' : '#262626'; f.beginPath(); f.roundRect(X + i * cell + 3, r.y, cell - 6, r.h, 8); f.fill(); }
      if (view < 16) { f.fillStyle = C.dim; for (let i = 0; i < view; i++) f.fillRect(X + i * cell - 1, r.y - 4, 2, r.h + 8); }
      if (!tr) continue;
      for (const h of tr.hits) {
        const at = h.s - page;
        if (at < 0 && at + h.l > 0.5 && h.free) { /* a word that began in the bar before */ } else if (at < 0 || at >= view) continue;
        const d = (!h.free && h.s % 2 ? swing : 0) + h.d, on = now >= h.s + d && now < h.s + d + Math.max(h.free ? 0.4 : 1, h.l * 0.9), isNew = s.fresh?.(h, tr.name);
        let x = X + (at + d) * cell + 3, w = r.pitch || h.free ? h.l * cell - 6 : cell * (view < 16 ? 0.66 : 1) - 6;
        if (h.free) { const z = Math.min(x + w, X + WIDE); x = Math.max(x, X); w = z - x; }
        f.fillStyle = on ? '#fff' : r.hues && h.hue !== undefined ? r.hues[h.hue] : all ? r.color : isNew ? C.amber : s.kind === 'before' || (s.kind === 'hook') ? r.color : REST;
        f.globalAlpha = on || isNew || all ? 1 : 0.8;
        if (r.words) { // what is said, written on the block; higher is higher
          const high = r.pitch ? r.words : r.h, [lo, hi] = r.pitch ?? [0, 1], y = r.pitch ? r.y + (r.h - high) * (1 - (h.n[0] - lo) / (hi - lo)) : r.y;
          f.beginPath(); f.roundRect(x, y, w, high, 8); f.fill(); f.globalAlpha = 1;
          const text = h.text.toUpperCase(), z = Math.min(52, high * 0.6, fit(f, text || 'X', w - 14));
          if (text && z > 22) { font(f, z); f.fillStyle = '#141414'; f.fillText(text, x + (w - f.measureText(text).width) / 2, y + high / 2 + z * 0.36); }
        } else if (r.pitch && h.n.length > 1) {
          const [lo, hi] = r.pitch, ph = r.h / (hi - lo + 1); for (const n of h.n) { f.beginPath(); f.roundRect(x, r.y + (hi - n) * ph - 4, w, ph + 8, 8); f.fill(); }
        } else if (r.pitch) {
          const [lo, hi] = r.pitch, ph = r.h / (hi - lo + 1), n = Math.min(...h.n), k = 0.45 + 0.55 * h.v;
          f.beginPath(); f.roundRect(x, r.y + (hi - n) * ph + (ph * (1 - k)) / 2, w, ph * k, 8); f.fill();
        } else for (let q = 0; q < h.r; q++) { const k = Math.max(0.14, h.v), wq = w / h.r; f.beginPath(); f.roundRect(x + q * wq, r.y + r.h * (1 - k), wq - (h.r > 1 ? 4 : 0), r.h * k, 8); f.fill(); }
        f.globalAlpha = 1;
      }
      r.over?.(f, r, s, b, cell);
    }
    const px = X + (now - page) * cell; f.fillStyle = '#fff'; f.fillRect(px - 2, top + 30, 4, bottom - top - 40);
  }

  function heading(f, s, d) {
    const t = cover || (s.at === 0) ? 1 : seg(d, 0, 0.18);
    const text = cover ? coverTitle : s.title, left = s.n && !cover ? 250 : X, room = 1000 - left;
    const size = Math.min(112, ...text.map((l) => fit(f, l, room)));
    if (s.n && !cover) { const p = out(t); font(f, 300); f.save(); f.beginPath(); f.rect(0, 200, W, 262); f.clip(); f.fillStyle = C.amber; f.fillText(String(s.n), 50, 446 + (1 - p) * 260); f.restore(); }
    const mark = { ...(cover ? sections[0].marks : s.marks) }, base = (s.kind === 'hook' || cover ? 480 : 440) - (text.length - 1) * size * 1.04;
    say(f, text, left, Math.max(size + 175, base), size, { t, marks: mark, color: s.kind === 'before' && !cover ? C.red : s.kind === 'after' && !cover ? C.green : C.ink });
    if (cover) return;
    if (s.note) { f.globalAlpha = s.at ? clamp((d - 0.12) / 0.15) : 1; const z = Math.min(46, fit(f, s.note, WIDE, 500)); font(f, z, 500); f.fillStyle = C.ink; f.fillText(s.note, X, 1512); f.globalAlpha = 1; }
    if (s.kind === 'hook') return;
    // where we are: one mark per step
    const w = (WIDE - (steps - 1) * 12) / steps, done = s.n || steps + 1;
    for (let i = 1; i <= steps; i++) { const x = X + (i - 1) * (w + 12); f.fillStyle = C.line; f.fillRect(x, 500, w, 10); f.fillStyle = C.amber; f.fillRect(x, 500, w * (i < done ? 1 : i > done ? 0 : d / s.bars), 10); }
  }
  return {
    frames: Math.round((end * bar + 3) * 30), bar, list,
    audio: () => ({ bar, parts: parts.map((p) => ({ ...p, from: p.from + LATE / bar })), rise, hit, end: { at: end, start: final.from * bar + LATE, src: Object.keys(final.tracks).filter((n) => /Kick|Bass|Ducked|Stab|Clap/.test(n)).map((n) => source(final, n)) }, seconds: end * bar + 3 }),
    draw(t, g, f) {
      const b0 = t / bar;
      if (b0 >= end && !cover) return endCard(f, t - end * bar, END_CARD.lines, END_CARD.o);
      const s = cover ? final : list.findLast((x) => b0 >= x.at - 1e-6), d = clamp(b0 - s.at, 0, s.bars), b = (s.from + d) % 8;
      f.fillStyle = C.bg; f.fillRect(0, 0, W, H);
      const z = s.at ? lerp(1.035, 1, out(seg(d, 0, 0.2))) : 1;
      f.save(); f.translate(W / 2, 1030); f.scale(z, z); f.translate(-W / 2, -1030);
      if (picture) picture(f, s, b, d, b0, { list, end, X, WIDE, top, bottom });
      else machine(f, s, b);
      extra?.(f, s, b, d, { X, WIDE, rows, cell });
      f.restore(); f.globalAlpha = 1;
      heading(f, s, d);
    },
  };
}

/** The loudness of a stem from bar `from` on, as a waveform of blocks; what has been played is bright. */
export function envelope(f, tr, from, bars, b, box, color) {
  const N = 100, w = box.w / N, mid = box.y + box.h / 2;
  for (let i = 0; i < N; i++) {
    const at = from + ((i + 0.5) / N) * bars, v = Math.max(0.015, tr.at(at)), h = v * box.h;
    f.fillStyle = color; f.globalAlpha = at <= b ? 1 : 0.35; f.beginPath(); f.roundRect(box.x + i * w + 1, mid - h / 2, w - 2, h, 3); f.fill();
  }
  f.globalAlpha = 1; f.fillStyle = '#fff'; f.fillRect(box.x + ((b - from) / bars) * box.w - 2, box.y, 4, box.h);
}
/** A chain of effects: `lit` of them are on, the last of those is the new one. */
export function chips(f, list, lit, y, { x = X, wide = WIDE, h = 92, all, color } = {}) {
  const gap = 26, w = (wide - (list.length - 1) * gap) / list.length, z = Math.min(38, ...list.map((t) => fit(f, t, w - 22)));
  list.forEach((t, i) => {
    const on = all ? all.includes(i) : i < lit, now = !all && i === lit - 1, at = x + i * (w + gap);
    f.fillStyle = now || (all && on) ? color ?? C.amber : on ? '#5a5a5a' : '#1e1e1e'; f.beginPath(); f.roundRect(at, y, w, h, 14); f.fill();
    if (i) { f.fillStyle = on ? C.soft : C.line; f.fillRect(at - gap + 3, y + h / 2 - 3, gap - 6, 6); }
    font(f, z); f.fillStyle = now || (all && on) ? '#141414' : on ? C.ink : C.dim; f.fillText(t, at + (w - f.measureText(t).width) / 2, y + h / 2 + z * 0.36);
  });
}
