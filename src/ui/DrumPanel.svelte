<script lang="ts" module>
  import { newMachine, type Machine } from '../lab/drummachine';
  /** the machine is where it was left when its panel opens again */
  const kept = $state<{ m: Machine; back: Machine[] }>({ m: newMachine(), back: [] });
</script>

<script lang="ts">
  /** The drum machine: a groove, its variations and a fill, drum by drum, and the order they play in. */
  import { onDestroy } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { holdsNotes, newClipScene } from '../engine/sequencer';
  import { barsText, tl } from '../i18n.svelte';
  import { BARS, loopOf, repeatHits } from '../lab/build';
  import { BAR_IDS, BAR_LABEL, beatOf, CHAINS, DRUM_MACHINE_STYLES, LANE_LABEL, lanesOf, lockLane, rollAll, rollBar, rollLane, scenesFor, tapStep, writesOf, type Bar } from '../lab/drummachine';
  import type { GenHit } from '../lab/generate';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { isDrum } from '../simple';
  import type { KitPart } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import Slider from './Slider.svelte';
  import { notify, notifyUndo } from './toast.svelte';

  interface Props { project: Project; store: Store; engine: Engine; /** the clip it is opened from; without it: the project's scene */ scene?: number; /** the beat was written into this scene */ onDone?: (scene: number) => void }
  let { project, store, engine, scene: here, onDone }: Props = $props();
  const from = $derived(here ?? project.current);

  const m = $derived(kept.m);
  const lanes = $derived(lanesOf(project));
  /** the place in the chain that is on screen */
  let at = $state(0);
  const bar = $derived<Bar>(m.chain[Math.min(at, m.chain.length - 1)]);
  let picked = $state<KitPart>('kick');
  const lane = $derived(lanes.includes(picked) ? picked : lanes[0]);
  const beat = $derived(beatOf(m, bar));
  const rows = $derived(Object.fromEntries(lanes.map((l) => [l, Array.from({ length: 16 }, (_, i) => beat[l].find((h) => h.step === i))])) as Record<KitPart, (GenHit | undefined)[]>);
  const hint = $derived(DRUM_MACHINE_STYLES.find((s) => s.id === m.style)!.hint);

  let playing = $state(false);
  let onlyBar = $state(false);
  let together = $state(true);
  const chain = $derived(onlyBar ? [bar] : m.chain);
  /** the other instruments of this scene, to hear the beat with */
  const under = $derived(project.tracks.flatMap((t, i) => (!isDrum(t.kind) && holdsNotes(project.patterns[from], i) ? [i] : [])));

  function change(next: Machine) {
    kept.back = [...kept.back.slice(-29), kept.m];
    kept.m = next;
    replay();
  }
  /** a knob: the way back leads to where it was before the turn */
  let turning = 0;
  function turn(next: Machine) {
    const now = performance.now();
    if (now - turning > 600) kept.back = [...kept.back.slice(-29), kept.m];
    turning = now;
    kept.m = next;
    replay();
  }
  function back() {
    const last = kept.back[kept.back.length - 1];
    if (!last) return;
    kept.back = kept.back.slice(0, -1);
    kept.m = last;
    replay();
  }

  // --- listening ---
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** a change goes into the running loop without a break; a knob being dragged is not heard at every pixel */
  function replay() {
    if (!playing) return;
    clearTimeout(timer);
    timer = setTimeout(() => void play(true), 90);
  }
  async function play(inTime = false) {
    playing = true;
    engine.onPreviewEnd = () => (playing = false);
    const writes = $state.snapshot(writesOf(project, m, chain));
    if (!together || !under.length) { await engine.previewPhrase(writes, chain.length, true, inTime); return; }
    const base = loopOf(project, from, under, chain.length);
    await engine.previewPhrase([...base.parts, ...writes.map((w) => ({ track: w.track, hits: repeatHits(w.hits, chain.length, base.bars) }))], base.bars, true, inTime);
  }
  function stop() {
    clearTimeout(timer);
    engine.stopPreview();
    playing = false;
  }
  onDestroy(() => { clearTimeout(timer); engine.stopPreview(); });

  function show(i: number) { at = i; if (onlyBar) replay(); }
  function setBars(n: number) {
    const had = m.chain;
    // a longer chain goes on as it began, a shorter one keeps its ending
    const next = n > had.length && had.length > 1 ? Array.from({ length: n }, (_, i) => had[i % had.length]) : CHAINS[n] ?? had.slice(0, n);
    at = Math.min(at, n - 1);
    change({ ...m, chain: [...next] });
  }
  const setBar = (b: Bar) => change({ ...m, chain: m.chain.map((x, i) => (i === at ? b : x)) });

  // --- writing ---
  const writes = $derived(writesOf(project, m));
  const tracks = $derived(writes.map((w) => w.track));
  const target = $derived(writes.length ? newClipScene(project, tracks, from) : -1);
  function use() {
    if (!writes.length) return;
    if (target < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    const scene = target;
    stop();
    store.setPhrase(scene, m.chain.length, $state.snapshot(writes));
    if (scene !== project.current) store.selectPattern(scene);
    engine.joinScene(tracks, scene);
    notifyUndo(tl('Written to a new clip in scene {n}. Undo removes it.', { n: scene + 1 }), store);
    onDone?.(scene);
  }
  /** every variation in the chain as a one-bar clip of its own, to launch them live or arrange them */
  const kinds = $derived(BAR_IDS.filter((b) => m.chain.includes(b)));
  function spread() {
    const parts = kinds.map((b) => writesOf(project, m, [b]));
    const all = [...new Set(parts.flat().map((w) => w.track))];
    const scenes = scenesFor(project, all, from, kinds.length);
    if (!scenes) { notify(tl('{n} scenes with free drums are needed for it: delete some clips first.', { n: kinds.length })); return; }
    stop();
    store.setPhrases(scenes.map((scene, i) => ({ scene, bars: 1, writes: $state.snapshot(parts[i]) })));
    notifyUndo(tl('Written as clips in scenes {list}.', { list: scenes.map((s) => s + 1).join(', ') }), store);
    onDone?.(scenes[0]);
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`;
</script>

<div class="dm">
  <div class="chips" role="group" aria-label={tl('Style')}>
    {#each DRUM_MACHINE_STYLES as s (s.id)}
      <button class:sel={m.style === s.id} aria-pressed={m.style === s.id} onclick={() => change({ ...m, style: s.id })}>{tl(s.label)}</button>
    {/each}
  </div>
  <Help article="drum-machine" text={tl(hint)} />

  <div class="act">
    <button class="go" onclick={() => change(rollAll(m))}><Icon name="dice" /> {tl('New beat')}</button>
    <button class:on={playing} aria-pressed={playing} onclick={() => (playing ? stop() : void play())}>{#if playing}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="play" /> {tl('Preview')}{/if}</button>
    <button class="ic" disabled={!kept.back.length} onclick={back} aria-label={tl('One step back')} title={tl('One step back')}><Icon name="undo" /></button>
  </div>

  <div class="chain" style:--n={Math.min(8, m.chain.length)} role="group" aria-label={tl('Bars')}>
    {#each m.chain as b, i}
      <button class="b{b}" class:sel={i === at} aria-pressed={i === at} aria-label={tl('Bar {n}: {what}', { n: i + 1, what: tl(BAR_LABEL[b]) })} onclick={() => show(i)}>{b === 'F' ? '✶' : b}</button>
    {/each}
  </div>
  <div class="which" role="group" aria-label={tl('What plays in this bar')}>
    {#each BAR_IDS as b (b)}
      <button class:sel={bar === b} aria-pressed={bar === b} onclick={() => setBar(b)}>{tl(BAR_LABEL[b])}</button>
    {/each}
  </div>

  <div class="grid" role="group" aria-label={tl('Drums')}>
    {#each lanes as l (l)}
      <button class="who" class:sel={l === lane} aria-pressed={l === lane} onclick={() => (picked = l)}>{#if m.fixed[l]}<Icon name="lock" size={12} />{/if}<span>{tl(LANE_LABEL[l])}</span></button>
      <div class="cells" class:cur={l === lane}>
        {#each rows[l] as h, i}
          <button class:beat={i % 4 === 0} aria-pressed={!!h} aria-label={tl('{name}, step {n}', { name: tl(LANE_LABEL[l]), n: i + 1 })} onclick={() => { picked = l; change(tapStep(m, bar, l, i)); }}>
            {#if h}<i style:height={`${Math.round(25 + h.vel * 75)}%`} class:loud={h.vel > 0.6}>{#if (h.ratchet ?? 1) > 1}<b>{h.ratchet}</b>{/if}</i>{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>

  {#if lane}
    <div class="lane">
      <Slider label={`${tl(LANE_LABEL[lane])}: ${tl('Density').toLowerCase()}`} value={m.amount[lane]} reset={0.5} min={0} max={1} step={0.05} format={pct} onChange={(v) => turn({ ...m, amount: { ...m.amount, [lane]: v } })} />
      <div class="act">
        <button onclick={() => change(rollLane(m, lane))}><Icon name="dice" /> {tl('Only this drum')}</button>
        <button class:on={!!m.fixed[lane]} aria-pressed={!!m.fixed[lane]} onclick={() => change(lockLane(m, lane))}><Icon name={m.fixed[lane] ? 'lock' : 'unlock'} /> {tl('Keep this drum')}</button>
        {#if bar !== 'A'}<button onclick={() => change(rollBar(m, bar))}><Icon name="dice" /> {tl(BAR_LABEL[bar])}</button>{/if}
      </div>
    </div>
  {/if}

  <Slider label={tl('Density')} value={m.density} reset={0.5} min={0} max={1} step={0.05} format={pct} onChange={(v) => turn({ ...m, density: v })} />
  <Slider label={tl('Accents')} value={m.accent} reset={0.5} min={0} max={1} step={0.05} format={pct} onChange={(v) => turn({ ...m, accent: v })} />
  <Slider label={tl('Flams and rolls')} value={m.rolls} reset={0.2} min={0} max={1} step={0.05} format={pct} onChange={(v) => turn({ ...m, rolls: v })} />
  <Slider label={tl('How far the variations go')} value={m.vary} reset={0.5} min={0} max={1} step={0.05} format={pct} onChange={(v) => turn({ ...m, vary: v })} />
  <Slider label={tl('Swing of the project')} value={project.swing} reset={0} min={0} max={0.6} step={0.01} format={pct} onChange={(v) => store.setSwing(v)} />

  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each BARS as n}<button class:sel={m.chain.length === n} aria-pressed={m.chain.length === n} onclick={() => setBars(n)}>{barsText(n)}</button>{/each}
  </div>
  <label class="inc"><input type="checkbox" checked={onlyBar} onchange={(e) => { onlyBar = e.currentTarget.checked; replay(); }} /> {tl('Repeat only this bar while listening')}</label>
  {#if under.length}<label class="inc"><input type="checkbox" checked={together} onchange={(e) => { together = e.currentTarget.checked; replay(); }} /> {tl('Hear it with the other parts')}</label>{/if}

  <div class="act foot">
    <button disabled={!writes.length || kinds.length < 2} onclick={spread}>{tl('Each variation as a clip')}</button>
    <button class="go" disabled={!writes.length} onclick={use}>{target >= 0 && target !== from ? tl('Use in scene {n}', { n: target + 1 }) : tl('Use')}</button>
  </div>
</div>

<style>
  .dm { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
  .chips { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips button { flex: 1 0 auto; padding: 0 12px; min-height: var(--ctl); }
  .act, .seg { display: flex; gap: 4px; }
  .act button, .seg button { flex: 1; min-width: 0; min-height: var(--ctl); }
  .act .ic { flex: 0 0 var(--ctl); padding: 0; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .go { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .act .on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .chain { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 3px; }
  .chain button { min-width: 0; padding: 0; min-height: var(--ctl); font-weight: 600; border-bottom: 4px solid var(--c, var(--border)); }
  .bA { --c: var(--clip-0); } .bB { --c: var(--clip-4); } .bC { --c: var(--clip-7); } .bD { --c: var(--clip-9); } .bF { --c: var(--clip-11); }
  .which { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; }
  .which button { min-width: 0; padding: 0 1px; min-height: var(--ctl); font-size: var(--fs-label); line-height: 1.1; }
  .grid { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 3px 4px; }
  .who { min-width: 0; padding: 0 1px; min-height: 40px; display: flex; align-items: center; justify-content: center; gap: 2px; font-size: 12px; letter-spacing: -.02em; line-height: 1.05; }
  .cells { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 1px; }
  .cells button { position: relative; min-width: 0; min-height: 40px; padding: 0; border: 0; border-radius: 2px; background: var(--surface-2); display: flex; align-items: flex-end; }
  .cells button.beat { background: var(--surface-3); }
  .cells i { display: block; width: 100%; background: var(--accent); opacity: .5; border-radius: 2px; font-style: normal; }
  .cells i.loud { opacity: 1; }
  .cells b { position: absolute; inset: auto 0 2px; font-size: 10px; text-align: center; color: var(--on-accent); }
  .cells.cur { outline: 1px solid var(--text-2); outline-offset: 1px; border-radius: 2px; }
  .lane { display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .inc { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  .foot { position: sticky; bottom: calc(-8px - env(safe-area-inset-bottom)); background: var(--surface-0); padding: 6px 0 calc(8px + env(safe-area-inset-bottom)); z-index: 1; }
</style>
