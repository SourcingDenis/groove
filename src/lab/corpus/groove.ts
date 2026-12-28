// Made by scripts/learn-groove.mjs from the Groove MIDI Dataset (Google Magenta, CC BY 4.0,
// https://magenta.tensorflow.org/datasets/groove). Do not edit by hand.

/** For each sixteenth of the bar: loudness against the drum's own mean, and how far off the grid (in sixteenths). */
export const PLAYED: Record<'kick' | 'snare' | 'hat', { vel: number[]; nudge: number[] }> = {
  kick: {
    vel: [1.183, 0.455, 1.162, 0.86, 1.062, 0.86, 0.829, 0.849, 1.091, 0.736, 1.121, 0.861, 1.095, 0.928, 0.856, 0.718],
    nudge: [0, -0.192, 0, 0.008, 0.042, 0.067, -0.017, 0.083, 0.008, -0.008, -0.008, -0.033, 0.017, 0.025, -0.017, 0.033],
  },
  snare: {
    vel: [0.816, 0.648, 0.897, 0.96, 1.403, 0.721, 1.043, 0.805, 0.955, 0.868, 0.937, 0.965, 1.457, 0.879, 1.125, 0.81],
    nudge: [-0.042, 0.067, -0.042, 0.008, 0.017, 0.058, -0.042, 0.033, -0.042, 0.042, -0.033, -0.017, 0, 0.042, -0.033, 0.025],
  },
  hat: {
    vel: [1.074, 0.636, 1.006, 0.869, 1.136, 0.73, 0.982, 0.852, 1.037, 0.792, 1.048, 0.847, 1.125, 0.795, 1.027, 0.851],
    nudge: [-0.017, 0.058, -0.025, 0.017, -0.025, 0.05, 0, 0.033, -0.025, 0.05, -0.033, 0, -0.033, 0.05, -0.025, 0.008],
  },
};
