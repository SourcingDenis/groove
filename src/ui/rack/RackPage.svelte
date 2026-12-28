<script lang="ts">
  /** The parts of the track as devices in a rack, wired together: the clock and the side chain on the left, the sound on the right. */
  import { onMount } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { FADER_MAX, FADER_MIN, formatDb } from '../../mixer';
  import { CLIP_COLORS, QUANTS, STEPS, type Project } from '../../model';
  import { beatsLeft, rackOf, sidechain } from '../../rack';
  import type { Store } from '../../store/store';
  import { sectionsOf } from '../../visual/board/data';
  import Help from '../Help.svelte';
  import Icon from '../Icon.svelte';
  import Knob from './Knob.svelte';
  import RackUnit from './RackUnit.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    queued: number | null;
    onHits: (fn: ((track: number, vel: number) => void) | null) => void;
    onToggle: () => void;
    onPlayFrom: (bar: number) => void;
    onEdit: (track: number, scene: number) => void;
    onMix: () => void;
    /** nothing is written for this track yet */
    onAdd: (track: number) => void;
  }
  let { project, store, engine, pos, playing, queued, onHits, onToggle, onPlayFrom, onEdit, onMix, onAdd }: Props = $props();

  const QUANT_LABEL: Record<number, string> = { 1: 'None', 4: '1/4', 8: '1/2', 16: '1 bar', 32: '2 bars', 64: '4 bars' };
  const rack = $derived(rackOf(project));
  const states = $derived(playing ? pos.tracks : []);
  const color = (c: number) => `var(--clip-${c % CLIP_COLORS})`;

  // --- the clock ---
  const song = $derived(project.mode === 'arrangement' && project.arr.length > 0);
  const step = $derived(playing ? pos.step : -1);
  const bar = $derived(!playing ? -1 : pos.bar >= 0 ? pos.bar : Math.floor(Math.max(0, pos.g) / STEPS));
  const parts = $derived(project.arr.length ? sectionsOf({ ...project, mode: 'arrangement' }, tl('Silence')).items : []);
  const songBars = $derived(parts.length ? Math.max(...parts.map((x) => x.start + x.bars)) : 0);
  const part = $derived(song && playing ? parts.find((x) => pos.bar >= x.start && pos.bar < x.start + x.bars) : undefined);
  const scene = $derived(playing ? pos.pattern : project.current);
  const filled = $derived(project.patterns.map((pt) => pt.has.some(Boolean)));
  const sceneOn = (s: number) => states.some((x) => x.clip === s);

  // --- lamps and meters: many times a second, so past Svelte ---
  let root: HTMLElement;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flash = (sel: string, vel: number) => root.querySelector(sel)?.animate([{ opacity: 0.35 + vel * 0.65 }, { opacity: 0.18 }], { duration: 260, easing: 'ease-out' });
  /** a light runs along the wire */
  const send = (sel: string, ms: number) => { if (!still) root.querySelector(sel)?.animate([{ strokeDashoffset: 6, opacity: 1 }, { strokeDashoffset: -100, opacity: 1 }], { duration: ms, easing: 'ease-out' }); };
  const wireOf = (kind: string, id: string) => `[data-wire="${kind}:${id}"]`;
  onMount(() => {
    onHits((track, vel) => {
      const u = rack.units.find((x) => x.tracks.includes(track));
      if (!u) return;
      flash(`[data-unit="${u.id}"] [data-lamp]`, vel);
      send(wireOf('audio', u.id), 420);
      if (project.tracks[track].kind === 'kick' && chain?.from === u.id) for (const id of chain.to) send(wireOf('duck', id), 300);
    });
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const levels = engine.levels();
      for (const m of root.querySelectorAll<HTMLElement>('[data-meter]')) {
        const v = m.dataset.meter === 'master' ? engine.master().level : Math.max(0, ...m.dataset.meter!.split(',').map((t) => levels[+t] ?? 0));
        m.style.clipPath = `inset(0 ${(1 - v) * 100}% 0 0)`;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); onHits(null); };
  });
  // the clock ticks through the rack on every beat
  $effect(() => {
    if (step < 0 || step % 4) return;
    for (const u of rack.units) send(wireOf('clock', u.id), 220);
  });

  // --- the wires ---
  const chain = $derived(sidechain(project, rack.units));
  /** where every device stands: the wires are drawn between the middles of their ears */
  let spots = $state.raw<Record<string, { y: number; h: number }>>({});
  let width = $state(0);
  function measure() {
    if (!root) return;
    width = root.clientWidth;
    spots = Object.fromEntries([...root.querySelectorAll<HTMLElement>('[data-unit]')].map((el) => [el.dataset.unit!, { y: el.offsetTop, h: el.offsetHeight }]));
  }
  $effect(() => {
    void rack.units.map((u) => u.id + u.tracks.length).join();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    for (const el of root.querySelectorAll('[data-unit]')) ro.observe(el);
    measure();
    return () => ro.disconnect();
  });
  /** px from the edge of the rack to its jacks; the ears are 24 wide */
  const LEFT = 48 + 12;
  const RIGHT = 72 + 12;
  const mid = (id: string, f = 0.5) => { const s = spots[id]; return s ? s.y + s.h * f : 0; };
  interface Wire { key: string; d: string; from: [number, number]; to: [number, number]; color: string; dim: boolean }
  function wire(key: string, x: number, y1: number, y2: number, bow: number, color: string, dim: boolean): Wire {
    const sag = (y2 - y1) * 0.12;
    return { key, d: `M${x} ${y1}C${x + bow} ${y1 + sag} ${x + bow} ${y2 - sag} ${x} ${y2}`, from: [x, y1], to: [x, y2], color, dim };
  }
  const wires = $derived.by((): Wire[] => {
    const { units } = rack;
    if (!spots.clock || !spots.mixer || units.some((u) => !spots[u.id])) return [];
    const n = units.length;
    const on = (u: (typeof units)[number]) => u.tracks.some((t) => states[t]?.clip != null);
    const silent = (u: (typeof units)[number]) => u.tracks.every((t) => project.tracks[t].muted);
    const kick = units.find((u) => u.id === chain?.from);
    return [
      ...units.map((u, i) => wire(`clock:${u.id}`, LEFT, mid(i ? units[i - 1].id : 'clock', i ? 0.4 : 0.75), mid(u.id, 0.22), -26, 'var(--text-2)', !on(u))),
      ...(chain?.to ?? []).map((id, i) => wire(`duck:${id}`, LEFT, mid(chain!.from, 0.85), mid(id, 0.75), -46 - i * 4, color(kick!.color), !on(kick!))),
      // the farthest device is plugged in lowest, so the wires do not cross
      ...units.map((u, i) => wire(`audio:${u.id}`, width - RIGHT, mid(u.id), mid('mixer', (n - i) / (n + 1)), 24 + ((n - i) / n) * 62, color(u.color), !on(u) || silent(u))),
    ];
  });
