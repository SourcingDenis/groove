<script lang="ts" module>
  export type Command = 'denser' | 'sparser' | 'build';
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import type { Sections } from '../visual/board/data';
  import { cells, cellTop, layout } from '../visual/board/layout';

  /**
   * What is played on the Board: the parts themselves, and a row of buttons under them. Only the three commands write into the
   * project; where the row has no room for them they take the place of the others.
   * The parts are buttons of their own over the drawing, so they work with a keyboard and a screen reader too.
   */
  interface Props {
    engine: Engine;
    sections: Sections;
    /** the section that plays, -1 = none */
    now: number;
    playing: boolean;
    width: number;
    height: number;
    shown: boolean;
    held: boolean;
    /** a button is being held down: the row must not go away under the finger */
    onHeld: (any: boolean) => void;
    onGo: (i: number) => void;
    onHoldPart: () => void;
    onToggle: () => void;
    onCommand: (c: Command) => void;
  }
  let { engine, sections, now, playing, width, height, shown, held, onHeld, onGo, onHoldPart, onToggle, onCommand }: Props = $props();

  const song = $derived(layout(width, height, 0).song);
  const top = $derived(cellTop(song));
  const list = $derived(cells(sections.items.map((x) => x.bars), song.w, now));

  const COMMANDS: { id: Command; label: string }[] = [
    { id: 'denser', label: 'Denser' },
    { id: 'sparser', label: 'Sparser' },
    { id: 'build', label: 'Build-up' },
  ];
  // Session has no next part to build up to
  const commands = $derived(COMMANDS.filter((c) => c.id !== 'build' || sections.song));
  const roomy = $derived(song.w >= 900);
  let writing = $state(false);

  type Act = 'fill' | 'dark' | 'break';
  const ACTS: { id: Act; label: string }[] = [
    { id: 'fill', label: 'FILL' },
    { id: 'dark', label: 'Darker' },
    { id: 'break', label: 'Break' },
  ];
  let down = $state<Record<Act, boolean>>({ fill: false, dark: false, break: false });
  function set(id: Act, on: boolean) {
    if (down[id] === on || (on && !playing)) return;
    down[id] = on;
    if (id === 'fill') engine.fill = on;
    else if (id === 'break') engine.stage.lowsOut = on;
    else {
      // the XY pad and a MIDI knob keep the effect they had
      const mode = engine.perfMode;
      engine.setPerf(on ? 'filter' : null, 0.33, 0.12);
      engine.perfMode = mode;
    }
    onHeld(Object.values(down).some(Boolean));
  }
  const letGo = () => ACTS.forEach((a) => set(a.id, false));
  $effect(() => { if (!playing) letGo(); });
  onDestroy(letGo);

  function press(e: PointerEvent, id: Act) {
    if (e.button) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    set(id, true);
  }
  function key(e: KeyboardEvent, id: Act, on: boolean) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    set(id, on);
  }
</script>

<svelte:window onblur={letGo} />

<div class="controls" class:shown>
  {#each list as c (c.i)}
    {@const s = sections.items[c.i]}
    <button
      class="part"
      style:left={`${song.x + c.x}px`} style:top={`${top}px`} style:width={`${c.w - 3}px`} style:height={`${song.y + song.h - top}px`}
      aria-current={c.i === now ? 'true' : undefined}
      aria-label={tl('Go to {name}', { name: s.name })}
      onclick={() => onGo(c.i)}
    ></button>
  {/each}
  <div class="row" class:tight={song.w < 420} style:left={`${song.x}px`} style:width={`${song.w}px`}>
    <button class="act play" onclick={onToggle} aria-label={playing ? tl('Stop') : tl('Play')}>{playing ? '■' : '▶'}</button>
    {#if roomy || !writing}
    {#if sections.song}
      <button class="act" class:on={held} disabled={!playing} aria-pressed={held} onclick={onHoldPart}>{tl('Hold the part')}</button>
    {/if}
    {#each ACTS as a}
      <button
        class="act" class:on={down[a.id]} disabled={!playing} aria-pressed={down[a.id]}
        onpointerdown={(e) => press(e, a.id)} onpointerup={() => set(a.id, false)} onpointercancel={() => set(a.id, false)} onlostpointercapture={() => set(a.id, false)}
        onkeydown={(e) => key(e, a.id, true)} onkeyup={(e) => key(e, a.id, false)} onblur={() => set(a.id, false)}
        oncontextmenu={(e) => e.preventDefault()}
      >{tl(a.label)}</button>
    {/each}
    {/if}
    {#if roomy || writing}
      {#each commands as c}
        <button class="act write" class:apart={roomy && c.id === 'denser'} disabled={now < 0} onclick={() => onCommand(c.id)}>{tl(c.label)}</button>
      {/each}
    {/if}
    {#if !roomy}
      <button class="act more" aria-pressed={writing} aria-label={tl('Change the part')} onclick={() => { letGo(); writing = !writing; }}><Icon name={writing ? 'left' : 'pencil'} size={18} /></button>
    {/if}
  </div>
</div>

<style>
  /* the Board has colours of its own, the same in the light theme */
  .controls { position: absolute; inset: 0; opacity: 0; pointer-events: none; transition: opacity .3s; }
  .controls.shown { opacity: 1; }
  .controls.shown button { pointer-events: auto; }
  button { border-radius: 0; background: transparent; border-color: transparent; color: #f3f0ee; min-width: 0; }
  button:focus-visible { outline: 2px solid #f3f0ee; outline-offset: 1px; }
  .part { position: absolute; padding: 0; min-height: 0; }
  .part:hover { background: rgba(255, 255, 255, .08); border-color: #9b9897; }
  .row { position: absolute; bottom: 6px; display: flex; gap: 4px; background: #050505; }
  .act { flex: 1 1 auto; min-height: 44px; padding: 0 6px; border-color: #5c5a59; background: #050505; font: 600 13px/1.1 'Groove Mono', var(--mono); text-transform: uppercase; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .row .act { min-width: 44px; }
  .tight .act { font-size: 11px; padding: 0 2px; }
  .write { touch-action: manipulation; }
  .apart { margin-left: 16px; }
  .more { flex: 0 0 44px; touch-action: manipulation; }
  .play { flex: 0 0 52px; touch-action: manipulation; }
  .act:hover:not(:disabled) { border-color: #f3f0ee; }
  .act.on { background: #ff2b1c; border-color: #ff2b1c; color: #000; }
  @media (prefers-reduced-motion: reduce) { .controls { transition: none; } }
</style>
