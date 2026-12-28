<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import type { Project } from '../model';
  import type { Store } from '../store/store';

  /** Eight pictures of who is muted: a tap on an empty one takes it, on a full one applies it from the next bar, a hold erases it. */
  let { project, store, engine, pos }: { project: Project; store: Store; engine: Engine; /** changes every step, so a waiting one stays fresh */ pos: number } = $props();

  const waiting = $derived(pos >= -1 ? engine.queuedScene : null);
  const on = (i: number) => {
    const sc = project.muteScenes[i];
    return !!sc && project.tracks.every((t, k) => t.muted === !!sc.muted[k] && t.solo === !!sc.solo[k]);
  };
  function tap(i: number) {
    if (project.muteScenes[i]) engine.queueMuteScene(i);
    else store.saveMuteScene(i);
  }
  let press: { i: number; timer: ReturnType<typeof setTimeout>; long: boolean } | null = null;
  function down(i: number) {
    const timer = setTimeout(() => {
      if (!press || !project.muteScenes[i]) return;
      press.long = true;
      navigator.vibrate?.(15);
      store.clearMuteScene(i);
    }, 500);
    press = { i, timer, long: false };
  }
  function up(i: number) {
    if (!press || press.i !== i) return;
    clearTimeout(press.timer);
    const { long } = press;
    press = null;
    if (!long) tap(i);
  }
  function cancel() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
</script>

<div class="scenes">
  {#each project.muteScenes as sc, i}
    <button
      class:full={!!sc}
      class:on={on(i)}
      class:queued={waiting === i}
      onpointerdown={() => down(i)}
      onpointerup={() => up(i)}
      onpointercancel={cancel}
      onpointerleave={cancel}
      onclick={(e) => { if (e.detail === 0) tap(i); }}
      oncontextmenu={(e) => e.preventDefault()}
      aria-label={sc ? tl('Scene {n}: apply', { n: i + 1 }) : tl('Save mutes to scene {n}', { n: i + 1 })}
    >{sc ? i + 1 : '+'}</button>
  {/each}
</div>

<style>
  .scenes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  button { min-width: 0; min-height: 52px; font-size: var(--fs-title); touch-action: none; user-select: none; -webkit-touch-callout: none; }
  button:not(.full) { color: var(--text-2); background: var(--well); }
  .queued { outline: 2px solid var(--now); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  @keyframes blink { 50% { outline-color: transparent; } }
</style>