</script>

<div class="rack" bind:this={root} data-tour="rack">
  <section class="unit clock" data-unit="clock" aria-label={tl('Clock')}>
    <div class="plate">
      <div class="lcd big"><b>{bar < 0 ? '–' : bar + 1}.{step < 0 ? '–' : Math.floor(step / 4) + 1}</b><span>{project.bpm} BPM</span></div>
      <div class="lcd">
        {#if queued !== null && !song}<span class="next">→ {queued + 1}</span><span>{tl('beats left: {n}', { n: beatsLeft(pos.g, project.quant) })}</span>
        {:else}<span class="what">{song ? `${tl('Song')}${part ? ` · ${tl(part.name)}` : ''}` : `${scene + 1} · ${project.patterns[scene]?.name ?? ''}`}</span>{/if}
      </div>
    </div>
    <button class="go" class:on={playing} aria-label={playing ? tl('Stop') : tl('Play')} onclick={onToggle}><Icon name={playing ? 'stop' : 'play'} size={24} /></button>
    <div class="gutter"></div>
    <div class="run">
      <div class="lights" aria-hidden="true">{#each Array.from({ length: STEPS }) as _, i}<i class:beat={i % 4 === 0} class:now={i === step}>{i % 4 === 0 ? i / 4 + 1 : ''}</i>{/each}</div>
      {#if parts.length}
        <div class="song" role="group" aria-label={tl('Song')}>
          {#each parts as x (x.start)}
            <button class:on={x === part} style:flex-grow={x.bars} title={tl(x.name)} aria-label={`${tl('Song')}: ${tl(x.name)}, ${tl('Bar')} ${x.start + 1}`} onclick={() => onPlayFrom(x.start)}>{tl(x.name)}</button>
          {/each}
          {#if song && playing && pos.bar >= 0}<i class="at" style:left={`${((pos.bar + pos.step / STEPS) / songBars) * 100}%`}></i>{/if}
        </div>
      {/if}
    </div>
    <div class="bank" role="group" aria-label={tl('Scenes')}>
      {#each project.patterns as pt, s}
        <button class:on={sceneOn(s)} class:wait={queued === s && playing} class:armed={!playing && s === project.current} disabled={!filled[s]} aria-label={tl('Launch scene {n}: {name}', { n: s + 1, name: pt.name })} title={`${s + 1} · ${pt.name}`} onclick={() => engine.launchScene(s, true)}>{s + 1}</button>
      {/each}
    </div>
    <div class="side">
      <label>{tl('Launch')}
        <select value={project.quant} onchange={(e) => store.setQuant(+e.currentTarget.value)}>{#each QUANTS as q}<option value={q}>{tl(QUANT_LABEL[q])}</option>{/each}</select>
      </label>
      <button disabled={!playing} aria-label={tl('Stop all clips')} title={tl('Stop all clips')} onclick={() => engine.stopAll()}><Icon name="stop" size={12} /> {tl('All')}</button>
      <Help article="rack" />
    </div>
  </section>

  {#each rack.units as u (u.id)}
    <RackUnit {project} {store} {engine} unit={u} {states} g={pos.g} prefer={playing ? [pos.pattern, project.current] : [project.current]} {onEdit} />
  {/each}

  {#if rack.spare.length}
    <section class="blank" aria-label={tl('Empty slots')}>
      <span>{rack.units.length ? tl('Nothing written yet:') : tl('The rack is empty. Write a part, and its device appears here:')}</span>
      {#each rack.spare as t}<button onclick={() => onAdd(t)} style:--c={color(project.tracks[t].color)}>+ {project.tracks[t].name}</button>{/each}
    </section>
  {/if}

  <section class="unit mixer" data-unit="mixer" aria-label={tl('Mixer')}>
    <div class="plate"><button onclick={onMix}><b>{tl('Mixer')}</b> <Icon name="arrow-right" size={14} /></button></div>
    <div class="strips">
      {#each rack.units as u (u.id)}
        <div class="strip" style:--c={color(u.color)}><span>{u.kind === 'beat' ? tl(u.name) : u.name}</span><div class="meter"><i data-meter={u.tracks.join()}></i></div></div>
      {/each}
      <div class="strip master"><span>{tl('Master')}</span><div class="meter"><i data-meter="master"></i></div></div>
    </div>
    <Knob label={tl('Master')} name={tl('Master volume')} value={project.master} min={FADER_MIN} max={FADER_MAX} step={0.1} reset={0} db format={(v) => `${formatDb(v)} dB`} onChange={(v) => store.setMaster(v)} />
  </section>

  <svg class="wires" aria-hidden="true">
    {#each wires as w (w.key)}
      <g class:dim={w.dim} style:--w={w.color}>
        <path class="shade" d={w.d} />
        <path class="cord" d={w.d} />
        <path class="pulse" pathLength="100" data-wire={w.key} d={w.d} />
        <circle cx={w.from[0]} cy={w.from[1]} r="5" /><circle cx={w.to[0]} cy={w.to[1]} r="5" />
      </g>
    {/each}
  </svg>
</div>

<style>
  /* the frame: room for the wires on both sides, a rail with holes under the ears of the devices */
  .rack {
    container-type: inline-size; position: relative; width: 100%; min-width: 912px; max-width: 1560px; margin: 0 auto; padding: 8px 72px 8px 48px; display: flex; flex-direction: column; gap: 4px;
    background:
      radial-gradient(circle at 12px 8px, var(--surface-0) 3px, transparent 3.5px) 48px 0 / 24px 16px repeat-y,
      radial-gradient(circle at 12px 8px, var(--surface-0) 3px, transparent 3.5px) calc(100% - 72px) 0 / 24px 16px repeat-y,
      linear-gradient(var(--surface-3), var(--surface-3)) 48px 0 / 24px 100% no-repeat,
      linear-gradient(var(--surface-3), var(--surface-3)) calc(100% - 72px) 0 / 24px 100% no-repeat,
      var(--surface-0);
    border: 1px solid var(--divider); border-radius: var(--r-panel);
  }
  .rack :global(.unit) {
    position: relative; display: grid; align-items: stretch; gap: 10px; padding: 7px 34px;
    grid-template-columns: 136px 52px 64px minmax(200px, 1fr) 160px 192px 26px; --knob: 64px;
    border: 1px solid var(--divider); border-top-color: var(--border); border-radius: 3px; box-shadow: 0 2px 4px #0006;
  }
  .clock, .mixer { background: var(--surface-2); }
  /* four screws; the jacks sit between them */
  .rack :global(.unit)::before, .rack :global(.unit)::after {
    content: ''; position: absolute; top: 5px; bottom: 5px; width: 8px; pointer-events: none;
    background: radial-gradient(circle, var(--surface-0) 1px, var(--border) 1.5px 3.5px, transparent 4px) top / 8px 8px no-repeat, radial-gradient(circle, var(--surface-0) 1px, var(--border) 1.5px 3.5px, transparent 4px) bottom / 8px 8px no-repeat;
  }
  .rack :global(.unit)::before { left: 20px; }
  .rack :global(.unit)::after { right: 20px; }

  .rack :global(.lcd) { display: flex; justify-content: space-between; align-items: center; gap: 6px; min-width: 0; padding: 0 6px; height: 20px; border-radius: 3px; background: var(--surface-0); box-shadow: inset 0 0 0 1px var(--divider); font: var(--fs-caption)/20px var(--mono); white-space: nowrap; overflow: hidden; }
  .rack :global(.bank) { display: grid; grid-template-columns: repeat(8, 1fr); grid-auto-rows: minmax(22px, 30px); align-content: center; gap: 2px; }
  .rack :global(.bank button) { min-width: 0; min-height: 0; padding: 0; border-color: var(--c, var(--border)); font-size: var(--fs-caption); }
  .rack :global(.bank button:disabled) { background: none; border-color: var(--divider); }
  .rack :global(.bank button.armed) { box-shadow: inset 0 -3px 0 var(--c, var(--on)); }
  .rack :global(.bank button.on) { background: var(--c, var(--selected)); color: var(--on-track); }
  .clock .bank button.on { color: var(--on-selected); }
  .rack :global(.wait) { outline: 2px solid var(--accent); outline-offset: 1px; animation: wait .5s steps(2) infinite; }
  @keyframes -global-wait { 50% { outline-color: transparent; } }

  .plate { display: flex; flex-direction: column; justify-content: center; gap: 4px; min-width: 0; }
  .lcd.big { height: 36px; }
  .lcd.big b { font-size: var(--fs-display); }
  .what { overflow: hidden; text-overflow: ellipsis; }
  .next { color: var(--accent); font-weight: 700; }
  .go { align-self: center; justify-self: center; width: 52px; height: 52px; padding: 0; display: grid; place-items: center; background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .run { display: flex; flex-direction: column; justify-content: center; gap: 4px; min-width: 0; }
  .lights { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); height: 22px; }
  .lights i { margin: 0 1px; border-radius: 2px; background: var(--surface-0); font: var(--fs-caption)/22px var(--mono); text-align: center; color: var(--text-2); }
  .lights i.beat { box-shadow: inset 0 0 0 1px var(--border); }
  .lights i.now { background: var(--on); color: var(--on-text); }
  .song { position: relative; display: flex; gap: 1px; }
  .song button { flex: 1 1 0; min-width: 0; min-height: 24px; padding: 0 3px; font-size: var(--fs-caption); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-color: var(--divider); }
  .song button.on { background: var(--selected); color: var(--on-selected); }
  .at { position: absolute; top: -2px; bottom: -2px; width: 2px; background: var(--on); pointer-events: none; }
  .side { grid-column: 6 / -1; display: flex; flex-wrap: wrap; align-items: center; align-content: center; gap: 4px 8px; font-size: var(--fs-caption); color: var(--text-2); }
  .side label { display: flex; align-items: center; gap: 6px; }

  .rack .mixer { grid-template-columns: 136px minmax(0, 1fr) 64px; align-items: center; min-height: 88px; }
  .mixer .plate button { display: flex; justify-content: space-between; align-items: center; min-height: 32px; font-size: var(--fs-title); }
  .strips { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 16px; }
  .strip { min-width: 0; font-size: var(--fs-caption); }
  .strip span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meter { height: 8px; border-radius: 2px; background: var(--surface-0); overflow: hidden; }
  .meter i { display: block; height: 100%; clip-path: inset(0 100% 0 0); background: linear-gradient(90deg, var(--meter-ok) 80%, var(--meter-warn) 90%, var(--meter-clip)); }

  .blank { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 34px; border: 1px dashed var(--border); border-radius: 3px; background: var(--surface-1); color: var(--text-2); }
  .blank button { color: var(--text-1); border-color: var(--c); }

  .wires { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .wires path { fill: none; stroke-linecap: round; }
  .shade { stroke: #0007; stroke-width: 6; transform: translate(0, 2px); }
  .cord { stroke: color-mix(in srgb, var(--w) 75%, var(--surface-0)); stroke-width: 4; }
  .dim .cord { stroke: color-mix(in srgb, var(--w) 38%, var(--surface-0)); }
  .pulse { stroke: var(--on); stroke-width: 4; stroke-dasharray: 6 200; opacity: 0; }
  circle { fill: var(--surface-0); stroke: var(--w); stroke-width: 3; }
  /* a small screen: the displays give way first, then everything draws in a little */
  @container (max-width: 980px) {
    .rack :global(.unit) { gap: 6px; grid-template-columns: 120px 48px 56px minmax(120px, 1fr) 142px 132px 24px; --knob: 44px; }
    .rack .mixer { grid-template-columns: 120px minmax(0, 1fr) 56px; }
  }
  @media (prefers-reduced-motion: reduce) { .rack :global(.wait) { animation: none; } }
</style>
