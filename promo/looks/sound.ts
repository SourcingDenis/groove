/** The sound of a reel: the app's own drums and a bass, each on its time, in a small room, with the seam of the loop joined. */
import { renderDrum, takesOf, velLayer, type DrumCfg } from '../../src/engine/drums.ts';
import { getPreset } from '../../src/presets.ts';
import { DRUMS, type DrumId } from '../../src/beats/beat.ts';
import type { Hit, Score, Voice } from './score.ts';

export const SR = 44100;
const TAIL = 1.6;
/** level in dB, where it stands, how much of the room it gets */
const SEAT: Record<Voice, [number, number, number]> = {
  kick: [-4, 0, 0.02], snare: [-8, 0, 0.2], clap: [-8, 0.06, 0.28], rim: [-9, -0.3, 0.24], hat: [-16, 0.18, 0.05], open: [-16, -0.16, 0.1], ride: [-18, 0.3, 0.08], shaker: [-18, -0.34, 0.08], tom: [-8, -0.12, 0.2], conga: [-11, 0.3, 0.2], cowbell: [-18, 0.34, 0.16], bass: [-9, 0, 0.03], guitar: [-10, 0.24, 0.16],
};

function room(ctx: BaseAudioContext) {
  const n = Math.round(0.9 * SR), b = ctx.createBuffer(2, n, SR);
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 31) - 1;
  for (let c = 0; c < 2; c++) { const x = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { const t = i / SR; low += (rnd() - low) * (0.55 * Math.exp(-t * 5) + 0.08); x[i] = t < 0.007 ? 0 : low * Math.exp(-t * 7.5); } }
  return b;
}

/** a round low note with a filter that closes: heard on a phone by its overtones */
function bass(ctx: BaseAudioContext, h: Hit, out: AudioNode) {
  for (const midi of h.notes) {
    const f = 440 * 2 ** ((midi - 69) / 12), end = h.t + Math.max(0.1, h.len * 0.92), g = ctx.createGain(), lp = ctx.createBiquadFilter(), drive = ctx.createWaveShaper();
    drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 2.2)); drive.oversample = '4x';
    lp.type = 'lowpass'; lp.Q.value = 5; lp.frequency.setValueAtTime(f * 4 + 900 * h.vel, h.t); lp.frequency.exponentialRampToValueAtTime(f * 2.4 + 60, h.t + 0.16);
    g.gain.setValueAtTime(0, h.t); g.gain.linearRampToValueAtTime(h.vel, h.t + 0.004); g.gain.setTargetAtTime(h.vel * 0.62, h.t + 0.01, 0.09); g.gain.setTargetAtTime(0, end, 0.022);
    for (const [type, k, lvl] of [['sine', 1, 0.62], ['sawtooth', 1.003, 0.2], ['square', 0.998, 0.13]] as const) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = f * k; a.gain.value = lvl; o.connect(a); a.connect(type === 'sine' ? drive : lp); o.start(h.t); o.stop(end + 0.2); }
    lp.connect(drive); drive.connect(g); g.connect(out);
  }
}

