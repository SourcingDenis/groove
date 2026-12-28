<script lang="ts">
  import Icon from './Icon.svelte';
  import Popover from './Popover.svelte';
  import { tl } from '../i18n.svelte';
  import type { Key, ScaleId } from '../model';
  import { pitchClassName, SCALES } from '../notes';
  import { tapTempo } from '../tempo';

  /** Tempo and key: the button says both, the window under it changes them. */
  interface Props {
    bpm: number;
    swing: number;
    musicKey: Key;
    metro: boolean;
    onBpm: (bpm: number) => void;
    onSwing: (v: number) => void;
    onKey: (k: Key) => void;
    onMetro: () => void;
  }
  let p: Props = $props();

  const keyName = $derived(p.musicKey.scale === 'chromatic' ? tl('All notes') : `${pitchClassName(p.musicKey.root)} ${tl(SCALES[p.musicKey.scale].label)}`);

  // tap tempo: the taps are kept here
  let taps: number[] = [];
  function tap() {
    const r = tapTempo(taps, performance.now());
    taps = r.taps;
    if (r.bpm !== null) p.onBpm(r.bpm);
  }
  function type(e: Event & { currentTarget: HTMLInputElement }) {
    const n = parseFloat(e.currentTarget.value.replace(',', '.'));
    if (Number.isFinite(n)) p.onBpm(n);
    else e.currentTarget.value = String(p.bpm);
  }
</script>

<Popover label={tl('Tempo and key')} title={tl('Tempo and key')} kind="dialog" button="tempo" left width={280}>
  {#snippet face()}<span class="num">{p.bpm}</span> <small>{keyName}</small> <Icon name="caret-down" />{/snippet}
  {#snippet children()}
    <div class="tm">
      <div class="bpm">
        <button onclick={() => p.onBpm(p.bpm - 1)} aria-label={tl('Slower')}>−</button>
        <input type="number" inputmode="decimal" min="30" max="300" value={p.bpm} aria-label="BPM" onchange={type} />
        <button onclick={() => p.onBpm(p.bpm + 1)} aria-label={tl('Faster')}>+</button>
        <button class="tap" onpointerdown={tap} onclick={(e) => { if (e.detail === 0) tap(); }}>{tl('Tap')}</button>
      </div>
      <label class="row"><span>{tl('Swing')} · {Math.round(p.swing * 100)}%</span>
        <input type="range" min="0" max="0.6" step="0.01" value={p.swing} data-reset="0" oninput={(e) => p.onSwing(+e.currentTarget.value)} aria-valuetext={`${Math.round(p.swing * 100)}%`} />
      </label>
      <div class="key" role="group" aria-label={tl('Key')}>
        <span>{tl('Key')}</span>
        <select aria-label={tl('Root')} value={p.musicKey.root} onchange={(e) => p.onKey({ ...p.musicKey, root: +e.currentTarget.value })}>
          {#each Array.from({ length: 12 }, (_, i) => i) as pc}<option value={pc}>{pitchClassName(pc)}</option>{/each}
        </select>
        <select aria-label={tl('Scale')} value={p.musicKey.scale} onchange={(e) => p.onKey({ ...p.musicKey, scale: e.currentTarget.value as ScaleId })}>
          {#each Object.entries(SCALES) as [id, sc]}<option value={id}>{tl(sc.label)}</option>{/each}
        </select>
      </div>
      <button class:on={p.metro} aria-pressed={p.metro} onclick={p.onMetro}><Icon name="metronome" size={18} />&nbsp;{tl('Metronome')}</button>
    </div>
  {/snippet}
</Popover>

<style>
  .num { font-family: var(--mono); font-weight: 500; letter-spacing: -.02em; font-size: var(--fs-title); }
  small { color: var(--text-2); font-size: var(--fs-label); }
  .tm { display: flex; flex-direction: column; gap: 10px; padding: 8px; }
  .bpm { display: flex; gap: 4px; }
  .bpm input { flex: 1; min-width: 0; text-align: center; font-family: var(--mono); font-size: var(--fs-title); user-select: text; -webkit-user-select: text; }
  .row { display: flex; flex-direction: column; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .key { display: flex; align-items: center; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .key span { flex: 1; }
</style>
