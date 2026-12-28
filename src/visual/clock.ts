import { TAP_RESET_MS, tapTempo } from '../tempo';

/** Where the beat of outside sound is. Beat 0 is the first beat of a bar. */
export interface Beats {
  beatAt(ms: number): number;
  bpm(): number;
}

/** The beat as it is tapped: the first tap of a series is a bar's 1, the ones after it set the tempo. */
export class TapClock {
  bpm = 120;
  private taps: number[] = [];
  constructor(private zero = 0) {}

  tap(now: number) {
    const fresh = !this.taps.length || now - this.taps[this.taps.length - 1] > TAP_RESET_MS;
    const { taps, bpm } = tapTempo(this.taps, now);
    this.taps = taps;
    if (bpm) this.bpm = bpm;
    const beat = 60000 / this.bpm;
    // the later taps keep the bar's 1 and pull the beats to where the finger is
    this.zero = fresh ? now : now - Math.round((now - this.zero) / beat) * beat;
  }

  beatAt(ms: number) { return ((ms - this.zero) * this.bpm) / 60000; }
}

/** Ableton Link where there is a session (src/live/link.ts), else the tapped beat. */
export function sessionOr(link: { beatAt(ms: number): number | null; readonly bpm: number | null } | null, tap: TapClock): Beats {
  return {
    beatAt: (ms) => link?.beatAt(ms) ?? tap.beatAt(ms),
    bpm: () => link?.bpm ?? tap.bpm,
  };
}