/** a chop: the strings struck from the top down and stopped at once by the hand, through a small amp */
function chop(ctx: BaseAudioContext, h: Hit, out: AudioNode) {
  const n = Math.round(0.26 * SR), b = ctx.createBuffer(1, n, SR), x = b.getChannelData(0), held = Math.min(0.11, h.len * 0.8);
  [...h.notes].sort((a, c) => c - a).forEach((midi, i) => {
    const f = 440 * 2 ** ((midi - 69) / 12), at = Math.round(i * 0.0045 * SR);
    for (let k = 1; k * f < 6500; k++) { const lvl = (Math.abs(Math.sin(Math.PI * k * 0.16)) / k ** 0.8) * 0.3, w = (2 * Math.PI * k * f * (1 + 0.00012 * k * k)) / SR, q = 5 + 1.5 * k; for (let j = at; j < n; j++) { const t = (j - at) / SR; x[j] += lvl * Math.sin(w * (j - at)) * Math.exp(-t * q) * Math.min(1, t / 0.0012) * (t < held ? 1 : Math.exp(-(t - held) / 0.016)); } }
  });
  let seed = 11; for (let j = 0; j < 0.012 * SR; j++) x[j] += ((((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 31) - 1) * 0.16) * Math.exp((-j / SR) * 420);
  for (let j = 0; j < n; j++) x[j] = Math.tanh(x[j] * 1.5) * 0.8;
  const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = b; hp.type = 'highpass'; hp.frequency.value = 330; lp.type = 'lowpass'; lp.frequency.value = 4200; g.gain.value = h.vel; src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(out); src.start(h.t);
}

/** The whole reel. Played round and round it has no seam. */
export async function render(score: Score): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil((score.seconds + TAIL) * SR), SR);
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -13; out.ratio.value = 2.2; out.attack.value = 0.012; out.release.value = 0.11; out.knee.value = 8; out.connect(ctx.destination);
  const conv = ctx.createConvolver(), low = ctx.createBiquadFilter(); conv.buffer = room(ctx); low.type = 'highpass'; low.frequency.value = 260; low.connect(conv); conv.connect(out);
  const strips = new Map<Voice, GainNode>();
  const strip = (id: Voice) => {
    let g = strips.get(id);
    if (!g) { const [db, pan, send] = SEAT[id], p = ctx.createStereoPanner(), s = ctx.createGain(); g = ctx.createGain(); g.gain.value = 10 ** ((db + (score.reel.beat.level?.[id] ?? 0)) / 20); p.pan.value = pan; s.gain.value = send * 6; g.connect(p); p.connect(out); p.connect(s); s.connect(low); strips.set(id, g); }
    return g;
  };
  // the kick makes room for itself
  const duck = ctx.createGain(); duck.connect(strip('bass'));
  for (const h of score.hits) if (h.voice === 'kick') { duck.gain.setTargetAtTime(0.25, Math.max(0, h.t - 0.004), 0.004); duck.gain.setTargetAtTime(1, h.t + 0.05, 0.06); }
  const made = new Map<string, AudioBuffer>(), takes: Partial<Record<Voice, number>> = {};
  let ringing: GainNode | null = null;
  for (const h of score.hits) {
    if (h.voice === 'bass') { bass(ctx, h, duck); continue; }
    if (h.voice === 'guitar') { chop(ctx, h, strip('guitar')); continue; }
    const d = DRUMS[h.voice as DrumId] as { kind: 'kick' | 'snare' | 'hat'; preset?: string }, cfg = getPreset(d.kind, d.preset ?? h.kit).config as DrumCfg;
    const layer = velLayer(h.vel), take = (takes[h.voice] = (takes[h.voice] ?? -1) + 1) % takesOf(cfg), key = `${h.voice}|${h.kit}|${layer}|${take}`;
    let buf = made.get(key);
    if (!buf) { const x = renderDrum(cfg, 1, layer, take, SR); made.set(key, (buf = ctx.createBuffer(1, x.length, SR))); buf.getChannelData(0).set(x); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = h.vel; src.connect(g); g.connect(strip(h.voice)); src.start(h.t);
    // two cymbals on one stand: the closed hat stops the open one
    if (h.voice === 'hat' || h.voice === 'open') { ringing?.gain.setTargetAtTime(0, h.t, 0.006); ringing = h.voice === 'open' ? g : null; }
  }
  // glass: a crack and a handful of splinters, each with a note of its own
  for (const s of score.stages) if (s.crash) {
    const b = ctx.createBuffer(2, Math.round(1.3 * SR), SR), at = score.hits.find((h) => h.t >= s.from - 0.1)?.t ?? s.from; let seed = 5; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
    for (let k = 0; k < 90; k++) { const t0 = k < 30 ? rnd() * 0.02 : 0.02 + rnd() ** 1.6 * 0.7, f = 2200 + rnd() * 7000, pan = rnd(), lvl = (0.03 + 0.08 * rnd()) * Math.exp(-t0 * 2.4), q = 18 + rnd() * 50; for (let i = 0; i < 0.3 * SR; i++) { const j = Math.round(t0 * SR) + i; if (j >= b.length) break; const y = lvl * Math.sin((2 * Math.PI * f * i) / SR) * Math.exp((-i / SR) * q); b.getChannelData(0)[j] += y * (1 - pan); b.getChannelData(1)[j] += y * pan; } }
    const x0 = b.getChannelData(0), x1 = b.getChannelData(1); for (let i = 0; i < 0.12 * SR; i++) { const n = (rnd() * 2 - 1) * 0.34 * Math.exp((-i / SR) * 42); x0[i] += n; x1[i] += n * 0.8; }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; g.gain.value = 0.75; src.connect(g); g.connect(out); g.connect(low); src.start(at);
  }
  const all = await ctx.startRendering(), n = Math.round(score.seconds * SR), loop = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: SR });
  for (let c = 0; c < 2; c++) { const from = all.getChannelData(c), to = loop.getChannelData(c); to.set(from.subarray(0, n)); for (let i = n; i < from.length; i++) to[i - n] += from[i]; }
  return loop;
}

export function pcm16(b: AudioBuffer) {
  const l = b.getChannelData(0), r = b.getChannelData(1), out = new Int16Array(l.length * 2);
  let peak = 1e-6;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const g = (0.9 * 32767) / peak;
  for (let i = 0; i < l.length; i++) { out[2 * i] = l[i] * g; out[2 * i + 1] = r[i] * g; }
  return out;
}
