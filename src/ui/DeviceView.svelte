<script lang="ts">
  import Help from './Help.svelte';
  import { notifyUndo } from './toast.svelte';
  import Icon from './Icon.svelte';
  import EqPanel from './EqPanel.svelte';
  import ShaperPanel from './ShaperPanel.svelte';
  import SqueezePanel from './SqueezePanel.svelte';
  import SpectralPad from './SpectralPad.svelte';
  import { tl } from '../i18n.svelte';
  import { canAddDevice, DEVICE_DEFS, defOf, formatParam, fromSlider, toSlider } from '../devices';
  import { HEAT_PRESETS, heatGain, heatPicture, HEATS, WARMTHS } from '../heat';
  import { CLEAN_ONLY, SQUEEZE_PRESETS } from '../squeeze';
  import { SPACE_PRESETS } from '../space';
  import type { Device, DeviceKind, Track } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';

  interface Props {
    track: Track;
    index: number;
    store: Store;
    engine: Engine;
    /** of all tracks: a compressor can listen to another one */
    names: string[];
  }
  let { track, index, store, engine, names }: Props = $props();

  /** devices with a colour × amount pad: the two parameters it moves */
  const PADS: Partial<Record<DeviceKind, [string, string]>> = { delay: ['color', 'focus'], reverb: ['bloom', 'bloomAmt'], space: ['size', 'decay'] };

  /** ready settings, and the one parameter they leave alone */
  const READY: Partial<Record<DeviceKind, { list: { id: string; label: string; set: Record<string, number> }[]; keep: string }>> = {
    space: { list: SPACE_PRESETS, keep: 'mix' }, heat: { list: HEAT_PRESETS, keep: 'out' }, comp: { list: SQUEEZE_PRESETS, keep: 'key' },
  };
  const whole = (kind: DeviceKind, set: Record<string, number>, keep: string) =>
    Object.fromEntries(defOf(kind).params.filter((p) => p.key !== keep).map((p) => [p.key, set[p.key] ?? p.def]));
  /** the classic compressor has fewer knobs */
  const shown = (d: Device) => defOf(d.kind).params.filter((p) => d.kind !== 'comp' || d.params.type >= 0.5 || !CLEAN_ONLY.includes(p.key));
  const isSet = (d: Device, set: Record<string, number>) => Object.entries(set).every(([k, v]) => Math.abs(d.params[k] - v) < 1e-6);

  /** what a drive does to one cycle of a loud tone; the classic saturator draws its own curve in the engine and shows none */
  function picture(d: Device): string {
    const p = d.params;
    const pts = d.kind === 'heat' ? heatPicture(HEATS[Math.round(p.style)], heatGain(p.drive, p.push >= 0.5))
      : d.kind === 'sat' && p.type >= 0.5 ? heatPicture(WARMTHS[Math.round(p.type) - 1], heatGain(p.drive, false, 24)) : [];
    return pts.map((y, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 200).toFixed(1)} ${(24 - y * 21).toFixed(1)}`).join('');
  }
  const SINE = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${i * 5} ${(24 - Math.sin((i / 20) * Math.PI) * 21).toFixed(1)}`).join('');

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
      {#if open === d.id && d.kind === 'eq8'}
        <div class="body"><EqPanel {engine} track={index} id={d.id} params={d.params} on={d.on} onSet={(set) => store.setDeviceParams(index, d.id, set)} /></div>
      {:else if open === d.id && d.kind === 'shaper'}
        <div class="body"><ShaperPanel {engine} {store} track={index} device={d} /></div>
      {:else if open === d.id}
        <div class="body">
          {#if READY[d.kind]}
            {@const { list, keep } = READY[d.kind]!}
            <div class="kinds" role="group" aria-label={tl('Presets')}>
              {#each list as x (x.id)}
                {@const all = whole(d.kind, x.set, keep)}
                <button class:sel={isSet(d, all)} aria-pressed={isSet(d, all)} onclick={() => store.setDeviceParams(index, d.id, all)}>{tl(x.label)}</button>
              {/each}
            </div>
          {/if}
          {#if d.kind === 'comp' && d.params.type >= 0.5}
            <SqueezePanel {engine} track={index} id={d.id} params={d.params} on={d.on} onSet={(set) => store.setDeviceParams(index, d.id, set)} />
          {/if}
          {#if PADS[d.kind]}
            {@const [kx, ky] = PADS[d.kind]!}
            {@const px = def.params.find((q) => q.key === kx)!}
            {@const py = def.params.find((q) => q.key === ky)!}
            <SpectralPad
              x={px} y={py} xv={d.params[kx]} yv={d.params[ky]}
              onChange={(a, b) => store.setDeviceParams(index, d.id, { [kx]: a, [ky]: b })}
            />
          {/if}
          {#if picture(d)}
            <svg class="bent" viewBox="0 0 200 48" preserveAspectRatio="none" role="img" aria-label={tl('One cycle of a tone after the drive')}><path class="was" d={SINE} /><path d={picture(d)} /></svg>
          {/if}
          {#each shown(d) as p (p.key)}
            {#if p.track}
              <label class="opt">
                <span class="name">{tl(p.label)}</span>
                <select value={d.params[p.key] - 1 === index || d.params[p.key] > names.length ? 0 : d.params[p.key]} onchange={(e) => store.setDeviceParam(index, d.id, p.key, +e.currentTarget.value)}>
                  <option value={0}>{tl('Itself')}</option>
                  {#each names as name, n}{#if n !== index}<option value={n + 1}>{tl(name)}</option>{/if}{/each}
                </select>
              </label>
            {:else if p.options}
              <div class="opt" role="group" aria-label={tl(p.label)}>
                <span class="name">{tl(p.label)}</span>
                <div class="seg" class:many={p.options.length === 4} class:three={p.options.length === 5}>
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
  .card { background: var(--surface-2); --key: var(--surface-3); border-radius: var(--r-ctl); }
  .card.off .title { color: var(--text-2); }
  .head { display: flex; gap: 2px; padding: 2px; }
  .head button { padding: 0 2px; }
  .title { flex: 1; min-width: 0; text-align: left; padding: 0 8px; display: flex; align-items: center; gap: 6px; background: transparent; }
  .caret { color: var(--text-2); }
  .on.active { background: var(--on); color: var(--on-text); }
  .body { display: flex; flex-direction: column; gap: 2px; padding: 4px 8px 8px; }
  .row { display: grid; grid-template-columns: 6.5em 1fr 4.6em; align-items: center; gap: 8px; min-height: var(--ctl); }
  .name { font-size: var(--fs-body); color: var(--text-2); }
  output { text-align: right; }
  .opt { display: grid; grid-template-columns: 6.5em 1fr; align-items: center; gap: 8px; min-height: var(--ctl); }
  /* four words do not fit side by side in a narrow panel */
  .seg.many { display: grid; grid-template-columns: 1fr 1fr; }
  .seg.three { display: grid; grid-template-columns: repeat(3, 1fr); }
  .seg.three button { font-size: var(--fs-label); }
  .bent { width: 100%; height: 64px; background: var(--surface-1); border-radius: var(--r-ctl); }
  .bent path { fill: none; stroke: var(--c, var(--text-1)); stroke-width: 2; vector-effect: non-scaling-stroke; }
  .bent .was { stroke: var(--text-2); stroke-width: 1; stroke-dasharray: 3 3; opacity: .6; }
  .seg button { padding: 0; }
  .kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 4px; }
</style>
