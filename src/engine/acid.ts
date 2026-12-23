/**
 * The acid voice: one saw or square into a diode ladder whose resonance is overdriven inside its own loop. That is
 * what a browser's filter cannot do: it rings cleaner the harder it is pushed, and this one growls. Computed ahead,
 * note by note, so it needs no worklet. A slide goes on from the very state the last note was in, which is why
 * the whole machine is one small object that can be copied. Pure, tested in Node.
 */
export interface AcidSpec {
  square: boolean;
  /** where the filter rests (Hz) and how far a note opens it (octaves) */
  cutoff: number;
  octaves: number;
  /** 0..1, singing from about 0.85 */
  resonance: number;
  /** seconds the filter takes to close */
  decay: number;
  /** 0..1 distortion after the filter */
  drive: number;
}

export interface AcidState {
  phase: number;
  /** semitones: where the pitch is on its way to the note */
  pitch: number;
  /** the filter's envelope, 1 at the start of a note */
  env: number;
  amp: number;
  y: [number, number, number, number];
  /** the high-pass in the resonance loop, and the one at the output */
  fx: number; fy: number; ox: number; oy: number;
}

export const acidState = (midi: number): AcidState => ({ phase: 0, pitch: midi, env: 1, amp: 0, y: [0, 0, 0, 0], fx: 0, fy: 0, ox: 0, oy: 0 });
const copy = (s: AcidState): AcidState => ({ ...s, y: [...s.y] });

/** Samples between two saved states. */
export const SNAP = 64;
const OVER = 2;

/** Rounds the corner of a wave that jumps, so that it does not fold back as a whistle. */
function blep(p: number, dt: number) {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

/** A cheap tanh, exact enough below 3 and flat above. */
const soft = (x: number) => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));

/**
 * Goes on from `from` for `n` samples on the note `midi`. `accent` 0..1 is how hard it is hit: louder, more open and
 * closing faster. After `gate` samples the note is let go. Returns the sound and a state for every SNAP samples.
 */
export function renderAcid(s: AcidSpec, from: AcidState, midi: number, accent: number, gate: number, n: number, sr: number): { out: Float32Array<ArrayBuffer>; states: AcidState[] } {
  const st = copy(from);
  const out = new Float32Array(n);
  const states: AcidState[] = [];
  const rate = sr * OVER;
  const glide = 1 - Math.exp(-1 / (0.022 * sr));
  const close = Math.exp(-1 / (s.decay * (1 - 0.45 * accent) * 0.45 * sr));
  const open = s.octaves * (0.72 + 0.5 * accent);
  const k = 17 * Math.min(1.12, s.resonance * (1 + 0.12 * accent));
  // the resonance costs level: given back before the drive, so that it is what distorts
  const makeup = 4 * (1 + 2.2 * Math.min(1, s.resonance));
  const loud = 0.62 + 0.38 * accent;
  const up = 1 - Math.exp(-1 / (0.0015 * sr));
  const fade = 1 - Math.exp(-1 / (0.006 * sr));
  const sag = Math.exp(-1 / (1.6 * sr));
  const hp = Math.exp((-2 * Math.PI * 110) / rate);
  const dc = Math.exp((-2 * Math.PI * 24) / sr);
  const pre = 1 + s.drive * 5;
  const post = 1 / Math.tanh(pre * 0.55) * 0.55;
  let hold = 1;
  for (let i = 0; i < n; i++) {
    if (i % SNAP === 0) states.push(copy(st));
    st.pitch += (midi - st.pitch) * glide;
    st.env *= close;
    hold *= sag;
    const f = 440 * Math.pow(2, (st.pitch - 69) / 12);
    const dt = f / rate;
    const fc = Math.min(9000, s.cutoff * Math.pow(2, open * st.env));
    // the coupled stages ring below their nominal frequency: raised so that the peak sits at `fc`
    const g = Math.min(0.42, 1 - Math.exp((-2 * Math.PI * fc * 1.42) / rate));
    const target = i < gate ? loud * hold : 0;
    st.amp += (target - st.amp) * (target > st.amp ? up : fade);
    let v = 0;
    const y = st.y;
    for (let o = 0; o < OVER; o++) {
      st.phase += dt;
      if (st.phase >= 1) st.phase -= 1;
      const p = st.phase;
      let x = 1 - 2 * p + blep(p, dt);
      if (s.square) { const q = (p + 0.5) % 1; x = (x - (1 - 2 * q + blep(q, dt))) * 0.8; }
      // what comes back round has no lows, so the bass stays when the resonance is up, and it saturates
      const back = k * y[3];
      st.fy = hp * (st.fy + back - st.fx);
      st.fx = back;
      const u = soft(0.55 * x - 1.1 * soft(st.fy / 1.1));
      y[0] += 2 * g * (u - y[0] + y[1]) * 0.5;
      y[1] += g * (y[0] - 2 * y[1] + y[2]) * 0.5;
      y[2] += g * (y[1] - 2 * y[2] + y[3]) * 0.5;
      y[3] += g * (y[2] - 2 * y[3]) * 0.5;
      v += y[3];
    }
    const w = (v / OVER) * makeup * st.amp;
    st.oy = dc * (st.oy + w - st.ox);
    st.ox = w;
    out[i] = Math.tanh(st.oy * pre) * post;
  }
  return { out, states };
}
