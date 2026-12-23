<script lang="ts">
  import Help from './Help.svelte';
  import { showToast } from './toast.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import type { Midi, SyncMode } from '../live/midi';
  import { bindingOf, targetList } from '../live/midimap';
  import type { Project } from '../model';

  interface Props {
    midi: Midi;
    /** bumped whenever the MIDI state changes */
    version: number;
    project: Project;
  }
  let { midi, version, project }: Props = $props();
  function forget(id: string) {
    const before = [...midi.map];
    midi.forget(id);
    showToast({ message: tl('Knob binding removed'), undo: () => midi.restoreMap(before) });
  }

  // `version` is read so these re-render on every MIDI change (the Midi object is not reactive)
  const st = $derived.by(() => {
    void version;
    return { state: midi.state, inputs: [...midi.inputs], outputs: [...midi.outputs], sync: midi.sync, output: midi.output, learning: midi.learning, map: [...midi.map], last: midi.lastCC };
  });
  const targets = $derived(targetList(project));
  let showMap = $state(false);

  const SYNC: { id: SyncMode; label: string }[] = [
    { id: 'internal', label: 'Internal' },
    { id: 'send', label: 'Send clock' },
    { id: 'follow', label: 'Follow clock' },
  ];
  const label = (t: { what: string; track?: string }) =>
    t.track === undefined ? tl(t.what) : t.track === 'selected' ? tl('Selected track: {what}', { what: tl(t.what) }) : tl('{name}: {what}', { name: t.track, what: tl(t.what) });
  const knob = (target: string) => {
    const b = bindingOf(st.map, target);
    return b ? tl('CC {cc} · ch {ch}', { cc: b.cc, ch: b.channel }) : '—';
  };
  import Hint from './Hint.svelte';
</script>

<div class="card">
  <h3>{tl('MIDI')}<Help article="perform" /></h3>
  <Hint id="midi" text="Pick Learn, then move a knob on your controller to bind it to a control." />
  {#if st.state === 'on'}
    <p>{st.inputs.length ? tl('Connected: {names}', { names: st.inputs.join(', ') }) : tl('Access granted, but no device found — plug one in and it will appear.')}</p>
    <p>{tl('Notes play the track chosen in Live → Play; channel 10 plays drums (36 kick, 38 snare, 42 hat). ● REC records them.')}</p>

    <h4>{tl('Tempo sync')}</h4>
    <div class="seg" role="group" aria-label={tl('Tempo sync')}>
      {#each SYNC as m (m.id)}
        <button class:sel={st.sync === m.id} aria-pressed={st.sync === m.id} onclick={() => midi.setSync(m.id)}>{tl(m.label)}</button>
      {/each}
    </div>
    {#if st.sync === 'send'}
      {#if st.outputs.length}
        <label class="out">{tl('Output')}
          <select value={st.output ?? ''} onchange={(e) => midi.setOutput(e.currentTarget.value || null)}>
            <option value="">{tl('First available')}</option>
            {#each st.outputs as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
          </select>
        </label>
        <p>{tl('Groove sends start, stop and 24 clock pulses per beat: drum machines and synths follow its tempo.')}</p>
      {:else}
        <p>{tl('No MIDI output found.')}</p>
      {/if}
    {:else if st.sync === 'follow'}
      <p>{tl('Start, stop and tempo come from the other device. Tap Play here once first, so the browser lets Groove make sound.')}</p>
    {/if}

    <h4>{tl('Knobs and faders')}</h4>
    <p>{tl('Tap Learn, then move a knob on your controller. Moves are recorded as automation while ● REC is on.')}</p>
    {#if st.learning}<p class="learn" role="status">{tl('Move a knob for: {what}', { what: label(targets.find((t) => t.id === st.learning) ?? { what: st.learning }) })}</p>{/if}
    {#if st.last}<p class="dim">{tl('Last knob: {cc}', { cc: st.last })}</p>{/if}
    <button class="toggle" aria-expanded={showMap} onclick={() => (showMap = !showMap)}>{showMap ? tl('Hide mappings') : tl('Show mappings ({n})', { n: st.map.length })}</button>
    {#if showMap}
      <ul class="map">
        {#each targets as t (t.id)}
          <li>
            <span class="what">{label(t)}</span>
            <span class="cc">{knob(t.id)}</span>
            <button class:on={st.learning === t.id} aria-pressed={st.learning === t.id} onclick={() => midi.startLearn(t.id)}>{st.learning === t.id ? tl('Waiting…') : tl('Learn')}</button>
            <button class="ic danger" aria-label={tl('Forget the knob for {what}', { what: label(t) })} disabled={!bindingOf(st.map, t.id)} onclick={() => forget(t.id)}><Icon name="close" /></button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p>{st.state === 'denied' ? tl('The browser did not allow MIDI access.') : tl('Play from a USB or Bluetooth keyboard, map knobs, sync the tempo with other gear.')}</p>
    <button onclick={() => void midi.connect()}>{tl('Connect MIDI')}</button>
  {/if}
</div>

<style>
  .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
  h3 { display: flex; align-items: center; gap: 4px; margin: 0; font-size: var(--fs-body); }
  h4 { margin: 4px 0 0; font-size: var(--fs-body); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .seg { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg button { flex: 1; min-width: 96px; }
  .seg .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .out { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); }
  select { min-height: var(--ctl); flex: 1; font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .learn { color: var(--on); }
  .dim { font-size: var(--fs-label); }
  .toggle { align-self: flex-start; }
  .map { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .map li { display: grid; grid-template-columns: 1fr auto auto var(--ctl); gap: 6px; align-items: center; font-size: var(--fs-body); }
  .what { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cc { color: var(--text-2); font-variant-numeric: tabular-nums; font-size: var(--fs-label); }
  button:disabled { opacity: 0.4; }
</style>
