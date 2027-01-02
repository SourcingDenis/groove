<script lang="ts">
  /** The microphone sign that fills with the voice it hears: whoever records sees at once that the microphone works. */
  import { micPeak } from '../engine/context';
  import { micLevel } from './sign';
  import Sign from './Sign.svelte';

  let { stream, size, plain }: { stream: MediaStream; size?: number; plain?: boolean } = $props();
  let level = $state(0);

  $effect(() => {
    let raf = 0;
    let over = false;
    let close = () => {};
    // it records all the same without it, only the picture stays still
    void micPeak(stream).then((ear) => {
      if (over) return ear.close();
      close = ear.close;
      const look = () => { level = Math.max(micLevel(ear.read()), level * 0.9); raf = requestAnimationFrame(look); };
      look();
    }).catch(() => {});
    return () => { over = true; cancelAnimationFrame(raf); close(); };
  });
</script>

<Sign name="mic" at={level} {size} {plain} />
