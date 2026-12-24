// Sets the faders by measuring: every track is rendered alone and put a set distance under the kick.
import { applyMix, hear, partOf, planMix } from '../../src/automix.ts';
import { renderTracks } from '../../src/export/render.ts';

const AT = { kick: 0, snare: -8, clap: -8.5, hat: -18, drum: -11, cymbal: -18, bass: -4, lead: -10, chord: -11, bell: -13, sample: -8 };
export async function balance(p, mix) {
  // a riser comes in the second half of its clip, past what is listened to: it is measured from its first note
  const early = structuredClone(p);
  p.tracks.forEach((t, i) => early.patterns.forEach((pt) => {
    const first = pt.steps[i].findIndex((x) => x.on);
    if (pt.has[i] && first >= 64) pt.steps[i] = [...pt.steps[i].slice(first), ...pt.steps[i].slice(0, first)];
  }));
  const heard = (await renderTracks(early)).map((x) => hear(x.sides, x.sampleRate));
  const kick = p.tracks.findIndex((t) => t.kind === 'kick');
  const scale = Math.min(-14, heard[kick].lufs + (-2 - heard[kick].peak));
  p.tracks.forEach((t, i) => {
    if (!Number.isFinite(heard[i].lufs)) return;
    t.vol = Math.max(-40, Math.min(6, Math.round((scale + AT[partOf(t)] + mix[i] - heard[i].lufs) * 2) / 2));
  });
  // lows nobody needs are cut the way the app's own Mix does it
  applyMix(p, planMix(p, heard).flatMap((c) => (c.cut ? [{ track: c.track, cut: c.cut }] : [])));
  // a drawn volume is written for a fader at -14: it moves with the real one
  for (const pt of p.patterns) for (const a of pt.auto ?? []) if (a.param === 'vol') a.points = a.points.map((q) => ({ ...q, v: Math.max(-60, Math.min(6, q.v + 14 + p.tracks[a.track].vol)) }));
  return heard.map((h, i) => `${p.tracks[i].name}: alone ${h.lufs.toFixed(1)} LUFS, fader ${p.tracks[i].vol}, lows ${h.lowShare.toFixed(0)}`);
}
