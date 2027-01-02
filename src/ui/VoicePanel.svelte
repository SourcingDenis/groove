<script lang="ts">
  import { untrack } from 'svelte';
  import { beatTracks, kitParts } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { micLevel } from './sign';
  import Sign from './Sign.svelte';
  import { tl } from '../i18n.svelte';
  import { noteName } from '../notes';
  import { recordTake } from '../lab/capture';
  import { MicError, micSays } from '../engine/mic';
  import { beatboxPhrase, humDrumsPhrase, humPhrase, RANGE, type DrumHit, type NoteHit } from '../lab/phrase';
  import { isMelodic, type Project } from '../model';
  import type { Store } from '../store/store';

  interface Props {
    project: Project;
    store: Store;
    selected: number;
    playing: boolean;
  }
  let { project, store, selected, playing }: Props = $props();

  type Mode = 'beat' | 'hum' | 'drumhum';
  /** a drum takes a beat, a melodic track a tune */
  const modes = $derived<{ id: Mode; label: string }[]>(isMelodic(project.tracks[selected].kind) ? [{ id: 'hum', label: 'Hum' }] : [{ id: 'beat', label: 'Beatbox' }, { id: 'drumhum', label: 'Hum → drums' }]);
  let mode = $state<Mode>(untrack(() => modes[0].id));
  let bars = $state(1);
  let phase = $state<'idle' | 'count' | 'rec' | 'done'>('idle');
  let beatNo = $state(0);
  /** clicks heard so far: none while the browser asks about the microphone */
  let clicks = $state(0);
  let level = $state(0);
  let error = $state('');
  let drums = $state<DrumHit[]>([]);
  let melody = $state<NoteHit[]>([]);
  let offsetMs = $state(0);
  let abort: AbortController | null = null;

  const track = $derived(project.tracks[selected]);
  // beatbox and hum-to-drums both end up as drum steps
  const drumMode = $derived(mode !== 'hum');
  const humOk = $derived(isMelodic(track.kind));
  const DRUMS = ['kick', 'snare', 'hat'] as const;
  const trackOf = (kind: 'kick' | 'snare' | 'hat') => kitParts(project.tracks)[kind === 'hat' ? 'closed' : kind] ?? -1;

  async function record() {
    error = '';
    if (mode === 'hum' && !humOk) { error = tl('Hum needs a bass, lead, chord or bell track selected.'); return; }
    phase = 'count';
    beatNo = 1;
    clicks = 0;
    level = 0;
    abort = new AbortController();
    try {
      const take = await recordTake(project.bpm, bars, (n, countIn) => { beatNo = n; clicks++; phase = countIn ? 'count' : 'rec'; }, abort.signal, (peak) => (level = micLevel(peak)));
      if (drumMode) {
        const r = mode === 'beat' ? beatboxPhrase(take.samples, take.sr, project.bpm, bars) : humDrumsPhrase(take.samples, take.sr, project.bpm, bars);
        drums = r.hits;
        melody = [];
        offsetMs = Math.round(r.offset * 1000);
        phase = r.hits.length ? 'done' : 'idle';
        if (!r.hits.length) error = tl('Nothing was heard. Try again, a little louder.');
      } else {
        const r = humPhrase(take.samples, take.sr, project.bpm, bars, project.key, RANGE[track.kind] ?? [48, 76]);
        melody = r.notes;
        drums = [];
        offsetMs = Math.round(r.offset * 1000);
        phase = r.notes.length ? 'done' : 'idle';
        if (!r.notes.length) error = tl('Nothing was heard. Try again, a little louder.');
      }
    } catch (e) {
      phase = 'idle';
      const msg = (e as Error).message;
      if (e instanceof MicError) error = tl(micSays(e));
      else if (msg !== 'aborted') { console.warn('voice take failed', e); error = tl('Recording failed: {why}', { why: String((e as Error).message) }); }
    }
  }

  // the other kind of track was chosen: the take was not meant for it
  $effect.pre(() => {
    if (modes.some((m) => m.id === mode)) return;
    untrack(() => { stop(); discard(); });
    mode = modes[0].id;
  });

  function stop() { abort?.abort(); }

  function apply() {
    if (drumMode) {
      const writes = DRUMS.map((d) => ({ track: trackOf(d), hits: drums.filter((h) => h.drum === d).map((h) => ({ step: h.step, notes: [], vel: h.vel })) }))
        .filter((w) => w.track >= 0);
      // the beat that was there goes with all its drums: an open hat left ringing would play against the new one
      const used = writes.map((w) => w.track);
      store.setPhrase(project.current, bars, writes, beatTracks(project.tracks).filter((t) => !used.includes(t)));
    } else {
      store.setPhrase(project.current, bars, [{ track: selected, hits: melody.map((n) => ({ step: n.step, notes: [n.midi], vel: n.vel, len: n.len })) }]);
    }
    phase = 'idle';
    drums = [];
    melody = [];
  }

  function discard() { phase = 'idle'; drums = []; melody = []; }

  const cells = $derived(bars * 16);
  const rowOf = (d: string) => Array.from({ length: cells }, (_, i) => drums.some((h) => h.drum === d && h.step === i));
  const melodyRow = $derived(Array.from({ length: cells }, (_, i) => melody.some((n) => n.step === i)));
