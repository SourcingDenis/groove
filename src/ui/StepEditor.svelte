<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { onMount, untrack } from 'svelte';
  import { CHORDS, chordNotes, diatonicTriad, inScale, isBlackKey, noteName, pitchClassName, SCALES, type ChordType } from '../notes';
  import { isPoly, MACROS, type Key, type Step, type StepCond, type StepLocks, type Track } from '../model';
  import { canSlide } from '../engine/sequencer';
  import Slider from './Slider.svelte';
  import { sheetOpened } from './sheets';

  interface Props {
    track: Track;
    musicKey: Key;
    stepIndex: number;
    step: Step;
    onPatch: (patch: Partial<Step>) => void;
    onNotes: (notes: number[]) => void;
    onLock: (key: keyof StepLocks, value: number | undefined) => void;
    onClear: () => void;
    onPreview: (notes: number[]) => void;
    onClose: () => void;
  }
  let { track, musicKey, stepIndex, step, onPatch, onNotes, onLock, onClear, onPreview, onClose }: Props = $props();

  const melodic = $derived(!['kick', 'snare', 'hat', 'sampler'].includes(track.kind));
  const poly = $derived(isPoly(track.kind));

  // octave being shown; starts at the step's own octave so you see what's there
  let octave = $state(2);
  onMount(() => {
    const first = step.notes[0];
    octave = first !== undefined ? Math.floor(first / 12) - 1 : track.kind === 'bass' ? 2 : 4;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('button')?.focus();
    const forget = sheetOpened(() => onClose());
    return () => { forget(); dialog?.close(); };
  });

  let dialog: HTMLDialogElement;
  const base = $derived((octave + 1) * 12);
  const has = (midi: number) => step.notes.includes(midi);

  function press(pc: number) {
    const midi = base + pc;
    let next: number[];
    if (poly) next = has(midi) ? step.notes.filter((n) => n !== midi) : [...step.notes, midi];
    else next = [midi];
    onNotes(next);
    if (next.length) onPreview(poly ? [midi] : next);
  }

  const locked = $derived(musicKey.scale !== 'chromatic');
  // keys outside the key are greyed and inert, unless the step already holds that note (so it can be removed)
  const allowed = (midi: number) => !locked || inScale(midi, musicKey) || has(midi);

  function triad() {
    const notes = diatonicTriad(step.notes[0] ?? base + musicKey.root, musicKey);
    onNotes(notes);
    onPreview(notes);
  }

  function chord(type: ChordType) {
    const root = step.notes[0] ?? base;
    const notes = chordNotes(root, type);
    onNotes(notes);
    onPreview(notes);
  }

  const CONDS: { id: StepCond; label: string }[] = [
    { id: 'always', label: 'Always' },
    { id: 'fill', label: 'FILL only' },
    { id: 'nofill', label: 'No FILL' },
    { id: 'first', label: 'First pass' },
    { id: 'notfirst', label: 'Not first' },
  ];
  const cond = $derived(step.cond ?? 'always');
  // a:b cycle — plays on pass a of every b passes through the loop
  const CYCLES = [2, 3, 4, 8];
  const every = $derived(step.every ?? null);

  // which sound locks make sense for this instrument
  interface LockDef { key: keyof StepLocks; label: string; min: number; max: number; step: number; base: number; fmt: (v: number) => string }
  const lockDefs = $derived.by((): LockDef[] => {
    const has = (k: string) => MACROS[track.kind].some((m) => m.key === k);
    const list: LockDef[] = [];
    if (has('tone')) list.push({ key: 'tone', label: tl('Brightness'), min: 0, max: 1, step: 0.01, base: track.params.tone, fmt: (v) => pct(v) });
    if (has('decay')) list.push({ key: 'decay', label: tl('Length'), min: 0, max: 1, step: 0.01, base: track.params.decay, fmt: (v) => pct(v) });
    if (has('tune')) list.push({ key: 'tune', label: tl('Tune'), min: -12, max: 12, step: 1, base: 0, fmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v)} st` });
    list.push({ key: 'sendA', label: tl('Delay level'), min: 0, max: 1, step: 0.01, base: track.sendA, fmt: (v) => pct(v) });
    list.push({ key: 'sendB', label: tl('Reverb level'), min: 0, max: 1, step: 0.01, base: track.sendB, fmt: (v) => pct(v) });
    return list;
  });
  const lockCount = $derived(Object.keys(step.locks ?? {}).length);
  // start open when the step already has locks; after that it's the user's
  let locksOpen = $state(untrack(() => Object.keys(step.locks ?? {}).length > 0));

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const nudgeFmt = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
</script>

<!-- the native dialog gives a focus trap, Escape, Android's Back and a backdrop -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog class="sheet" onclose={onClose} onclick={(e) => { if (e.target === dialog) onClose(); }} aria-label={tl('Step {n}, {name}', { n: stepIndex + 1, name: track.name })} bind:this={dialog}>
  <div class="in">
  <div class="top">
    <strong>{track.name} · {tl('step {n}', { n: stepIndex + 1 })}</strong>
    <button class:sel={step.on} onclick={() => onPatch({ on: !step.on })} aria-pressed={step.on}>{step.on ? tl('On') : tl('Off')}</button>
    <button onclick={onClose}>{tl('Done')}</button>
  </div>

  {#if melodic}
    <div class="oct">
      <button onclick={() => (octave = Math.max(0, octave - 1))} disabled={octave <= 0} aria-label={tl('Octave down')}>−</button>
      <span>{tl('Octave {n}', { n: octave })}</span>
      <button onclick={() => (octave = Math.min(7, octave + 1))} disabled={octave >= 7} aria-label={tl('Octave up')}>+</button>
      <span class="notes">{step.notes.length ? step.notes.map(noteName).join(' ') : tl('no note')}</span>
    </div>
    <div class="keys">
      {#each Array.from({ length: 12 }, (_, i) => i) as pc}
        <button class="key" class:black={isBlackKey(pc)} class:sel={has(base + pc)} class:tonic={locked && pc === musicKey.root} disabled={!allowed(base + pc)} onclick={() => press(pc)} aria-pressed={has(base + pc)}>
          {pitchClassName(pc)}
        </button>
      {/each}
    </div>
  {/if}

  {#if poly}
    <div class="chords">
      <span class="lbl">{tl('Chord')}</span>
      {#if locked}<button class="triad" onclick={triad} aria-label={tl('Triad of the scale {key} {scale}', { key: pitchClassName(musicKey.root), scale: tl(SCALES[musicKey.scale].label) })}>{tl('Scale')}</button>{/if}
      {#each Object.entries(CHORDS) as [id, c]}
        <button onclick={() => chord(id as ChordType)}>{c.label}</button>
      {/each}
    </div>
  {/if}

  <Slider label={tl('Volume')} value={step.vel} reset={0.9} min={0.05} max={1} step={0.01} format={pct} onChange={(v) => onPatch({ vel: v })} />
  <Slider label={tl('Probability')} value={step.prob} reset={1} min={0} max={1} step={0.05} format={pct} onChange={(v) => onPatch({ prob: v })} />
  <Slider label={tl('Nudge')} value={step.nudge} reset={0} min={-0.5} max={0.5} step={0.05} format={nudgeFmt} onChange={(v) => onPatch({ nudge: v })} />

  <div class="rat">
    <span class="lbl">{tl('Ratchet')}</span>
    {#each [1, 2, 3, 4] as n}
      <button class:sel={step.ratchet === n} onclick={() => onPatch({ ratchet: n })} aria-pressed={step.ratchet === n}>{n}×</button>
    {/each}
  </div>

  <div class="flags">
    {#if canSlide(track.kind)}
      <button class:sel={!!step.slide} aria-pressed={!!step.slide} onclick={() => onPatch({ slide: !step.slide })}>{tl('Slide')}</button>
    {/if}
    <button class:sel={!!step.accent} aria-pressed={!!step.accent} onclick={() => onPatch({ accent: !step.accent })}>{tl('Accent')}</button>
  </div>
  {#if canSlide(track.kind)}<Help text={tl('Slide: the note glides in from the previous one, with no new attack.')} />{/if}

  <div class="cond" role="group" aria-label={tl('When it plays')}>
    <span class="lbl">{tl('When it plays')}</span>
    {#each CONDS as c}
      <button class:sel={cond === c.id} aria-pressed={cond === c.id} onclick={() => onPatch({ cond: c.id })}>{tl(c.label)}</button>
    {/each}
  </div>
  <div class="cond" role="group" aria-label={tl('Cycle')}>
    <span class="lbl">{tl('Cycle: plays on one pass out of every N')}</span>
    <button class:sel={!every} aria-pressed={!every} onclick={() => onPatch({ every: undefined })}>{tl('Every pass')}</button>
    {#each CYCLES as b}
      <button class:sel={every?.[1] === b} aria-pressed={every?.[1] === b} onclick={() => onPatch({ every: [Math.min(every?.[0] ?? 1, b), b] })}>{tl('of {n}', { n: b })}</button>
    {/each}
  </div>
  {#if every}
    <div class="cond" role="group" aria-label={tl('Which pass')}>
      <span class="lbl">{tl('Which pass')}</span>
      {#each Array.from({ length: every[1] }, (_, k) => k + 1) as a}
        <button class:sel={every[0] === a} aria-pressed={every[0] === a} onclick={() => onPatch({ every: [a, every[1]] })}>{a}:{every[1]}</button>
      {/each}
    </div>
  {/if}

  <details class="locks" bind:open={locksOpen}>
    <summary>{tl('Sound on this step')}{lockCount ? ` · ${lockCount}` : ''}</summary>
    {#each lockDefs as d (d.key)}
      {@const v = step.locks?.[d.key]}
      <div class="lock" class:set={v !== undefined}>
        <Slider label={d.label} value={v ?? d.base} min={d.min} max={d.max} step={d.step} format={d.fmt} onChange={(x) => onLock(d.key, x)} />
        <button aria-label={tl('Reset: {name}', { name: d.label })} disabled={v === undefined} onclick={() => onLock(d.key, undefined)}><Icon name="reset" /></button>
      </div>
    {/each}
    <Help article="steps" text={tl('Moving a slider locks the value for this step only. ↺ goes back to the track’s sound.')} />
  </details>

  <button class="clear danger" onclick={() => { onClear(); onClose(); }}>{tl('Clear step')}</button>
  </div>
</dialog>

<style>
  .sheet::backdrop { background: var(--scrim); }
  .sheet {
    position: fixed; inset: auto 0 0; width: 100%; color: var(--text-1);
    max-width: 960px; margin: 0 auto; max-height: 85dvh; overflow: auto; padding: 0;
    background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel) var(--r-panel) 0 0;
  }
  /* the padding is inside, so a tap on the sheet's own edge is not taken for one on the backdrop */
  .in { padding: 10px 10px calc(10px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 6px; }
  .top { display: flex; align-items: center; gap: 6px; }
  .top strong { flex: 1; font-size: var(--fs-body); }
  .oct { display: flex; align-items: center; gap: 8px; }
  .oct span { font-size: var(--fs-body); }
  .notes { margin-left: auto; color: var(--accent); font-variant-numeric: tabular-nums; }
  .keys { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
  .key { min-width: 0; padding: 0; min-height: var(--ctl); }
  .key.black { background: var(--key-black); }
  .key:disabled { opacity: .3; }
  .key.tonic:not(.sel) { border-color: var(--accent); }
  .sel, .key.black.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .chords { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .chords .lbl { flex: 1 0 100%; font-size: var(--fs-body); color: var(--text-2); }
  .chords button { flex: 1; min-width: var(--ctl); padding: 0 6px; }
  .chords .triad { border-color: var(--accent); }
  @media (min-width: 480px) { .chords .lbl { flex: 1 0 auto; } }
  .rat { display: flex; align-items: center; gap: 6px; min-height: var(--ctl); }
  .rat .lbl { flex: 1; font-size: var(--fs-body); color: var(--text-2); }
  .clear { margin-top: 4px; }
  .flags { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 4px; }
  .cond { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .cond .lbl { flex: 1 0 100%; font-size: var(--fs-body); color: var(--text-2); }
  .cond button { flex: 1; min-width: 0; padding: 0 4px; font-size: var(--fs-body); }
  .locks { border-top: 1px solid var(--border); padding-top: 4px; }
  .locks summary { min-height: var(--ctl); display: flex; align-items: center; font-size: var(--fs-body); cursor: pointer; }
  .lock { display: grid; grid-template-columns: 1fr var(--ctl); gap: 4px; align-items: center; }
  .lock:not(.set) :global(output) { color: var(--text-2); }
  .lock.set :global(.name) { color: var(--accent); }
</style>
