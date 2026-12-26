import type { Beat } from '../../beats/beat';
import type { BeatPlayer } from './beatplayer';
import { audio, closeAudio } from './mine.svelte';

/** One beat sounds at a time, whichever page of the library started it. */
export const sound = $state({ slug: '', head: -1, failed: false });

let player: BeatPlayer | null = null;
let raf = 0;

export function stopBeat() {
  cancelAnimationFrame(raf);
  player?.stop();
  player = null;
  sound.slug = '';
  sound.head = -1;
}

/** From a press: browsers let sound start nowhere else. */
export async function toggleBeat(beat: Beat) {
  const same = sound.slug === beat.slug;
  stopBeat();
  sound.failed = false;
  if (same) return;
  sound.slug = beat.slug;
  try {
    const ctx = audio();
    const { BeatPlayer } = await import('./beatplayer');
    // stopped, or another one was pressed, while the player was loading
    if (sound.slug !== beat.slug || player) return;
    const p = (player = new BeatPlayer(ctx, beat));
    p.play();
    const frame = () => {
      if (player !== p) return;
      sound.head = p.step();
      raf = requestAnimationFrame(frame);
    };
    frame();
  } catch {
    stopBeat();
    sound.failed = true;
  }
}

export function leaveBeats() {
  stopBeat();
  closeAudio();
}
