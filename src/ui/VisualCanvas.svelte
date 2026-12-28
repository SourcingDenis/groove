<script lang="ts">
  import { Board } from '../visual/board/board';
  import { Lumen } from '../visual/lumen';
  import { DEFAULT_MAP } from '../visual/signal';
  import type { Look, VisualSound } from '../visual/sources';

  /** The picture itself: the Board or a Lumen scene, drawn from whatever sound is given. It fills its parent. */
  interface Props {
    sound: VisualSound;
    look: Look;
    onMode?: (mode: 'webgl' | '2d') => void;
    /** the resolution it draws at, below 1 when frames got slow */
    onScale?: (scale: number) => void;
  }
  let { sound, look, onMode, onScale }: Props = $props();

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const board = $derived(look.scene === 'board');

  function lumen(canvas: HTMLCanvasElement, s: VisualSound) {
    const stop = s.listen();
    let last = 0;
    let scale = 1;
    const l = new Lumen(canvas, {
      signal: () => {
        const now = performance.now();
        const dt = last ? (now - last) / 1000 : 1 / 60;
        last = now;
        if (l.scale !== scale) onScale?.((scale = l.scale));
        return s.signal(dt);
      },
      map: () => DEFAULT_MAP,
      scene: () => (look.scene === 'board' ? 'kaleido' : look.scene),
      palette: () => look.palette,
      // reduced motion keeps the colours and the shape but takes the pulsing out
      intensity: () => (reduced ? 0.15 : look.intensity),
      bpm: () => s.bpm(),
    });
    onMode?.(l.mode);
    onScale?.(1);
    l.start();
    return { destroy: () => { l.destroy(); stop(); } };
  }

  function drawBoard(canvas: HTMLCanvasElement, s: VisualSound) {
    const stop = s.listen();
    let scale = 1;
    const b = new Board(canvas, {
      feed: s.feed,
      signal: (dt) => {
        if (b.scale !== scale) onScale?.((scale = b.scale));
        return s.signal(dt);
      },
      scope: () => s.scope(),
      intensity: () => look.intensity,
      seed: () => look.seed,
      camera: () => look.camera,
      still: reduced,
    });
    onScale?.(1);
    b.start();
    return { destroy: () => { b.destroy(); stop(); } };
  }
</script>

<!-- a canvas keeps the kind of drawing it began with, so the Board has one of its own; another sound starts afresh -->
{#key sound.id}
  {#if board}<canvas use:drawBoard={sound} data-scene="board" aria-hidden="true"></canvas>
  {:else}<canvas use:lumen={sound} data-scene={look.scene} aria-hidden="true"></canvas>{/if}
{/key}

<style>
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
</style>
