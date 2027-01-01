import { seenOpen } from '../place';
import { tl } from '../i18n.svelte';
import { canEvolve, mulberry32, mutate } from '../lab/genome';
import { KnockDetector, ShakeDetector, Tilt } from '../lab/motion';
import type { Performer } from '../live/perform';
import { getPreset } from '../presets';
import type { Store } from '../store/store';

type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };

// a computer's browser has the event too, but nothing to tilt: a touch screen is asked for as well
export const motionSupported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window && navigator.maxTouchPoints > 0;

/**
 * The phone itself as an instrument: tilting it plays the effect the XY pad plays, a knock hits an instrument, a shake changes its
 * sound. The state both the phone's XY screen and the computer's Motion panel show; the sums are in lab/motion.ts.
 */
export class Motion {
  on = $state(false);
  tilt = $state(true);
  knock = $state(true);
  shake = $state(false);
  /** what went wrong, in words */
  status = $state('');
  /** where the tilt is, 0..1 each */
  dot = $state({ x: 0.5, y: 0.5 });
  /** what was just felt */
  flash = $state('');

  private tilting = new Tilt();
  private knocks = new KnockDetector();
  private shakes = new ShakeDetector();
  private quietUntil = 0;
  private heard = false;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private store: Store, private performer: Performer, /** the instrument a knock plays and a shake changes */ private target: () => number, private perf: (x: number, y: number, active: boolean) => void) {}

  private say(s: string) {
    this.flash = s;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => (this.flash = ''), 900);
  }

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    this.heard = true;
    const t = performance.now();
    if (this.shake && this.shakes.feed(t, a.x, a.y, a.z)) {
      this.quietUntil = t + 1500;
      this.surprise();
      return;
    }
    if (!this.knock || t < this.quietUntil) return;
    const k = this.knocks.feed(t, a.x, a.y, a.z);
    if (!k) return;
    this.performer.hit(this.target(), undefined, k.vel);
    this.say(tl('Knock'));
  };

  private onOrient = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    this.heard = true;
    if (!this.tilt) return;
    this.dot = this.tilting.feed(e.gamma, e.beta);
    this.perf(this.dot.x, this.dot.y, true);
  };

  /** shake: a random nudge to the instrument's sound */
  private surprise() {
    const i = this.target();
    const t = seenOpen(this.store.get()).tracks[i];
    if (!t || !canEvolve(t.kind)) return;
    const base = t.patch ?? getPreset(t.kind, t.preset).config;
    this.store.setPatch(i, mutate(base, 0.6, mulberry32((Math.random() * 2 ** 32) >>> 0)));
    this.say(tl('Surprise!'));
  }

  /** Asks for the sensors. An iPhone gives them only when this runs inside a tap. */
  async enable() {
    this.status = '';
    const ask = (DeviceMotionEvent as unknown as Asks).requestPermission;
    if (typeof ask === 'function') {
      const answer = await ask.call(DeviceMotionEvent).catch(() => 'denied' as const);
      if (answer !== 'granted') { this.status = tl('Motion access was refused.'); return; }
    }
    this.heard = false;
    this.tilting.calibrate();
    addEventListener('devicemotion', this.onMotion);
    addEventListener('deviceorientation', this.onOrient);
    this.on = true;
    this.watchdog = setTimeout(() => { if (!this.heard) this.status = tl('No motion data from this device.'); }, 1800);
  }

  disable() {
    if (!this.on) return;
    removeEventListener('devicemotion', this.onMotion);
    removeEventListener('deviceorientation', this.onOrient);
    clearTimeout(this.watchdog);
    this.perf(0, 0, false);
    this.on = false;
  }

  setTilt(on: boolean) {
    this.tilt = on;
    if (on) this.tilting.calibrate();
    else this.perf(0, 0, false);
  }

  /** The way the phone is held now is the middle. */
  calibrate() {
    this.tilting.calibrate();
    this.dot = { x: 0.5, y: 0.5 };
  }

  destroy() {
    this.disable();
    clearTimeout(this.flashTimer);
  }
}
