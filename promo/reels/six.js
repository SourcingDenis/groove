// "Six beats. Which one are you?": two bars of each, every one with a picture of its own, hard cuts.
import { C, W, H, seg, lerp, out, clamp, say, loadBeat, roll, endCard, hitAt, hash, font, fit } from './kit.js';
import { waveFrames } from '../../src/synthpanel.ts';
import { synthSpec } from '../../src/engine/synth.ts';

const SET = [
  { id: 'redline', title: 'Red Line', style: 'acid', color: C.red, lead: 'Acid' },
  { id: 'papermoon', title: 'Paper Moon', style: 'two-step', color: C.blue, lead: 'Flute' },
  { id: 'undertow', title: 'Undertow', style: 'melodic techno', color: C.amber, lead: 'Lead' },
  { id: 'glassteeth', title: 'Glass Teeth', style: 'broken beat', color: C.purple, lead: 'Signal' },
  { id: 'deepwell', title: 'Deep Well', style: 'dub techno', color: C.teal, lead: 'Lead' },
  { id: 'firstlight', title: 'First Light', style: 'house', color: C.orange, lead: 'Hook' },
];
export default async function () {
  const beats = await Promise.all(SET.map(async (s) => ({ ...s, ...(await loadBeat(s.id)) })));
  let at = 0;
  for (const b of beats) { b.start = at; b.frames = Math.round(b.bar * 2 * 30); at += b.frames; b.lead = b.tracks[b.lead] ?? b.list.find((t) => t.kind === 'acid' || t.kind === 'lead') ?? b.list[0]; b.bass = b.list.find((t) => t.kind === 'acid') ?? b.list.find((t) => t.kind === 'bass'); }
  const total = at, waves = Object.fromEntries(beats.map((b) => { try { return [b.id, waveFrames(synthSpec(b.lead.track.patch), 9)]; } catch { return [b.id, null]; } }));
  const art = {
    redline(g, b, x, k) { // one line that never stops, thick as the accent
      const hits = x.bass.hits, tones = [...new Set(hits.map((h) => h.n[0]))].sort((p, q) => p - q), now = b * 16;
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let e = 5; e >= 0; e--) { g.strokeStyle = e ? C.red : '#fff'; g.globalAlpha = e ? 0.16 + 0.6 * (e === 1) : 1; g.lineWidth = e ? 60 + 34 * k - e * 4 : 10; g.beginPath(); for (const h of hits) { const px = 300 + (h.s - now) * 72 - e * 26 * (e > 1), py = 1420 - (tones.indexOf(h.n[0]) / Math.max(1, tones.length - 1)) * 760 + e * 22 * (e > 1); g.lineTo(px, py); g.lineTo(px + h.l * 58, py); } g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(297, 560, 6, 960);
    },
    papermoon(g, b, x, k) { // moons in a row, each note one phase
      const now = b * 16;
      g.fillStyle = C.ink; g.beginPath(); g.arc(W / 2, 1000, 300 + 14 * k, 0, 7); g.fill(); g.fillStyle = C.bg; g.beginPath(); g.arc(W / 2 + 90 + 60 * Math.sin(b * 1.5), 940, 270, 0, 7); g.fill();
      for (const tr of [x.lead, x.tracks.Bell, x.tracks.Tape]) for (const h of tr.hits) for (const n of h.n) { const d = (now - h.s) / 16; if (d < -0.6 || d > 0.8) continue; const a = -Math.PI / 2 + d * 2.6 + (tr === x.lead ? 0 : tr.name === 'Bell' ? 2.1 : 4.2), r = 350 + ((n - 48) / 48) * 190, s = 13 + h.l * 5 + (d >= 0 && d < 0.1 ? 14 : 0); g.fillStyle = d >= 0 && d < 0.1 ? '#fff' : tr === x.lead ? C.blue : tr.name === 'Bell' ? C.amber : C.teal; g.globalAlpha = clamp(1 - Math.abs(d) * 1.2); g.beginPath(); g.arc(W / 2 + Math.cos(a) * r, 1000 + Math.sin(a) * r, Math.min(42, s), 0, 7); g.fill(); }
      g.globalAlpha = 1;
    },
    undertow(g, b, x, k) {
      const fr = waveFrames(synthSpec(x.tracks.Bass.track.patch), 9), N = 24;
      for (let i = 0; i < N; i++) { const back = N - 1 - i, a = fr[i % 9], live = x.tracks.Bass.at(b - back * 0.02) + 0.5 * x.lead.at(b - back * 0.02); g.strokeStyle = back % 6 ? C.ink : C.amber; g.globalAlpha = 0.15 + 0.85 * (i / N) ** 1.5; g.lineWidth = i === N - 1 ? 9 : 3.5; g.beginPath(); for (let j = 0; j < a.length; j++) g.lineTo(-40 + back * 12 + (j / (a.length - 1)) * (W + 80 - back * 24), 1480 - back * 30 - a[j] * (50 + 150 * live)); g.stroke(); }
      g.globalAlpha = 1;
    },
    glassteeth(g, b, x, k) { // shards that jump with the snare
      const s = hitAt(x.tracks.Snare, b, 3), r = x.tracks.Reese.at(b);
      for (let i = 0; i < 34; i++) { const up = i % 2, px = (i / 33) * (W + 200) - 100, h = 160 + 330 * hash(i * 5) * (0.5 + r) + 150 * s * hash(i), w = 80 + 60 * hash(i * 9), y = up ? 560 : 1540; g.fillStyle = i % 7 === 3 ? C.pink : i % 5 === 1 ? C.ink : C.purple; g.globalAlpha = 0.45 + 0.55 * hash(i * 3 + Math.floor(b * 4)); g.beginPath(); g.moveTo(px - w / 2, y); g.lineTo(px + w / 2, y); g.lineTo(px + (hash(i * 11) - 0.5) * 120, y + (up ? h : -h)); g.closePath(); g.fill(); }
      const w = x.lead.wave(b, 900); g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); for (let i = 0; i < 900; i += 3) g.lineTo((i / 899) * W, 1050 - w[i] * 900); g.stroke();
    },
    deepwell(g, b, x, k) { // echoes going down a well
      for (const tr of x.list.filter((t) => /chord|lead|bell/.test(t.kind))) for (const h of tr.hits) for (let e = 0; e < 5; e++) { const d = (b * 16 - h.s - e * 3) / 16; if (d < 0 || d > 1.1) continue; g.strokeStyle = tr.kind === 'lead' ? '#fff' : tr.kind === 'chord' ? C.teal : C.amber; g.globalAlpha = (1 - d / 1.1) * 0.75 ** e; g.lineWidth = 18 * (1 - d / 1.1) + 2; g.beginPath(); g.ellipse(W / 2, 1040, 60 + 620 * out(d * 0.6), 60 + 480 * out(d * 0.6), 0, 0, 7); g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = C.teal; g.beginPath(); g.arc(W / 2, 1040, 46 + 34 * k, 0, 7); g.fill();
    },
    firstlight(g, b, x, k) { // a sun of piano keys
      const r = 210 + 26 * k; for (let i = 0; i < 48; i++) { const a = Math.PI + (i / 47) * Math.PI, tr = x.list[i % x.list.length], h = hitAt(tr, b, 5); g.strokeStyle = h > 0.8 ? '#fff' : i % 3 ? C.orange : C.amber; g.globalAlpha = 0.35 + 0.65 * h; g.lineWidth = 24; g.lineCap = 'round'; g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * (r + 60), 1420 + Math.sin(a) * (r + 60)); g.lineTo(W / 2 + Math.cos(a) * (r + 130 + 420 * h), 1420 + Math.sin(a) * (r + 130 + 420 * h)); g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = C.amber; g.beginPath(); g.arc(W / 2, 1420, r, Math.PI, 0); g.fill(); g.fillStyle = C.ink; g.fillRect(60, 1420, W - 120, 8);
    },
  };
  return {
    frames: total + 78, bar: 1,
    audio: () => ({ bar: 1, parts: beats.map((b) => ({ src: `wav:${b.id}`, sec: b.start / 30, bar: b.bar, from: 24, bars: b.frames / 30 / b.bar })), end: { sec: total / 30, src: ['Kick', 'Bass', 'Pad', 'Bell'].map((n) => `firstlight/Drop-${n}`) }, seconds: total / 30 + 2.6 }),
    draw(t, g, f, n) {
      f.fillStyle = C.bg; f.fillRect(0, 0, W, H);
      if (n >= total) return endCard(f, (n - total) / 30, ['Which one', 'are you?'], { sub: 'comment 1 to 6' });
      const i = beats.findLastIndex((b) => n >= b.start), x = beats[i], s = (n - x.start) / 30, b = s / x.bar, k = hitAt(x.tracks.Kick, b, 4), half = b >= 1;
      const z = (half ? 1.22 : 1) * lerp(1.14, 1, out(seg(b % 1, 0, 0.2))) + 0.05 * (b % 1) + 0.02 * k;
      f.save(); f.translate(W / 2, 1040); f.scale(z, z); f.rotate((half ? -0.05 : 0.0) * (i % 2 ? 1 : -1)); f.translate(-W / 2, -1040);
      art[x.id](f, b, x, k); f.restore();
      f.fillStyle = C.bg; f.fillRect(0, 0, W, 520);
      font(f, 330); f.fillStyle = x.color; f.fillText(String(i + 1), 60, 440);
      say(f, i ? [x.title.split(' ')[0], x.title.split(' ')[1] ?? ''].filter(Boolean) : half ? x.title.split(' ') : ['Which one', 'are you?'], 300, 295, 122, { t: i ? seg(b, 0, 0.18) : half ? seg(b, 1, 1.18) : 1 });
      font(f, 42, 500); f.fillStyle = C.soft; f.fillText(`${x.style}, ${x.bpm} BPM`, 304, 500);
      f.fillStyle = C.bg; f.fillRect(0, 1610, W, 310);
      for (let j = 0; j < 6; j++) { f.fillStyle = C.line; f.fillRect(60 + j * 162, 1670, 150, 14); f.fillStyle = SET[j].color; f.fillRect(60 + j * 162, 1670, 150 * (j < i ? 1 : j > i ? 0 : b / 2), 14); }
    },
  };
}