</script>

<div class="voice">
  <Help article="voice" text={tl('Use headphones: the click would otherwise get into the microphone. Beatbox: “boom” for kick, “pff” for snare, “tss” for hat. Hum: one note at a time.')} />

  {#if modes.length > 1}
    <div class="seg" role="group" aria-label={tl('Voice')}>
      {#each modes as m (m.id)}
        <button class:sel={mode === m.id} aria-pressed={mode === m.id} disabled={phase === 'count' || phase === 'rec'} onclick={() => (mode = m.id)}>{tl(m.label)}</button>
      {/each}
    </div>
  {/if}
  {#if mode === 'drumhum'}<Help text={tl('Hum any tune: its rhythm becomes the beat. Low notes turn into kicks, middle ones into snares, high ones into hats; louder notes hit harder.')} />{/if}
  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each [1, 2, 4] as n}
      <button class:sel={bars === n} aria-pressed={bars === n} disabled={phase === 'count' || phase === 'rec'} onclick={() => (bars = n)}>{n === 1 ? tl('1 bar') : tl('{n} bars', { n })}</button>
    {/each}
  </div>

  {#if phase === 'count' || phase === 'rec'}
    <button class="rec on" onclick={stop}><Icon name="stop" /> {phase === 'count' ? tl('Count-in… {n}', { n: beatNo }) : tl('Recording… bar beat {n}', { n: beatNo })} · {tl('Stop')}</button>
    <div class="shown">{#if phase === 'count'}<Sign name="metronome" at={clicks} beat={60 / project.bpm} size={64} />{:else}<Sign name="mic" at={level} size={64} />{/if}</div>
  {:else}
    <button class="rec" disabled={playing} onclick={record}><Icon name="record" /> {tl('Record')}</button>
    {#if playing}<p class="hint">{tl('Stop playback first.')}</p>{/if}
  {/if}

  {#if error}<p class="err" role="alert">{error}</p>{/if}

  {#if phase === 'done'}
    <p class="hint">{drumMode ? tl('Found {n} hits. Shifted {ms} ms to fit the grid.', { n: drums.length, ms: offsetMs }) : tl('Found {n} notes. Shifted {ms} ms to fit the grid.', { n: melody.length, ms: offsetMs })}</p>
    {#if drumMode}
      {#each DRUMS as d}
        <div class="row" aria-label={d}>
          <span class="nm">{d}</span>
          <span class="cells">{#each rowOf(d) as on}<i class:on></i>{/each}</span>
        </div>
      {/each}
    {:else}
      <div class="row">
        <span class="nm">{track.name}</span>
        <span class="cells">{#each melodyRow as on}<i class:on></i>{/each}</span>
      </div>
      <p class="hint">{melody.map((n) => noteName(n.midi)).join(' ')}</p>
    {/if}
    <Help text={tl('Replaces what these tracks hold in the current scene (undo brings it back).')} />
    <div class="two">
      <button class="primary" onclick={apply}>{tl('Put in scene')}</button>
      <button onclick={discard}>{tl('Discard')}</button>
    </div>
  {/if}
</div>

<style>
  .voice { display: flex; flex-direction: column; gap: 6px; }
  .err { color: var(--on); }
  .shown { display: grid; place-items: center; padding: var(--s-3) 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .rec { color: var(--record); }
  .rec.on { background: var(--record); color: var(--on-record); }
  .row { display: grid; grid-template-columns: 52px 1fr; gap: 6px; align-items: center; font-size: var(--fs-label); }
  .nm { color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cells { display: flex; gap: 1px; height: 16px; }
  .cells i { flex: 1; background: var(--surface-2); border-radius: 1px; }
  .cells i.on { background: var(--on); }
</style>
