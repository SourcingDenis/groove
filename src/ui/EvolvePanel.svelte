<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import { describe, mulberry32, nextGeneration, randomPatch, type LabKind } from '../lab/genome';
  import type { Key, Track } from '../model';
  import { diatonicTriad, snapToScale } from '../notes';
  import { getPreset, type VoiceConfig } from '../presets';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';

  interface Props {
    track: Track;
    index: number;
    keySig: Key;
    store: Store;
    engine: Engine;
    onSave: (name: string, cfg: VoiceConfig) => void;
  }
  let { track, index, keySig, store, engine, onSave }: Props = $props();

  const SIZE = 8;
  let tiles = $state<VoiceConfig[]>([]);
  let liked = $state<boolean[]>([]);
  let sel = $state(-1);
  let gen = $state(0);
  let amount = $state(0.4);
  let saved = $state(false);

  // another track (or another kind of sound) starts a fresh breeding table
  $effect(() => {
    void index;
    tiles = [];
    liked = [];
    sel = -1;
    gen = 0;
    saved = false;
  });

  const seed = () => mulberry32((Math.random() * 2 ** 32) >>> 0);
  const current = (): VoiceConfig => track.patch ?? getPreset(track.kind, track.preset).config;

  /** a note that suits the track, in the project's key */
  function probe(): number[] {
    const r = keySig.root;
    switch (track.kind) {
      case 'bass': return [snapToScale(36 + r, keySig)];
      case 'lead': return [snapToScale(60 + r, keySig)];
      case 'chord': return diatonicTriad(57 + r, keySig);
      case 'bell': return [snapToScale(72 + r, keySig)];
      default: return [];
    }
  }

  function hear(i: number) {
    sel = i;
    saved = false;
    void engine.auditionPatch(index, tiles[i], probe());
  }

  function start(from: 'current' | 'random') {
    const rng = seed();
    tiles = from === 'current'
      ? nextGeneration([current()], SIZE, Math.max(amount, 0.5), rng, 1)
      : Array.from({ length: SIZE }, () => randomPatch(track.kind as LabKind, rng));
    liked = tiles.map(() => false);
    sel = -1;
    gen = 1;
  }

  function breed() {
    const hearts = tiles.filter((_, i) => liked[i]);
    const parents = hearts.length ? hearts : tiles;
    tiles = nextGeneration(parents, SIZE, amount, seed(), hearts.length);
    liked = tiles.map((_, i) => i < hearts.length);
    sel = -1;
    gen += 1;
    saved = false;
  }

  const likedCount = $derived(liked.filter(Boolean).length);
</script>

<div class="evolve">
  <p class="hint">{tl('Tap a tile to hear it, ♥ the ones you like, then Breed: the next generation is made from your favourites.')}</p>

  {#if track.patch}
    <div class="custom">
      <span>{tl('This track plays an evolved sound.')}</span>
      <button onclick={() => store.setPatch(index, null)}>{tl('Back to preset')}</button>
    </div>
  {/if}

  {#if !tiles.length}
    <div class="row2">
      <button onclick={() => start('current')}>{tl('Start from current sound')}</button>
      <button onclick={() => start('random')}>{tl('Start from random')}</button>
    </div>
  {:else}
    <span class="lbl">{tl('Generation {n}', { n: gen })}</span>
    <div class="tiles">
      {#each tiles as cfg, i}
        <div class="tile">
          <button class="play" class:sel={sel === i} aria-pressed={sel === i} aria-label={tl('Sound {n}: play', { n: i + 1 })} onclick={() => hear(i)}>
            <b>{i + 1}</b><small>{describe(cfg)}</small>
          </button>
          <button class="heart" class:on={liked[i]} aria-pressed={liked[i]} aria-label={tl('Like sound {n}', { n: i + 1 })} onclick={() => (liked[i] = !liked[i])}><Icon name="heart" fill={liked[i]} size={18} /></button>
        </div>
      {/each}
    </div>
    <Slider label={tl('Mutation')} value={amount} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => (amount = v)} />
    <div class="row2">
      <button class="primary" onclick={breed}>{tl('Breed')}{#if likedCount}&nbsp;(<Icon name="heart" fill />&nbsp;{likedCount}){/if}</button>
      <button onclick={() => start('random')}>{tl('Start from random')}</button>
    </div>
    <div class="row2">
      <button disabled={sel < 0} onclick={() => { store.setPatch(index, tiles[sel]); }}>{tl('Use this sound')}</button>
      <button disabled={sel < 0 || saved} onclick={() => { onSave(`${tl('Evolved')} ${gen}.${sel + 1}`, tiles[sel]); saved = true; }}>{saved ? tl('Saved') : tl('Save to My presets')}</button>
    </div>
  {/if}
</div>

<style>
  .evolve { display: flex; flex-direction: column; gap: 6px; }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .custom { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center; font-size: var(--fs-body); }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .row2 button { min-width: 0; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .tile { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .play { min-width: 0; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; padding: 0 2px; }
  .play b { font-size: var(--fs-title); }
  .play small { font-size: var(--fs-label); color: inherit; opacity: 0.8; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .heart { min-width: 0; font-size: var(--fs-value); }
  .heart.on { color: var(--on); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
</style>
