/** Phone motion as instrument input. Pure state machines: feed them sensor readings, they answer. */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Tilt as an XY position (0..1 each). The first reading after `calibrate()` is the centre, so the
 * phone can be held however is comfortable. Tilt right = x up, top edge away from you = y up.
 */
export class Tilt {
  x = 0.5;
  y = 0.5;
  private zero: { g: number; b: number } | null = null;
  constructor(private range = 25, private smooth = 0.25) {}

  calibrate() {
    this.zero = null;
    this.x = 0.5;
    this.y = 0.5;
  }

  /** gamma: left-right degrees, beta: front-back degrees (DeviceOrientationEvent) */
  feed(gamma: number, beta: number): { x: number; y: number } {
    this.zero ??= { g: gamma, b: beta };
    const tx = clamp01(0.5 + (gamma - this.zero.g) / (2 * this.range));
    const ty = clamp01(0.5 + (this.zero.b - beta) / (2 * this.range));
    this.x += (tx - this.x) * this.smooth;
    this.y += (ty - this.y) * this.smooth;
    return { x: this.x, y: this.y };
  }
}

/** How far the acceleration magnitude is from its slow-moving average (m/s², gravity cancels out). */
class Deviation {
  private base: number | null = null;
  constructor(private rate = 0.02) {}
  feed(ax: number, ay: number, az: number): number {
    const m = Math.hypot(ax, ay, az);
    this.base ??= m;
    const d = m - this.base;
    this.base += d * this.rate;
    return d;
  }
}

/**
 * A knock on the table or a tap on the phone: a sharp spike in acceleration. Slow movement
 * is part of the baseline and ignored. Returns a velocity 0.4..1, or null.
 */
export class KnockDetector {
  private dev = new Deviation();
  private last = -Infinity;
  constructor(private threshold = 5, private refractory = 120) {}

  feed(tMs: number, ax: number, ay: number, az: number): { vel: number } | null {
    const d = Math.abs(this.dev.feed(ax, ay, az));
    if (d < this.threshold || tMs - this.last < this.refractory) return null;
    this.last = tMs;
    return { vel: clamp01(0.4 + (d / 25) * 0.6) };
  }
}

/**
 * Shaking: many sharp changes of the acceleration vector (jerks) in a short window. Each reversal
 * of a shake is one jerk; jerks closer than `gap` count once, so a single knock (an up-and-down
 * pair) never adds up to a shake.
 */
export class ShakeDetector {
  private prev: [number, number, number] | null = null;
  private swings: number[] = [];
  private last = -Infinity;
  constructor(private threshold = 4, private window = 800, private count = 5, private refractory = 1500, private gap = 80) {}

  feed(tMs: number, ax: number, ay: number, az: number): boolean {
    const p = this.prev;
    this.prev = [ax, ay, az];
    if (p && Math.hypot(ax - p[0], ay - p[1], az - p[2]) >= this.threshold) {
      const lastSwing = this.swings[this.swings.length - 1];
      if (lastSwing === undefined || tMs - lastSwing >= this.gap) this.swings.push(tMs);
    }
    this.swings = this.swings.filter((t) => tMs - t <= this.window);
    if (this.swings.length >= this.count && tMs - this.last >= this.refractory) {
      this.last = tMs;
      this.swings = [];
      return true;
    }
    return false;
  }
}
