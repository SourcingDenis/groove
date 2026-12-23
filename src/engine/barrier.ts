import * as Tone from 'tone';

/**
 * A node that passes everything as it is, at once. The audio library under Tone looks for feedback loops every time
 * two nodes are connected, by walking every path from there to the speakers, and the number of paths multiplies with
 * each place where the signal splits and joins (stereo, dry and wet, the two buses). Every note connects nodes, so
 * this froze the page. The walk ends at a delay, because a delay makes a loop legal: a delay of nothing between the
 * parts of the graph keeps each walk inside its own part, and does not change a sample.
 */
export const barrier = () => new Tone.Delay({ delayTime: 0, maxDelay: 0.01 });
