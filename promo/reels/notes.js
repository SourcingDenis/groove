// "These notes never change": two bars of the Deep Well lead, the same every time, through five sounds; the new one is wiped in by the playhead.
import { C, W, H, seg, lerp, out, clamp, say, loadBeat, load, floor, endCard, hitAt, font } from './kit.js';
import { waveFrames } from '../../src/synthpanel.ts';
import { synthSpec } from '../../src/engine/synth.ts';
import { LEAD } from '../beats/sounds.js';

const SOUNDS = [
  { id: 'flute', name: 'glass flute', how: 'wavetable + FM + breath', color: C.teal },
  { id: 'sequence', name: 'pluck', how: 'drawn wave + fold + filter', color: C.amber },
  { id: 'singer', name: 'voice', how: 'pulse width + fold + breath', color: C.purple },
  { id: 'siren', name: 'metal', how: 'ring mod + FM + strike', color: C.red },
  { id: 'sunrise', name: 'sunrise', how: '5 voices + wavetable + ensemble', color: C.orange },
];
// the sounds brought to one loudness (dB, from the stems above 250 Hz)
const LEVEL = [4, 9, 5, 4.5, 10];
const END = 10;
export default async function ({ dry }) {
  const beat = await loadBeat('deepwell');
  const { bar, tracks: T } = beat;
  const own = beat.project.tracks.find((t) => t.name === 'Flute').patch;
  // the patches come from other beats: the kind is the lead's own
  const list = SOUNDS.map((s) => ({ ...LEAD[s.id], kind: own.kind }));
  const frames = list.map((p) => waveFrames(synthSpec(p), 9));
  const stems = dry ? [] : await Promise.all(SOUNDS.map((_, n) => load(`/promo/out/stems/deepwell/notes-${n}.s16`, bar)));
  const phrase = T.Flute.hits.filter((h) => h.s < 32), rows = [...new Set(phrase.map((h) => h.n[0]))].sort((a, b) => a - b);
  const cover = new URLSearchParams(location.search).has('cover');
  const place = (h) => ({ x: 60 + (h.s % 16) * 60, y: (h.s < 16 ? 610 : 1110) + (rows.length - 1 - rows.indexOf(h.n[0])) * 150, w: h.l * 60 - 8, h: 134 });
  const draw = (g, n, now, live) => {
    for (const h of phrase) {
      const p = place(h), on = now >= h.s && now < h.s + h.l, since = now - h.s, ring = since >= 0 ? clamp(1 - since / 6) : 0;
      g.fillStyle = on ? '#fff' : SOUNDS[n].color; g.globalAlpha = on ? 1 : 0.78 + 0.22 * ring; g.beginPath(); g.roundRect(p.x, p.y, p.w, p.h, 16); g.fill();
      const fr = frames[n], copies = on ? 7 : 0;
      for (let e = copies; e >= 0; e--) {
        const a = fr[Math.min(8, Math.round(e * 1.4))], amp = (22 + 26 * ring + (on ? 80 * live : 0)) * (1 - e * 0.07), wide = p.w + (on && e ? 150 : on ? 90 : -14);
        g.strokeStyle = on ? SOUNDS[n].color : C.bg; g.globalAlpha = e ? 0.75 * (1 - e / (copies + 1)) : 1; g.lineWidth = e ? 5 : 9; g.lineJoin = 'round';
        g.beginPath();
        const N = 120, cycles = p.w > 60 ? 2 : 1;
        for (let i = 0; i <= N; i++) g.lineTo(p.x + p.w / 2 - wide / 2 + (i / N) * wide, p.y + p.h / 2 - e * 24 - a[Math.floor(((i / N) * cycles % 1) * (a.length - 1))] * amp);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  };
  return {
    frames: Math.round((END * bar + 2.6) * 30), bar, tag: 'notes', track: 'Flute', patches: list,
    audio() {
      const parts = SOUNDS.map((_, n) => ({ src: `deepwell/notes-${n}`, from: 0, at: n * 2, bars: 2, gain: 10 ** (LEVEL[n] / 20) }));
      for (const [n, a] of Object.entries({ Kick: 0, Hat: 0, Rim: 2, Shaker: 2, Clap: 4, Open: 6 })) parts.push({ src: `deepwell/Drop-${n}`, from: a, at: a, bars: END - a });
      // what has notes repeats the same two bars too, or the harmony would move under the phrase
      for (const [n, a] of Object.entries({ Bass: 2, Stab: 4, Bell: 6, Grains: 6 })) for (let b = a; b < END; b += 2) parts.push({ src: `deepwell/Drop-${n}`, from: 0, at: b, bars: 2, gain: n === 'Stab' ? 0.6 : 1 });
      return { bar, parts, rise: [[7, 8]], hit: [4, 8], end: { at: END, src: ['Drop-Kick', 'Drop-Bass', 'Drop-Stab', 'notes-4'].map((n) => `deepwell/${n}`) }, seconds: END * bar + 2.6 };
    },
    draw(t, g, f) {
      const b = t / bar;
      if (b >= END) return endCard(f, t - END * bar, ['Where would', 'you stop?'], { sub: 'comment 1 to 5' });
      const n = Math.floor(b / 2), d = b - n * 2, now = d * 16, k = hitAt(T.Kick, b, 4), live = Math.sqrt(stems[n]?.at(d) ?? 0.5), s = SOUNDS[n];
      floor(g, b, k, s.color);
      const second = d >= 1 ? 1 : 0, u = d - second;
      // the camera moves, the notes do not: a push on each half, closer on the row that plays
      const z = (b < 1 ? 1 : lerp(1.07, 1, out(seg(u, 0, 0.18)))) + 0.035 * u + 0.014 * k + (n === 3 ? 0.02 : 0), cy = second ? 1240 : 900;
      f.save(); f.translate(W / 2, cy); f.scale(z, z); f.rotate([0, 0, 0.02, -0.035, 0][n] * (second ? -1 : 1)); f.translate(-W / 2, -cy);
      // left of the playhead the new sound, right of it still the old one
      const head = (row) => 60 + clamp(now - row * 16, 0, 16) * 60;
      for (const row of [0, 1]) {
        const y = row ? 1070 : 540, x = head(row);
        f.save(); f.beginPath(); f.rect(-300, y, x + 300, row ? 560 : 530); f.clip(); draw(f, n, now, live); f.restore();
        if (x < 1020) { f.save(); f.beginPath(); f.rect(x, y, 1400, row ? 560 : 530); f.clip(); draw(f, Math.max(0, n - 1), now, live); f.restore(); }
      }
      f.fillStyle = '#fff'; f.fillRect(head(second) - 3, second ? 1090 : 580, 6, 470);
      f.restore();
      f.fillStyle = C.bg; f.fillRect(0, 0, W, 520);
      const p = n ? out(seg(d, 0, 0.14)) : 1;
      font(f, 330); f.fillStyle = s.color; f.save(); f.beginPath(); f.rect(0, 170, W, 280); f.clip(); f.fillText(String(n + 1), 60, 430 + (1 - p) * 290); f.restore();
      if (cover || b < 1.25) say(f, ['These notes', 'never change'], 300, 285, 104, { t: 1, away: cover ? 0 : seg(b, 1.17, 1.25), marks: { never: C.amber } });
      else {
        const from = n ? 0 : 1.25;
        say(f, [s.name], 300, 310, Math.min(130, 700 / (s.name.length * 0.56)), { t: seg(d, from, from + 0.2) });
        f.globalAlpha = seg(d, from + 0.05, from + 0.2); font(f, Math.min(42, 700 / (s.how.length * 0.56)), 500); f.fillStyle = C.soft; f.fillText(s.how, 304, 410); f.globalAlpha = 1;
      }
    },
  };
}
