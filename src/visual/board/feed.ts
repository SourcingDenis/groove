import type { RingsView } from './shapes';
import type { Rect } from './layout';

/** What the board shows at one moment: the rings, the strip under them and the two words at the foot. */
export interface Frame {
  playing: boolean;
  /** whole steps since it started, -1 at rest; and the same with the fraction */
  g: number;
  phase: number;
  /** the part that plays: the shapes change places when it does */
  section: number;
  /** bars into the part and to its end, when the part is a measure (a song); for the camera */
  part?: { into: number; left: number };
  stepMs: number;
  rings: Pick<RingsView, 'rings' | 'names' | 'colors' | 'heard' | 'flash'>;
  /** draws the strip below; `pulse` is a slow 0..1 wave for what waits */
  strip: (c: CanvasRenderingContext2D, r: Rect, pulse: number) => void;
  foot: [string, string];
}

/** Where the board's content comes from: the project that plays (project.ts) or sound from outside (live.ts). */
export interface Feed {
  /** `depth` is the intensity; `still`: reduced motion, no pulses */
  frame(now: number, depth: number, still: boolean): Frame;
}
