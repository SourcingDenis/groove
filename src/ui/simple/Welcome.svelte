<script lang="ts">
  /**
   * The phone's first screen: "What shall we start with?". Three ways in (a style that plays at once, the
   * step-by-step guide, a hummed idea) instead of a lecture. The first run only; the choices are made by App (it owns the library and engine).
   */
  import { onMount } from 'svelte';
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import { GENRES, type Genre } from '../../lab/starter';
  import Icon from '../Icon.svelte';
  import Logo from '../Logo.svelte';

  interface Props {
    /** start the project in this style and play it; runs inside the tap, so it can unlock audio */
    onStyle: (genre: Genre) => void | Promise<void>;
    onIdeas: () => void;
    /** build a beat part by part */
    onGuide: () => void;
    onTour: () => void;
    onSkip: () => void;
  }
  let { onStyle, onIdeas, onGuide, onTour, onSkip }: Props = $props();

  /** the style being started: the others wait, a second tap must not make a second project */
  let busy = $state<string | null>(null);
  async function pick(g: Genre) {
    if (busy) return;
    busy = g.id;
    try { await onStyle(g); } finally { busy = null; }
  }

  let title: HTMLHeadingElement | undefined = $state();
  onMount(() => title?.focus({ preventScroll: true }));
</script>

<div class="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title" data-welcome>
  <header>
    <span class="brand"><Logo size={28} /> Groove</span>
    <button class="lang" onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')} aria-label={tl('Switch language')}>{i18n.lang === 'uk' ? 'EN' : 'UA'}</button>
  </header>

  <div class="body">
    <h1 id="welcome-title" tabindex="-1" bind:this={title}>{tl('What shall we start with?')}</h1>

    <section aria-labelledby="welcome-styles">
      <div class="sechead">
        <h2 id="welcome-styles">{tl('Pick a style')}</h2>
        <p class="sub">{tl('Tap one to hear it')}</p>
      </div>
      <div class="styles" aria-busy={busy !== null}>
        {#each GENRES as g (g.id)}
          <button class="style" class:busy={busy === g.id} disabled={busy !== null && busy !== g.id} onclick={() => void pick(g)}>
            <b>{tl(g.label)}</b>
            <small>{g.bpm} BPM</small>
          </button>
        {/each}
      </div>
    </section>

    <button class="card" disabled={busy !== null} onclick={onGuide}>
      <span class="ico"><Icon name="spark" size={22} /></span>
      <span class="txt"><b>{tl('Build a beat step by step')}</b><small>{tl('Drums, bass, chords, melody, song: you choose by ear.')}</small></span>
    </button>
    <button class="card" disabled={busy !== null} onclick={onIdeas}>
      <span class="ico"><Icon name="mic" size={22} /></span>
      <span class="txt"><b>{tl('Hum or record an idea')}</b><small>{tl('Catch a phrase, then build on it.')}</small></span>
    </button>
  </div>

  <footer>
    <button class="link" disabled={busy !== null} onclick={onSkip}>{tl('Skip')}</button>
    <button class="link" disabled={busy !== null} onclick={onTour}>{tl('30-second tour')}</button>
  </footer>
</div>

<style>
  /* three answers and the way out fit a 360 x 640 screen without scrolling; shorter ones scroll the middle */
  .welcome {
    position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; background: var(--surface-0); color: var(--text-1);
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  header { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; min-height: 52px; padding: 0 var(--s-4); }
  .brand { display: inline-flex; align-items: center; gap: var(--s-2); font-weight: 700; font-size: var(--fs-value); letter-spacing: -0.02em; }
  .lang { min-width: var(--ctl); min-height: var(--ctl); padding: 0 var(--s-3); background: transparent; border-color: var(--border); color: var(--text-1); font-weight: 600; font-size: var(--fs-body); }
  .body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 0 var(--s-4) var(--s-3); display: flex; flex-direction: column; gap: var(--s-2); }
  h1 { margin: 0 0 var(--s-1); font-size: var(--fs-display); line-height: 1.2; font-weight: 700; outline: none; }
  .sechead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--s-3); margin-bottom: var(--s-2); }
  h2 { margin: 0; font-size: var(--fs-title); font-weight: 600; }
  .sub { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .styles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-2); }
  .style {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 52px; padding: 6px var(--s-1);
    background: var(--surface-2); border-color: transparent; color: var(--text-1); text-align: center; line-height: 1.15;
  }
  .style b { font-size: var(--fs-body); font-weight: 600; overflow-wrap: break-word; hyphens: auto; max-width: 100%; }
  .style small { font-size: var(--fs-caption); color: var(--text-2); font-variant-numeric: tabular-nums; }
  .style.busy { background: var(--accent); color: var(--on-accent); }
  .style.busy small { color: inherit; }
  .card {
    display: flex; align-items: center; gap: var(--s-3); min-height: 60px; padding: var(--s-2) var(--s-3); text-align: left;
    background: var(--surface-1); border-color: var(--divider); border-radius: var(--r-panel); color: var(--text-1);
  }
  .ico { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%; background: var(--surface-2); color: var(--accent); }
  .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .txt b { font-size: var(--fs-title); font-weight: 600; }
  .txt small { font-size: var(--fs-label); color: var(--text-2); }
  footer { flex: 0 0 auto; display: flex; justify-content: space-between; gap: var(--s-2); padding: var(--s-1) var(--s-3) var(--s-2); border-top: 1px solid var(--divider); }
  .link { min-height: 48px; padding: 0 var(--s-3); background: transparent; border-color: transparent; color: var(--text-2); font-size: var(--fs-title); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
  button:disabled { opacity: .55; }
  .style.busy:disabled { opacity: 1; }
  @media (max-width: 359px) {
    .style b { font-size: var(--fs-label); }
    .link { font-size: var(--fs-body); }
  }
  /* sideways: six styles to a row and the two other answers side by side, so it still needs no scrolling */
  @media (orientation: landscape) and (max-height: 500px) {
    header { min-height: 44px; }
    .body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-content: start; }
    h1, section { grid-column: 1 / -1; }
    .styles { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .link { min-height: 44px; }
  }
</style>
