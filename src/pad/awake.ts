// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * A phone's screen stays on while a video plays. A page on plain http has no Wake Lock, so a tiny silent video plays instead.
 * It may only start from a touch, so this is called on every one until it runs.
 */
import clip from './awake.mp4?inline';

let video: HTMLVideoElement | null = null;

export function keepAwake() {
  if (video && !video.paused) return;
  if (!video) {
    const v = document.createElement('video');
    v.src = clip;
    v.setAttribute('playsinline', '');
    v.loop = true;
    // jumping about keeps the seam of the loop out of the way, where some phones let the screen go
    v.addEventListener('timeupdate', () => { if (v.currentTime > 5) v.currentTime = Math.random() * 4; });
    video = v;
  }
  void video.play().catch(() => {});
}
