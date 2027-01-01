<script lang="ts">
  /** The EQ of one track over the mixer, with the other tracks one press away. The device is added when something is first moved. */
  import { canAddDevice, defaultDevice } from '../devices';
  import type { Engine } from '../engine/engine';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { trackColor } from './color';
  import EqPanel from './EqPanel.svelte';
  import Help from './Help.svelte';
  import Sheet from './Sheet.svelte';
  import { notify } from './toast.svelte';

  interface Props { project: Project; store: Store; engine: Engine; track: number; onTrack: (track: number) => void; onClose: () => void }
  let { project, store, engine, track, onTrack, onClose }: Props = $props();

  const FLAT = defaultDevice('eq8', 'flat').params;
  const t = $derived(project.tracks[track]);
  const device = $derived(t.devices.find((d) => d.kind === 'eq8'));

  function set(values: Record<string, number>) {
    const id = device?.id ?? store.addDevice(track, 'eq8');
    if (id) store.setDeviceParams(track, id, values);
    else full();
  }
  function toggle() {
    if (device) store.toggleDevice(track, device.id);
    else if (!canAddDevice(t.devices)) full();
    else store.addDevice(track, 'eq8');
  }
  let row: HTMLDivElement;
  $effect(() => { row.children[track]?.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  const full = () => notify(tl('This track already has all the effects it can hold. Remove one to add an EQ.'));
</script>

<Sheet title={`EQ · ${tl(t.name)}`} {onClose}>
  <div class="eqs" style:--c={trackColor(t)}>
    <div class="tracks" bind:this={row} role="group" aria-label={tl('Tracks')}>
      {#each project.tracks as x, i}
        <button class:sel={i === track} aria-pressed={i === track} style:--c={trackColor(x)} onclick={() => onTrack(i)}>{tl(x.name)}</button>
      {/each}
    </div>
    <!-- not by the device: the first move of a handle adds it, and that drag must go on -->
    {#key track}
      <EqPanel {engine} {track} id={device?.id ?? null} params={device?.params ?? FLAT} on={device?.on ?? true} onSet={set} />
    {/key}
    <div class="foot">
      <button class="power" class:on={device?.on} aria-pressed={!!device?.on} onclick={toggle}>{device?.on ? tl('EQ is on') : tl('EQ is off')}</button>
      <Help article="effects" />
    </div>
  </div>
</Sheet>

<style>
  .eqs { display: flex; flex-direction: column; gap: 8px; }
  .tracks { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: thin; }
  .tracks button { flex: 1 0 auto; padding: 0 10px; color: var(--c); }
  .tracks .sel { background: var(--c); color: var(--on-track); font-weight: 600; }
  .foot { display: flex; align-items: center; justify-content: space-between; }
  .power { padding: 0 12px; }
  .power.on { background: var(--on); color: var(--on-text); }
</style>
