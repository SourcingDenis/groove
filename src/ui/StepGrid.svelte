<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { onMount } from 'svelte';
  import { noteName } from '../notes';
  import { LENGTHS, type Step, type Track } from '../model';

  interface Props {
    tracks: Track[];
    steps: Step[][];
    /** bar length of the pattern */
    length: number;
    trackLen: number[];
    /** per track: steps since its clip started, -1 when that track isn't playing this pattern */
    pos: number[];
    /** the track shown on a phone */
    sel: number;
    onSel: (track: number) => void;
    onLength: (n: number) => void;
    onTrackLen: (track: number, n: number) => void;
    onToggle: (track: number, step: number) => void;
    onEdit: (track: number, step: number) => void;
    onMute: (track: number) => void;
    onSolo: (track: number) => void;
    /** switch the selected (melodic) track to the piano roll */
    onRoll?: (track: number) => void;
  }
  let { tracks, steps, length, trackLen, pos, sel, onSel, onLength, onTrackLen, onToggle, onEdit, onMute, onSolo, onRoll }: Props = $props();

  const LONG_PRESS_MS = 350;

  // Phones show one track at a time (8 rows won't fit); wide screens show them all.
  let narrow = $state(false);
  onMount(() => {
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  const visible = $derived(narrow ? [Math.min(sel, tracks.length - 1)] : tracks.map((_, i) => i));
  const hasNotes = (t: number) => steps[t].slice(0, trackLen[t]).some((x) => x.on);

  // 16 steps per page; longer patterns get page buttons
  const PAGE = 16;
  let page = $state(0);
  let follow = $state(true);
  const pages = $derived(Math.max(1, Math.ceil(length / PAGE)));
  const shown = $derived(Math.min(page, pages - 1));
  const first = $derived(shown * PAGE);
  const playheadOf = (t: number) => ((pos[t] ?? -1) < 0 ? -1 : pos[t] % Math.max(1, trackLen[t] ?? length));
  // follow the playhead between pages, but never while a finger is on the grid
  $effect(() => {
    const t = visible[0] ?? 0;
    if (!follow || (pos[t] ?? -1) < 0 || g) return;
    const p = Math.floor(playheadOf(t) / PAGE);
    if (p !== page) page = p;
  });

  /**
   * One gesture on the grid:
   *  - quick tap            -> toggle that step (on release)
   *  - hold ~350 ms         -> open the step editor
   *  - press and drag over  -> paint the same state across the cells you cross
   * Rows never reflow while a finger is down, so a touch can't land on a shifted cell.
   */
  interface Gesture { t: number; s: number; timer: ReturnType<typeof setTimeout>; long: boolean; painting: boolean; paint: boolean }
  let g: Gesture | null = null;

  function down(e: PointerEvent, t: number, s: number) {
    if (!inRange(t, s)) return;
    // touch pointers are captured by the first cell; release so dragging reaches the others
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* no active pointer */ }
    const timer = setTimeout(() => {
      if (g && !g.painting) {
        g.long = true;
        navigator.vibrate?.(15);
        onEdit(g.t, g.s);
      }
    }, LONG_PRESS_MS);
    g = { t, s, timer, long: false, painting: false, paint: false };
  }

  const inRange = (t: number, s: number) => s < (trackLen[t] ?? length);

  function enter(t: number, s: number) {
    if (!inRange(t, s)) return;
    if (!g || g.long || (t === g.t && s === g.s)) return;
    clearTimeout(g.timer);
    if (!g.painting) {
      g.painting = true;
      g.paint = !steps[g.t][g.s].on;
      if (steps[g.t][g.s].on !== g.paint) onToggle(g.t, g.s);
    }
    if (steps[t][s].on !== g.paint) onToggle(t, s);
  }

  function end() {
    if (!g) return;
    clearTimeout(g.timer);
    if (!g.long && !g.painting) onToggle(g.t, g.s);
    g = null;
  }

  function cancel() {
    if (g) clearTimeout(g.timer);
    g = null;
  }

  // keyboard: Enter / Space toggles (a click with no pointer), Shift+Enter opens the editor
  function click(e: MouseEvent, t: number, s: number) {
    if (e.detail !== 0 || !inRange(t, s)) return;
    if (e.shiftKey) onEdit(t, s);
    else onToggle(t, s);
  }

  const MELODIC = (k: Track['kind']) => k !== 'kick' && k !== 'snare' && k !== 'hat' && k !== 'sampler';

  function label(track: Track, step: Step): string {
    if (!step.on) return '';
    if (track.kind === 'sampler') return String((step.notes[0] ?? 0) + 1);
    if (MELODIC(track.kind) && step.notes.length) {
      return step.notes.length > 1 ? `${noteName(step.notes[0])}+` : noteName(step.notes[0]);
    }
    return '';
  }

  function describe(track: Track, step: Step, s: number): string {
    const bits = [tl('{name} step {n}', { name: track.name, n: s + 1 })];
    if (step.on) {
      bits.push(tl('on'));
      if (step.prob < 1) bits.push(tl('probability {n}%', { n: Math.round(step.prob * 100) }));
      if (step.ratchet > 1) bits.push(tl('ratchet {n}', { n: step.ratchet }));
      if (step.slide) bits.push(tl('slide'));
      if (step.accent) bits.push(tl('accent'));
      if (step.locks) bits.push(tl('own sound'));
      if (step.cond === 'fill') bits.push(tl('only with FILL'));
      if (step.cond === 'nofill') bits.push(tl('without FILL'));
    }
    return bits.join(', ');
  }
</script>

<svelte:window onpointerup={end} onpointercancel={cancel} />

<section class="grid" data-tour="grid">
  <div class="bar">
    <div class="seg" role="group" aria-label={tl('Pattern length')}>
      <span class="cap">{tl('Length')}</span>
      {#each LENGTHS as n}
        <button class:sel={n === length} aria-pressed={n === length} onclick={() => onLength(n)}>{n}</button>
      {/each}
    </div>
    {#if onRoll && narrow && MELODIC(tracks[sel]?.kind)}
      <div class="seg" role="group" aria-label={tl('View')}>
        <button class="sel" aria-pressed="true">{tl('Step')}</button>
        <button onclick={() => onRoll(sel)}>{tl('Roll')}</button>
      </div>
    {/if}
    {#if pages > 1}
      <div class="seg" role="group" aria-label={tl('Step page')}>
        {#each Array.from({ length: pages }, (_, i) => i) as i}
          <button class:sel={i === shown} aria-pressed={i === shown} aria-label={tl('Steps {a}–{b}', { a: i * PAGE + 1, b: i * PAGE + PAGE })} onclick={() => { page = i; follow = false; }}>{i * PAGE + 1}–{i * PAGE + PAGE}</button>
        {/each}
      </div>
      <button class="follow" class:sel={follow} aria-pressed={follow} onclick={() => (follow = !follow)}>{tl('Follow')}</button>
    {/if}
  </div>
  {#if narrow}
    <div class="chips" role="tablist" aria-label={tl('Track')}>
      {#each tracks as track, t}
        <button role="tab" class="chip" class:sel={t === visible[0]} aria-selected={t === visible[0]} onclick={() => onSel(t)}>
          {track.name}{#if hasNotes(t)}<i class="dot" aria-label={tl('has steps')}></i>{/if}
        </button>
      {/each}
    </div>
  {/if}
  {#each visible as t (t)}
    {@const track = tracks[t]}
    <div class="row">
      <div class="head">
        <span class="label">{track.name}</span>
        {#if onRoll && !narrow && MELODIC(track.kind)}<button class="rollbtn" onclick={() => onRoll(t)}>{tl('Roll')}</button>{/if}
        <button class="len" aria-label={tl('Shorter: {name}', { name: track.name })} disabled={trackLen[t] <= 1} onclick={() => onTrackLen(t, trackLen[t] - 1)}>−</button>
        <span class="lenv" aria-label={tl('Track length {name}', { name: track.name })}>{trackLen[t]}</span>
        <button class="len" aria-label={tl('Longer: {name}', { name: track.name })} disabled={trackLen[t] >= length} onclick={() => onTrackLen(t, trackLen[t] + 1)}>+</button>
        <button class="m" class:active={track.muted} onclick={() => onMute(t)} aria-pressed={track.muted}>M</button>
        <button class="s" class:active={track.solo} onclick={() => onSolo(t)} aria-pressed={track.solo}>S</button>
      </div>
      <div class="cells">
        {#each steps[t].slice(first, first + PAGE) as step, i}
          {@const s = first + i}
          <button
            class="cell"
            class:on={step.on}
            class:beat={s % 4 === 0}
            class:play={s === playheadOf(t)}
            class:out={s >= trackLen[t]}
            aria-disabled={s >= trackLen[t]}
            class:chance={step.on && step.prob < 1}
            class:acc={step.on && !!step.accent}
            onpointerdown={(e) => down(e, t, s)}
            onpointerenter={() => enter(t, s)}
            onclick={(e) => click(e, t, s)}
            oncontextmenu={(e) => e.preventDefault()}
            aria-label={describe(track, step, s)}
            aria-pressed={step.on}
          >
            {label(track, step)}
            {#if step.on && step.ratchet > 1}<i class="rat">{step.ratchet}</i>{/if}
            {#if step.on && (step.slide || step.locks || (step.cond && step.cond !== 'always'))}
              <i class="mark" aria-hidden="true">{step.slide ? '⌒' : ''}{step.locks ? '•' : ''}{step.cond === 'fill' ? 'F' : step.cond === 'nofill' ? '¬F' : ''}</i>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  {/each}
  <p class="hint">{tl('Tap to toggle a step · hold to edit its note and properties')}</p>
</section>

<style>
  .grid { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; display: flex; flex-direction: column; gap: 10px; }
  .row { display: flex; flex-direction: column; gap: 4px; }
  .head { display: flex; align-items: center; gap: 6px; }
  .label { flex: 1; font-size: var(--fs-body); color: var(--text-2); }
  .m, .s { min-width: var(--ctl); font-size: var(--fs-body); }
  .m.active { background: var(--mute); color: var(--on-mute); border-color: var(--mute); }
  .s.active { background: var(--solo); color: var(--on-solo); border-color: var(--solo); }
  .bar { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .seg { display: flex; gap: 2px; }
  .seg button { min-width: var(--ctl); padding: 0 6px; font-size: var(--fs-body); }
  .seg button.sel, .follow.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .cap { align-self: center; font-size: var(--fs-label); color: var(--text-2); padding: 0 4px; }
  .follow { font-size: var(--fs-body); padding: 0 10px; }
  .len { min-width: var(--ctl); font-size: var(--fs-title); padding: 0; }
  .lenv { min-width: 22px; text-align: center; font-size: var(--fs-body); font-variant-numeric: tabular-nums; }
  .cell.out { opacity: .25; }
  .chips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
  .chip { position: relative; min-width: 0; padding: 0 2px; font-size: var(--fs-body); }
  .chip.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .dot { position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
  .hint { margin: 0; padding: 0 4px 2px; font-size: var(--fs-label); color: var(--text-2); }
  /* 2 rows of 8 on phones, one row of 16 on wide screens */
  .cells { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; touch-action: none; }
  .cell {
    position: relative; min-width: 0; min-height: var(--ctl); padding: 0; border-radius: var(--r-cell); background: var(--surface-2);
    touch-action: none; font-size: var(--fs-label); color: var(--on-text); font-weight: 600;
    -webkit-touch-callout: none; user-select: none;
  }
  .cell.beat { background: var(--surface-3); }
  .cell.on { background: var(--on); border-color: var(--on); }
  .cell.chance { border-style: dashed; border-color: var(--text-2); background: var(--text-2); }
  .cell.play { outline: 2px solid var(--accent); outline-offset: -2px; }
  .cell.play.on { background: var(--on); border-color: var(--on); }
  .cell.acc { box-shadow: inset 0 0 0 3px var(--on-text); }
  .mark { position: absolute; left: 3px; top: 1px; font-style: normal; font-size: var(--fs-label); font-weight: 700; line-height: 1; color: var(--on-text); opacity: .75; }
  .rat { position: absolute; right: 3px; bottom: 1px; font-style: normal; font-size: var(--fs-label); font-weight: 700; line-height: 1; color: var(--on-text); opacity: .7; }
  /* 8 cells can't be 44px wide below ~385px: go 4 x 4 */
  @media (max-width: 384px) { .cells { grid-template-columns: repeat(4, 1fr); } }
  @media (min-width: 760px) { .cells { grid-template-columns: repeat(16, 1fr); } }
</style>
