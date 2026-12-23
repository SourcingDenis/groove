<script lang="ts">
  import Help from './Help.svelte';
  import { notifyUndo } from './toast.svelte';
  import Icon from './Icon.svelte';
  import SpectralPad from './SpectralPad.svelte';
  import { tl } from '../i18n.svelte';
  import { canAddDevice, DEVICE_DEFS, defOf, formatParam, fromSlider, toSlider } from '../devices';
  import type { DeviceKind, Track } from '../model';
  import type { Store } from '../store/store';

  interface Props {
    track: Track;
    index: number;
    store: Store;
  }
  let { track, index, store }: Props = $props();

  /** devices with a colour × amount pad: the two parameters it moves */
  const PADS: Partial<Record<DeviceKind, [string, string]>> = { delay: ['color', 'focus'], reverb: ['bloom', 'bloomAmt'] };

  let open = $state<string | null>(null);
  let adding = $state(false);

  function add(kind: DeviceKind) {
    const id = store.addDevice(index, kind);
    if (id) open = id;
    adding = false;
  }
</script>

<div class="chain" data-tour="devices" aria-label={tl('Device chain: {name}', { name: track.name })}>
  <span class="lbl">{tl('Devices')} · {track.name}<Help article="effects" /></span>
  <p class="flow">{tl('Instrument')}{#each track.devices as d}<i><Icon name="arrow-right" size={12} /></i>{defOf(d.kind).name}{/each}<i><Icon name="arrow-right" size={12} /></i>{tl('Mixer')}</p>

  {#each track.devices as d, k (d.id)}
    {@const def = defOf(d.kind)}
    <div class="card" class:off={!d.on}>
      <div class="head">
        <button class="title" aria-expanded={open === d.id} onclick={() => (open = open === d.id ? null : d.id)}>
          <span class="caret"><Icon name={open === d.id ? 'caret-down' : 'caret-right'} /></span>{def.name}
        </button>
        <button class="on" class:active={d.on} aria-pressed={d.on} aria-label={`${def.name}: ${d.on ? tl('turn off') : tl('turn on')}`} onclick={() => store.toggleDevice(index, d.id)}>{d.on ? 'On' : 'Off'}</button>
        <button aria-label={`${def.name}: ${tl('earlier')}`} disabled={k === 0} onclick={() => store.moveDevice(index, d.id, -1)}><Icon name="up" /></button>
        <button aria-label={`${def.name}: ${tl('later')}`} disabled={k === track.devices.length - 1} onclick={() => store.moveDevice(index, d.id, 1)}><Icon name="down" /></button>
        <button class="danger" aria-label={tl('Delete {name}', { name: def.name })} onclick={() => { store.removeDevice(index, d.id); notifyUndo(tl('{name} removed', { name: def.name }), store); }}><Icon name="close" /></button>
      </div>
      {#if open === d.id}
        <div class="body">
          {#if PADS[d.kind]}
            {@const [kx, ky] = PADS[d.kind]!}
            {@const px = def.params.find((q) => q.key === kx)!}
            {@const py = def.params.find((q) => q.key === ky)!}
            <SpectralPad
              x={px} y={py} xv={d.params[kx]} yv={d.params[ky]}
              onChange={(a, b) => { store.setDeviceParam(index, d.id, kx, a); store.setDeviceParam(index, d.id, ky, b); }}
            />
          {/if}
          {#each def.params as p}
            {#if p.options}
              <div class="opt" role="group" aria-label={tl(p.label)}>
                <span class="name">{tl(p.label)}</span>
                <div class="seg" class:many={p.options.length === 4}>
                  {#each p.options as o, n}
                    <button class:sel={Math.round(d.params[p.key]) === n} aria-pressed={Math.round(d.params[p.key]) === n} onclick={() => store.setDeviceParam(index, d.id, p.key, n)}>{tl(o)}</button>
                  {/each}
                </div>
              </div>
            {:else}
              <label class="row">
                <span class="name">{tl(p.label)}</span>
                <input
                  type="range" min="0" max="1" step="0.001"
                  data-reset={toSlider(p, p.def)}
                  value={toSlider(p, d.params[p.key])}
                  aria-label={`${def.name} ${tl(p.label)}`}
                  oninput={(e) => store.setDeviceParam(index, d.id, p.key, fromSlider(p, +e.currentTarget.value))}
                />
                <output>{formatParam(p, d.params[p.key])}</output>
              </label>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  {/each}

  {#if adding}
    <div class="kinds" role="group" aria-label={tl('New device')}>
      {#each DEVICE_DEFS as def}
        <button onclick={() => add(def.kind)}>{def.name}</button>
      {/each}
    </div>
  {/if}
  <button class="add" disabled={!canAddDevice(track.devices)} aria-expanded={adding} onclick={() => (adding = !adding)}>
    {canAddDevice(track.devices) ? (adding ? tl('Cancel') : tl('+ Device')) : tl('Chain is full')}
  </button>
</div>

<style>
  .chain { display: flex; flex-direction: column; gap: 6px; }
  .lbl { display: flex; align-items: center; gap: 4px; font-size: var(--fs-body); color: var(--text-2); }
  .flow { margin: 0; font-size: var(--fs-label); color: var(--text-2); line-height: 1.5; overflow-wrap: anywhere; }
  .flow i { font-style: normal; margin: 0 4px; }
  .card { background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .card.off .title { color: var(--text-2); }
  .head { display: flex; gap: 2px; padding: 2px; }
  .head button { min-width: var(--ctl); padding: 0 2px; }
  .title { flex: 1; min-width: 0; text-align: left; padding: 0 8px; display: flex; align-items: center; gap: 6px; background: transparent; border-color: transparent; font-size: var(--fs-body); }
  .caret { color: var(--text-2); }
  .on.active { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .body { display: flex; flex-direction: column; gap: 2px; padding: 4px 8px 8px; }
  .row { display: grid; grid-template-columns: 6.5em 1fr 4.6em; align-items: center; gap: 8px; min-height: var(--ctl); }
  .name { font-size: var(--fs-body); color: var(--text-2); }
  output { font-size: var(--fs-body); text-align: right; font-variant-numeric: tabular-nums; }
  input[type='range'] { width: 100%; height: var(--ctl); margin: 0; accent-color: var(--accent); touch-action: pan-y; }
  .opt { display: grid; grid-template-columns: 6.5em 1fr; align-items: center; gap: 8px; min-height: var(--ctl); }
  .seg { display: flex; gap: 2px; }
  /* four words do not fit side by side in a narrow panel */
  .seg.many { display: grid; grid-template-columns: 1fr 1fr; }
  .seg button { flex: 1; min-width: 0; padding: 0; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 4px; }
  .add { min-height: var(--ctl); }
</style>
