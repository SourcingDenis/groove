/** The sound of a reel: the app's own drums and a bass, each on the time its string pulls, in a small room, with the seam of the loop joined. */
import { renderDrum, takesOf, velLayer, type DrumCfg } from '../../src/engine/drums.ts';
import { getPreset } from '../../src/presets.ts';
import { DRUMS, type DrumId } from '../../src/beats/beat.ts';
import type { Hit, Score, Voice } from './score.ts';

export const SR = 44100;
const TAIL = 1.6;
/** level in dB, where it stands, how much of the room it gets */
const SEAT: Record<Voice, [number, number, number]> = {
  kick: [-4, 0, 0.02], snare: [-8, 0, 0.2], clap: [-8, 0.06, 0.28], rim: [-9, -0.3, 0.24], hat: [-16, 0.18, 0.05], open: [-16, -0.16, 0.1], ride: [-18, 0.3, 0.08], shaker: [-18, -0.34, 0.08], tom: [-8, -0.12, 0.2], conga: [-11, 0.3, 0.2], cowbell: [-18, 0.34, 0.16], bass: [-9, 0, 0.03],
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

/** The whole reel. Played round and round it has no seam. */
export async function render(score: Score): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil((score.seconds + TAIL) * SR), SR);
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -13; out.ratio.value = 2.2; out.attack.value = 0.012; out.release.value = 0.11; out.knee.value = 8; out.connect(ctx.destination);
  const conv = ctx.createConvolver(), low = ctx.createBiquadFilter(); conv.buffer = room(ctx); low.type = 'highpass'; low.frequency.value = 260; low.connect(conv); conv.connect(out);
  const strips = new Map<Voice, GainNode>();
  const strip = (id: Voice) => {
    let g = strips.get(id);
    if (!g) { const [db, pan, send] = SEAT[id], p = ctx.createStereoPanner(), s = ctx.createGain(); g = ctx.createGain(); g.gain.value = 10 ** (db / 20); p.pan.value = pan; s.gain.value = send * 6; g.connect(p); p.connect(out); p.connect(s); s.connect(low); strips.set(id, g); }
    return g;
  };
  // the kick makes room for itself
  const duck = ctx.createGain(); duck.connect(strip('bass'));
  for (const h of score.hits) if (h.voice === 'kick') { duck.gain.setTargetAtTime(0.25, Math.max(0, h.t - 0.004), 0.004); duck.gain.setTargetAtTime(1, h.t + 0.05, 0.06); }
  const made = new Map<string, AudioBuffer>(), takes: Partial<Record<Voice, number>> = {};
  let ringing: GainNode | null = null;
  for (const h of score.hits) {
    if (h.voice === 'bass') { bass(ctx, h, duck); continue; }
    const d = DRUMS[h.voice as DrumId] as { kind: 'kick' | 'snare' | 'hat'; preset?: string }, cfg = getPreset(d.kind, d.preset ?? h.kit).config as DrumCfg;
    const layer = velLayer(h.vel), take = (takes[h.voice] = (takes[h.voice] ?? -1) + 1) % takesOf(cfg), key = `${h.voice}|${h.kit}|${layer}|${take}`;
    let buf = made.get(key);
    if (!buf) { const x = renderDrum(cfg, 1, layer, take, SR); made.set(key, (buf = ctx.createBuffer(1, x.length, SR))); buf.getChannelData(0).set(x); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = h.vel; src.connect(g); g.connect(strip(h.voice)); src.start(h.t);
    // two cymbals on one stand: the closed hat stops the open one
    if (h.voice === 'hat' || h.voice === 'open') { ringing?.gain.setTargetAtTime(0, h.t, 0.006); ringing = h.voice === 'open' ? g : null; }
  }
  // a string that snaps: a click, and its two ends singing for a moment
  for (const s of score.stages) if (s.cut) {
    const b = ctx.createBuffer(1, Math.round(0.35 * SR), SR), x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = 0.5 * Math.sin(i * 12.9898 * (1 + i)) * Math.exp(-t * 260) + 0.16 * Math.sin(2 * Math.PI * (1900 * t + 260 * (1 - Math.exp(-t * 9)))) * Math.exp(-t * 15); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; g.gain.value = 0.32; src.connect(g); g.connect(out); g.connect(low); src.start(s.from);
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
