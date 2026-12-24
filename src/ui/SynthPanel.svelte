<script lang="ts">
  /** The front panel of a track's instrument: every knob of its sound, and what they do to the wave and the filter. */
  import { onDestroy } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { synthSpec, type SynthCfg } from '../engine/synth';
  import { tl } from '../i18n.svelte';
  import { mulberry32, type LabKind } from '../lab/genome';
  import { newSeed } from '../lab/generate';
  import type { Project } from '../model';
  import { getPreset, type VoiceConfig } from '../presets';
  import { padNotes } from '../simple';
  import type { Store } from '../store/store';
  import { bag, filterDb, machineOf, MACHINES, reading, sayValue, sections, surprise, turned, unitOf, waveFrames, withMachine, withValue, type Machine } from '../synthpanel';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import Knob from './simple/Knob.svelte';
  import WavePad from './WavePad.svelte';

  interface Props { project: Project; store: Store; engine: Engine; index: number }
  let { project, store, engine, index }: Props = $props();

  const track = $derived(project.tracks[index]);
  const preset = $derived(getPreset(track.kind, track.preset).config);
  const cfg = $derived<VoiceConfig>(track.patch ?? preset);
  const machine = $derived(machineOf(cfg));
  const parts = $derived(sections(cfg));
  const machines = $derived(MACHINES[track.kind as LabKind] ?? []);
  let picked = $state('osc');
  const part = $derived(parts.some((s) => s.id === picked) ? picked : parts[0]?.id);
  const color = $derived(`var(--clip-${track.color % 14})`);
  const spec = $derived(machine === 'synth' ? synthSpec(cfg as SynthCfg) : null);

  // A turning knob asks for a new patch on every frame. Most of them the playing voice just takes; some need a voice of
  // their own, so the patches go out at a steady pace, and the last one always does.
  const pace = (key: string) => (machine === 'synth' && !['drive', 'drift', 'vibrato'].includes(key) ? 60 : 130);
  let waiting: { cfg: VoiceConfig; key: string; index: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sentAt = 0;
  let shown = $state.raw<{ index: number; cfg: VoiceConfig } | null>(null);
  const now = $derived(shown && shown.index === index ? shown.cfg : cfg);
  function send() {
    clearTimeout(timer);
    timer = undefined;
    if (!waiting) return;
    const w = waiting;
    waiting = null;
    sentAt = performance.now();
    store.turnPatch(w.index, w.cfg, w.key);
    shown = null;
  }
  function put(next: VoiceConfig, key: string, hear = true) {
    // another knob: what the last one left goes out first, as its own undo step
    if (waiting && (waiting.key !== key || waiting.index !== index)) send();
    waiting = { cfg: next, key, index };
    shown = { index, cfg: next };
    const left = pace(key) - (performance.now() - sentAt);
    if (left <= 0) send();
    else timer ??= setTimeout(send, left);
    if (hear) hearSoon();
    else clearTimeout(hearing);
  }
  // with nothing playing, the sound answers when the hand rests
  let hearing: ReturnType<typeof setTimeout> | undefined;
  function hearSoon() {
    clearTimeout(hearing);
    if (engine.isPlaying) return;
    const i = index;
    hearing = setTimeout(() => void engine.audition(i, padNotes(store.get(), i, 4)), 220);
  }
  onDestroy(() => { send(); clearTimeout(hearing); });

  function set(next: VoiceConfig | null) {
    send();
    store.setPatch(index, next);
    hearSoon();
  }

  // --- the wave, as a stack of moments going away from you ---
  const W = 240, H = 110;
  const frames = $derived(machineOf(now) === 'synth' ? waveFrames(synthSpec(now as SynthCfg)) : []);
  const line = (f: number[], n: number, all: number) => {
    const back = all - 1 - n; // the first moment is the furthest
    const x0 = 8 + back * 4.5, y0 = H * 0.66 - back * 6.2, w = W - 16 - (all - 1) * 4.5;
    return f.map((v, i) => `${i ? 'L' : 'M'}${(x0 + (i / (f.length - 1)) * w).toFixed(1)} ${(y0 - Math.max(-1.5, Math.min(1.5, v)) * 17).toFixed(1)}`).join('');
  };

  // --- the filter: drag the point ---
  const LO = 40, HI = 16000, TOP = 24, LOW = -36;
  const xOf = (hz: number) => (Math.log(hz / LO) / Math.log(HI / LO)) * W;
  const yOf = (db: number) => ((TOP - db) / (TOP - LOW)) * H;
  const f = $derived(machineOf(now) === 'synth' ? synthSpec(now as SynthCfg) : null);
  const curveAt = (cut: number) => f ? Array.from({ length: 81 }, (_, i) => { const hz = LO * Math.pow(HI / LO, i / 80); return `${i ? 'L' : 'M'}${((i / 80) * W).toFixed(1)} ${yOf(Math.max(LOW - 6, filterDb(f.ftype, cut, f.Q, hz))).toFixed(1)}`; }).join('') : '';
  const rest = $derived(f ? curveAt(f.cutoff) : '');
  const open = $derived(f ? curveAt(Math.min(18000, f.cutoff * Math.pow(2, f.octaves * 0.8))) : '');
  let dragging = $state(false);
  function grab(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging = true;
    pull(e);
  }
  function pull(e: PointerEvent) {
    if (!dragging) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const cut = turned(now, 'base', unitOf(now, 'base', LO * Math.pow(HI / LO, x)));
    put(turned(cut, 'Q', 1 - y), 'filter');
  }
</script>

<div class="panel" style:--c={color}>
  <div class="head">
    {#if machines.length > 1}
      <div class="seg" role="group" aria-label={tl('Engine')}>
        {#each machines as m (m.id)}
          <button class:sel={m.id === machine} aria-pressed={m.id === machine} onclick={() => { if (m.id !== machine) set(withMachine(now, m.id as Machine)); }}>{tl(m.label)}</button>
        {/each}
      </div>
    {/if}
    <button class="do" onclick={() => set(surprise(now, mulberry32(newSeed())))}><Icon name="dice" /> {tl('Surprise me')}</button>
    <button class="do" disabled={!track.patch} onclick={() => set(null)}><Icon name="reset" /> {tl('Back to the preset')}</button>
    <Help article="synth" />
  </div>

  {#if spec}
    {#key index}<WavePad cfg={now} {engine} {index} notes={() => padNotes(store.get(), index, 4)} {put} flush={send} />{/key}
    <div class="views">
      <svg class="view" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tl('The wave through one note')}>
        {#each frames as fr, i (i)}<path d={line(fr, i, frames.length)} style:opacity={0.2 + (0.8 * i) / (frames.length - 1)} class:front={i === frames.length - 1} />{/each}
      </svg>
      <!-- the knobs under it do the same for a keyboard -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="view filter" class:dragging onpointerdown={grab} onpointermove={pull} onpointerup={() => (dragging = false)} onpointercancel={() => (dragging = false)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path class="area" d={`${rest}L${W} ${H}L0 ${H}Z`} />
          <path class="open" d={open} />
          <path class="front" d={rest} />
        </svg>
        {#if f}<i class="dot" style:left={`${(xOf(f.cutoff) / W) * 100}%`} style:top={`${(1 - reading(now, 'Q').at) * 100}%`}></i>{/if}
      </div>
    </div>
  {/if}

  {#if parts.length > 3}
    <!-- a narrow panel shows one section at a time -->
    <div class="jump" role="group" aria-label={tl('Synth')}>
      {#each parts as s (s.id)}<button class:sel={s.id === part} aria-pressed={s.id === part} onclick={() => (picked = s.id)}>{tl(s.label)}</button>{/each}
    </div>
  {/if}
  <div class="mods" class:one={parts.length > 3}>
    {#each parts as s (s.id)}
      <section class="mod" class:on={s.id === part}>
        <h4>{tl(s.label)}</h4>
        {#if s.choice}
          {@const ch = s.choice}
          <div class="chips" role="group" aria-label={tl(ch.label)}>
            {#each ch.options as o (o.value)}
              {@const cur = bag(now)[ch.key] ?? 0}
              {@const drawn = ch.key === 'osc' && machine === 'synth' && !!bag(now).drawn}
              {@const sel = !drawn && (cur === o.value || (cur === 'fatsawtooth' && o.value === 'sawtooth'))}
              <button class:sel aria-pressed={sel} onclick={() => set(withValue(now, ch.key, o.value))}>{tl(o.label)}</button>
            {/each}
            {#if ch.key === 'osc' && machine === 'synth' && bag(now).drawn}<button class="sel" aria-pressed="true">{tl('Drawn')}</button>{/if}
          </div>
        {/if}
        {#if s.knobs.length}
          <div class="knobs">
            {#each s.knobs as kn (kn.key)}
              {@const r = reading(now, kn.key)}
              <Knob label={tl(kn.label)} value={r.at} min={0} max={1} step={r.step} reset={reading(preset, kn.key).at} {color}
                format={(at) => sayValue(reading(turned(now, kn.key, at), kn.key).value, kn.show)} onChange={(at) => put(turned(now, kn.key, at), kn.key)} />
            {/each}
          </div>
        {/if}
      </section>
    {/each}
  </div>
</div>

<style>
  .panel { container-type: inline-size; display: flex; flex-direction: column; gap: var(--s-2); }
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .seg { display: flex; flex: 1 1 180px; padding: 2px; border-radius: var(--r-ctl); background: var(--surface-0); border: 1px solid var(--divider); }
  .seg button { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--text-2); padding: 0 4px; }
  .seg button.sel { background: var(--c); color: var(--on-track); font-weight: 600; }
  .do { flex: 1 1 auto; white-space: nowrap; }
  .views { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-2); }
  .view { position: relative; display: block; width: 100%; aspect-ratio: 240 / 110; background: var(--canvas); border: 1px solid var(--divider); border-radius: var(--r-ctl); overflow: hidden; }
  .view svg { display: block; width: 100%; height: 100%; }
  path { fill: none; stroke: var(--c); stroke-width: 1.2; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .front { stroke-width: 2; }
  .area { fill: var(--c); stroke: none; opacity: .18; }
  .open { opacity: .45; stroke-dasharray: 3 3; }
  .filter { touch-action: none; cursor: move; }
  .dot { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: var(--c); border: 3px solid var(--canvas); box-shadow: 0 0 0 1.5px var(--c); pointer-events: none; }
  .dragging .dot { transform: scale(1.3); }
  .mods { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: var(--s-2); }
  .mod { min-width: 0; display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-2); background: var(--surface-0); border: 1px solid var(--divider); border-top: 2px solid var(--c); border-radius: var(--r-ctl); }
  h4 { margin: 0; font-size: var(--fs-caption); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--text-2); }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chips button { flex: 1 1 auto; min-width: 0; padding: 0 10px; font-size: var(--fs-label); }
  .chips .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .knobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 10px 2px; }
  .jump { display: none; flex-wrap: wrap; gap: 4px; }
  .jump button { flex: 1 1 auto; padding: 0 10px; font-size: var(--fs-label); }
  .jump .sel { background: var(--c); color: var(--on-track); border-color: transparent; font-weight: 600; }
  @container (max-width: 560px) {
    .jump { display: flex; }
    .one .mod:not(.on) { display: none; }
  }
  @container (max-width: 330px) { .views { grid-template-columns: 1fr; } }
</style>
