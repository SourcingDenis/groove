<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { canAddLfo, LFO_RATES, LFO_SHAPES, lfoTargets, wave } from '../lfo';
  import type { LfoShape, Track } from '../model';
  import type { Store } from '../store/store';

  interface Props {
    track: Track;
    index: number;
    store: Store;
  }
  let { track, index, store }: Props = $props();

  const targets = $derived(lfoTargets(track));
  const nameOf = (t: { label: string; group?: string }) => (t.group ? `${t.group} · ${tl(t.label)}` : tl(t.label));
  const rateName = (r: (typeof LFO_RATES)[number]) => (!r.bars ? r.label : r.bars === 1 ? tl('1 bar') : tl('{n} bars', { n: r.bars }));

  /** One cycle of the wave (four for the random one) in a 28 × 14 box. */
  function draw(shape: LfoShape): string {
    const cycles = shape === 'random' ? 4 : 1;
    const n = 48;
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = Math.min(cycles - 1e-6, (i / n) * cycles);
      return `${i ? 'L' : 'M'}${(1 + (i / n) * 26).toFixed(1)} ${(7 - 5.5 * wave(shape, x % 1, 'icon', Math.floor(x))).toFixed(1)}`;
    }).join('');
  }
  const ICONS = LFO_SHAPES.map((s) => ({ ...s, path: draw(s.id) }));
</script>

<div class="lfos" role="group" aria-label={tl('Movement (LFO)')}>
  <span class="lbl">{tl('Movement (LFO)')} · {track.name}<Help article="lfo" text={tl('A slow wave turns a knob for you, in time with the beat. It moves while the music plays, and an export moves the same way.')} /></span>

  {#each track.lfos ?? [] as l (l.id)}
    <div class="card" class:off={!l.on}>
      <div class="head">
        <select aria-label={tl('What moves')} value={l.target} onchange={(e) => store.setLfo(index, l.id, { target: e.currentTarget.value })}>
          {#each targets as t}<option value={t.id}>{nameOf(t)}</option>{/each}
        </select>
        <button class="on" class:active={l.on} aria-pressed={l.on} aria-label={`${tl('Movement')}: ${l.on ? tl('turn off') : tl('turn on')}`} onclick={() => store.setLfo(index, l.id, { on: !l.on })}>{l.on ? 'On' : 'Off'}</button>
        <button class="danger" aria-label={tl('Delete {name}', { name: tl('Movement') })} onclick={() => { store.removeLfo(index, l.id); notifyUndo(tl('{name} removed', { name: tl('Movement') }), store); }}><Icon name="close" /></button>
      </div>
      <div class="seg" role="group" aria-label={tl('Wave')}>
        {#each ICONS as s}
          <button class:sel={l.shape === s.id} aria-pressed={l.shape === s.id} aria-label={tl(s.label)} title={tl(s.label)} onclick={() => store.setLfo(index, l.id, { shape: s.id })}>
            <svg viewBox="0 0 28 14" width="28" height="14" aria-hidden="true"><path d={s.path} /></svg>
          </button>
        {/each}
      </div>
      <label class="row">
        <span class="name">{tl('One cycle')}</span>
        <select value={l.rate} onchange={(e) => store.setLfo(index, l.id, { rate: +e.currentTarget.value })}>
          {#each LFO_RATES as r}<option value={r.steps}>{rateName(r)}</option>{/each}
        </select>
      </label>
      <label class="row three">
        <span class="name">{tl('Depth')}</span>
        <input type="range" min="0" max="1" step="0.01" data-reset="0.4" value={l.depth} aria-label={`${tl('Movement')}: ${tl('Depth')}`} oninput={(e) => store.setLfo(index, l.id, { depth: +e.currentTarget.value })} />
        <output>{Math.round(l.depth * 100)}%</output>
      </label>
    </div>
  {/each}

  <button class="add" disabled={!canAddLfo(track)} onclick={() => store.addLfo(index)}>{canAddLfo(track) ? tl('+ Movement') : tl('Two is the most a track can have')}</button>
</div>

<style>
  .lfos { display: flex; flex-direction: column; gap: 6px; }
  .lbl { display: flex; align-items: center; gap: 4px; font-size: var(--fs-body); color: var(--text-2); }
  .card { display: flex; flex-direction: column; gap: 4px; padding: 4px 8px 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .card.off svg, .card.off output { opacity: .5; }
  .head { display: flex; gap: 4px; }
  .head select { flex: 1; min-width: 0; }
  .head button { min-width: var(--ctl); padding: 0 2px; }
  select { min-height: var(--ctl); }
  .on.active { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .seg { display: flex; gap: 2px; }
  .seg button { flex: 1; min-width: 0; padding: 0; min-height: var(--ctl); display: grid; place-items: center; }
  .seg svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .row { display: grid; grid-template-columns: 6.5em 1fr; align-items: center; gap: 8px; min-height: var(--ctl); }
  .row.three { grid-template-columns: 6.5em 1fr 4.6em; }
  .name { font-size: var(--fs-body); color: var(--text-2); }
  output { font-size: var(--fs-body); text-align: right; font-variant-numeric: tabular-nums; }
  input[type='range'] { width: 100%; height: var(--ctl); margin: 0; accent-color: var(--accent); touch-action: pan-y; }
  .add { min-height: var(--ctl); }
</style>
