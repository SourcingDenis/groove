<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { isMelodic, type Project } from '../model';
  import { isBlackKey, noteName, pitchClassName, SCALES } from '../notes';
  import type { Performer } from '../live/perform';

  interface Props {
    project: Project;
    performer: Performer;
    /** which surface: -1 = one pad per track, otherwise a melodic or sampler track */
    target: number;
    onTarget: (t: number) => void;
    octave: number;
    onOctave: (o: number) => void;
    /** phone: the instruments in one row that scrolls, so the pads start higher */
    compact?: boolean;
  }
  let { project, performer, target, onTarget, octave, onOctave, compact = false }: Props = $props();

  const playable = $derived(project.tracks.map((t, i) => ({ t, i })).filter(({ t }) => isMelodic(t.kind) || t.kind === 'sampler'));
  const track = $derived(target >= 0 ? project.tracks[target] : null);
  const locked = $derived(project.key.scale !== 'chromatic');

  interface Pad { id: string; label: string; sub?: string; notes: number[]; track: number; black?: boolean; tonic?: boolean }
  const pads = $derived.by((): Pad[] => {
    if (!track) return project.tracks.map((t, i) => ({ id: `t${i}`, label: t.name, notes: performer.defaultNotes(i), track: i }));
    if (track.kind === 'sampler') {
      return Array.from({ length: Math.max(1, track.slices) }, (_, k) => ({ id: `s${k}`, label: String(k + 1), notes: [k], track: target }));
    }
    const base = (octave + 1) * 12;
    if (!locked) {
      return Array.from({ length: 12 }, (_, pc) => ({ id: `n${pc}`, label: pitchClassName(pc), notes: [base + pc], track: target, black: isBlackKey(pc) }));
    }
    // in a key: two octaves of the key's notes from the tonic, plus the tonic on top
    const steps = SCALES[project.key.scale].steps;
    const root = base + project.key.root;
    const notes = [...[0, 12].flatMap((o) => steps.map((s) => root + o + s)), root + 24];
    return notes.map((n) => ({ id: `k${n}`, label: noteName(n), notes: [n], track: target, tonic: (n - root) % 12 === 0 }));
  });

  // the instruments on screen are made ready before the first touch
  const onScreen = $derived((target < 0 ? project.tracks.map((_, i) => i) : [target]).join());
  $effect(() => {
    performer.expect(onScreen.split(',').map(Number));
    return () => performer.expect([]);
  });

  // pads light up while a finger is on them; several fingers at once are fine
  let down = $state<Record<string, number>>({});
  function press(e: PointerEvent, pad: Pad) {
    e.preventDefault();
    lift(e.pointerId);
    fingers.set(e.pointerId, pad.id);
    down[pad.id] = (down[pad.id] ?? 0) + 1;
    performer.down(`ptr:${e.pointerId}`, pad.track, pad.notes);
  }
  // by finger, not by pad: the pad may be gone (another octave or instrument) before the finger lifts
  const fingers = new Map<number, string>();
  function lift(pointer: number) {
    const id = fingers.get(pointer);
    if (id === undefined) return;
    fingers.delete(pointer);
    if (down[id]) down[id]--;
    performer.up(`ptr:${pointer}`);
  }
  onDestroy(() => performer.upAll('ptr:'));
  // keyboard / switch access: a click with no pointer
  function click(e: MouseEvent, pad: Pad) {
    if (e.detail === 0) performer.hit(pad.track, pad.notes);
  }
</script>

<svelte:window onpointerup={(e) => lift(e.pointerId)} onpointercancel={(e) => lift(e.pointerId)} />

<div class="surface" class:compact>
  <div class="targets" role="tablist" aria-label={tl('What to play')}>
    <button role="tab" class:sel={target < 0} aria-selected={target < 0} onclick={() => onTarget(-1)}>{tl('Pads')}</button>
    {#each playable as { t, i } (i)}
      <button role="tab" class:sel={target === i} aria-selected={target === i} onclick={() => onTarget(i)}>{t.name}</button>
    {/each}
  </div>

  {#if track && track.kind !== 'sampler'}
    <div class="oct">
      <button onclick={() => onOctave(Math.max(0, octave - 1))} disabled={octave <= 0} aria-label={tl('Octave down')}>−</button>
      <span>{tl('Octave {n}', { n: octave })}{locked ? ` · ${pitchClassName(project.key.root)} ${tl(SCALES[project.key.scale].label)}` : ''}</span>
      <button onclick={() => onOctave(Math.min(7, octave + 1))} disabled={octave >= 7} aria-label={tl('Octave up')}>+</button>
    </div>
  {/if}

  <div class="pads" class:keys={!!track && track.kind !== 'sampler' && !locked} class:slices={track?.kind === 'sampler'}>
    {#each pads as pad (pad.id)}
      <button
        class="pad"
        class:black={pad.black}
        class:tonic={pad.tonic}
        class:down={(down[pad.id] ?? 0) > 0}
        onpointerdown={(e) => press(e, pad)}
        onpointerleave={(e) => lift(e.pointerId)}
        onclick={(e) => click(e, pad)}
        oncontextmenu={(e) => e.preventDefault()}
      >{pad.label}</button>
    {/each}
  </div>
  {#if track?.kind === 'sampler' && !track.sample}
    <p class="hint">{tl('Track “{name}” has no sample yet — load one on the Sound tab.', { name: track.name })}</p>
  {/if}
</div>

<style>
  .surface { display: flex; flex-direction: column; gap: 6px; }
  .targets { display: flex; flex-wrap: wrap; gap: 4px; }
  .targets button { flex: 1; min-width: 64px; font-size: var(--fs-body); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .compact .targets { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .compact .targets::-webkit-scrollbar { display: none; }
  .compact .targets button { flex: 1 0 auto; }
  @media (max-width: 359px) { .compact .pads:not(.keys):not(.slices) { grid-template-columns: repeat(auto-fill, minmax(50px, 1fr)); } }
  /* sideways: the octave beside the instruments and lower pads, so two rows of keys show at once */
  @media (orientation: landscape) and (max-height: 500px) {
    .compact { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
    .compact .pads, .compact .hint { grid-column: 1 / -1; }
    .compact .oct { min-width: 210px; }
    .compact .pads:not(.slices) { grid-template-columns: repeat(8, minmax(0, 1fr)); }
    .compact .pad { min-height: 48px; }
  }
  .oct { display: flex; align-items: center; gap: 8px; font-size: var(--fs-body); }
  .oct span { flex: 1; text-align: center; }
  .pads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; touch-action: none; }
  .pads.keys { grid-template-columns: repeat(6, 1fr); }
  .pads:not(.keys):not(.slices) { grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); }
  .pad {
    min-width: 0; min-height: 60px; padding: 0 2px; font-size: var(--fs-body);
    touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    transition: none;
  }
  .pad.black { background: var(--key-black); }
  .pad.tonic { border-color: var(--accent); }
  .pad.down { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
</style>
