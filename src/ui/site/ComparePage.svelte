<script lang="ts">
  /**
   * `#/compare`: two melodies over one backing, and which is better (lab/compare.ts). What they were is told after the
   * round only. For who works on the critic: nothing on the site leads here, the answers stay in the browser until copied.
   */
  import { onMount } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { newSeed, STYLES } from '../../lab/generate';
  import { answerOf, clear, hear, loadSaved, question, ROUND, save, tally, type Choice, type From, type Question, type Saved, type Score } from '../../lab/compare';
  import { ChainPlayer, lapOf, prerender, type Playing } from './chainplayer';
  import { audible, audio, closeAudio } from './mine.svelte';
  import SiteBar from './SiteBar.svelte';

  type Side = 'a' | 'b';
  interface Shown { q: Question; a: Playing; b: Playing }

  let saved = $state.raw<Saved>(loadSaved() ?? { v: 1, seed: newSeed(), at: 0, answers: [] });
  let now = $state.raw<Shown | null>(null);
  let side = $state<Side>('a');
  let playing = $state(false);
  let step = $state(-1);
  /** steps heard of each */
  let heard = $state({ a: 0, b: 0 });
  let copied = $state('');
  let raw = $state('');

  const over = $derived(saved.at >= ROUND);
  const lap = $derived(now ? lapOf(now.a) : 32);
  const ready = $derived(heard.a >= lap && heard.b >= lap);

  let player: ChainPlayer | null = null;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next: { seed: number; n: number; made: Shown } | null = null;

  function make(seed: number, n: number): Shown {
    if (next?.seed === seed && next.n === n) return next.made;
    const q = question(seed, n);
    const made = { q, a: { project: hear(q, 'a'), scene: 0 }, b: { project: hear(q, 'b'), scene: 0 } };
    next = { seed, n, made };
    return made;
  }

  /** Shows the question the round has come to; the one after it is made while this one is listened to. */
  function show(play: boolean) {
    clearTimeout(timer);
    heard = { a: 0, b: 0 };
    side = 'a';
    if (over) { now = null; return; }
    const { seed, at } = saved;
    now = null;
    // the screen first: a question takes a moment to write
    timer = setTimeout(() => {
      now = make(seed, at);
      if (play) start('a');
      timer = setTimeout(() => {
        if (at + 1 >= ROUND) return;
        const ahead = make(seed, at + 1);
        prerender(ahead.a, rate);
        prerender(ahead.b, rate);
      }, 600);
    }, 30);
  }

  let rate = 48000;
  function follow() {
    const at = player?.step() ?? -1;
    if (at !== step) {
      if (at >= 0) heard[side]++;
      step = at;
    }
    if (player?.playing) frame = requestAnimationFrame(follow);
  }
  /** Changing sides keeps the place in the bar: only the melody is another. */
  function start(which: Side) {
    if (!now) return;
    const ctx = audio();
    rate = ctx.sampleRate;
    side = which;
    prerender(now.a, rate);
    prerender(now.b, rate);
    player ??= new ChainPlayer(ctx, () => now![side]);
    playing = true;
    if (player.playing) return;
    player.play();
    cancelAnimationFrame(frame);
    follow();
  }
  function stop() {
    player?.stop();
    cancelAnimationFrame(frame);
    playing = false;
    step = -1;
  }
  const press = (which: Side) => (playing && side === which ? stop() : start(which));

  function vote(choice: Choice) {
    if (!now || !ready) return;
    stop();
    saved = { ...saved, at: saved.at + 1, answers: [...saved.answers, answerOf(saved.seed, now.q, choice)] };
    save(saved);
    show(true);
    if (over) scrollTo(0, 0);
  }

  function again() {
    saved = { ...saved, seed: newSeed(), at: 0 };
    save(saved);
    copied = raw = '';
    show(false);
    scrollTo(0, 0);
  }

  async function copy() {
    const text = JSON.stringify(saved.answers);
    try {
      await navigator.clipboard.writeText(text);
      copied = tl('Copied');
    } catch {
      // no right to the clipboard here: the text itself, to be taken by hand
      raw = text;
    }
  }

  const sum = $derived(tally(saved.answers));
  const shapeName = (id: string) => tl(STYLES.melody.find((s) => s.id === id)?.label ?? id);
  const SOURCE: Record<From, string> = { made: 'Generator', library: 'Phrase library', walked: 'Learnt habits' };
  const rows = $derived([
    { title: tl('Shapes the critic marks down'), note: tl('Won against the other shapes'), rows: Object.entries(sum.shapes).map(([id, s]) => ({ name: shapeName(id), s })) },
    { title: tl('Where a melody comes from'), note: tl('Won against the other sources'), rows: Object.entries(sum.sources).map(([id, s]) => ({ name: tl(SOURCE[id as From]), s })) },
  ]);
  const verdict = (s: Score) => (!clear(s) ? tl('too early to tell') : s.won > s.lost ? tl('liked more') : tl('liked less'));

  onMount(() => {
    show(false);
    return () => {
      clearTimeout(timer);
      stop();
      player = null;
      closeAudio();
    };
  });
</script>

<svelte:document onvisibilitychange={() => { if (document.visibilityState === 'hidden') stop(); else if (playing && !audible()) stop(); }} />

<SiteBar />

<main>
  {#if !over}
    <header>
      <h1>{tl('Which melody is better?')}</h1>
      <p>{tl('The beat, bass and chords are the same. Only the melody changes. Hear both to the end, then choose.')}</p>
    </header>

    <div class="bar" role="progressbar" aria-label={tl('Question {n} of {all}', { n: saved.at + 1, all: ROUND })} aria-valuemin={0} aria-valuemax={ROUND} aria-valuenow={saved.at}><i style:width="{(saved.at / ROUND) * 100}%"></i></div>
    <p class="count">{tl('Question {n} of {all}', { n: saved.at + 1, all: ROUND })}</p>

    <div class="sides">
      {#each ['a', 'b'] as const as s (s)}
        {@const on = playing && side === s}
        <button class="side" class:on disabled={!now} aria-pressed={on} aria-label={on ? tl('Stop') : tl('Hear {side}', { side: s.toUpperCase() })} onclick={() => press(s)}>
          <b>{s.toUpperCase()}</b>
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d={on ? 'M6 6h12v12H6z' : 'M8 5.5v13l10.5-6.5z'} /></svg>
          <span class="heard"><i style:width="{Math.min(1, heard[s] / lap) * 100}%"></i></span>
        </button>
      {/each}
    </div>

    <div class="votes" role="group" aria-label={tl('Your choice')}>
      <button disabled={!ready} onclick={() => vote('a')}>{tl('{side} is better', { side: 'A' })}</button>
      <button disabled={!ready} onclick={() => vote('same')}>{tl('No difference')}</button>
      <button disabled={!ready} onclick={() => vote('b')}>{tl('{side} is better', { side: 'B' })}</button>
    </div>
    <p class="hint" aria-live="polite">{ready ? tl('Trust the first impression.') : tl('The choice opens when both have been heard once.')}</p>
  {:else}
    <header>
      <h1>{tl('The round is over')}</h1>
      <p>{tl('Answers in all: {n}. More rounds make the picture surer.', { n: saved.answers.length })}</p>
    </header>

    <section>
      <h2>{tl('The critic and you')}</h2>
      <p>{#if sum.critic.won + sum.critic.lost}{tl('It agreed with you in {n} of {all}.', { n: sum.critic.won, all: sum.critic.won + sum.critic.lost })}{/if}
        {!clear(sum.critic) ? tl('That is still too few to tell from chance.') : sum.critic.won > sum.critic.lost ? tl('That is more than chance.') : tl('It hears the opposite of what you do.')}</p>
      {#if sum.steady.of}<p>{tl('Questions that came back and got the same answer: {n} of {all}.', { n: sum.steady.same, all: sum.steady.of })}</p>{/if}
    </section>

    {#each rows as t (t.title)}
      <section>
        <h2>{t.title}</h2>
        <table>
          <caption>{t.note}</caption>
          <thead><tr><th scope="col"></th><th scope="col">{tl('Won')}</th><th scope="col">{tl('Lost')}</th><th scope="col">{tl('Same')}</th></tr></thead>
          <tbody>
            {#each t.rows as r (r.name)}
              <tr><th scope="row">{r.name}<small>{verdict(r.s)}</small></th><td>{r.s.won}</td><td>{r.s.lost}</td><td>{r.s.same}</td></tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/each}

    <div class="end">
      <button class="primary" onclick={again}>{tl('Another round')}</button>
      <button onclick={copy}>{copied || tl('Copy the answers')}</button>
    </div>
    {#if raw}<textarea readonly rows="6" aria-label={tl('Answers')} onfocus={(e) => e.currentTarget.select()}>{raw}</textarea>{/if}
    <p class="hint">{tl('The answers are kept in this browser only. They change nothing in the app.')}</p>
  {/if}
</main>

<style>
  main { max-width: 640px; min-height: 80dvh; margin: 0 auto; padding: 0 var(--pad) 96px; }
  header { padding: var(--s-4) 0; }
  h1 { margin: 0; font: 700 clamp(28px, 7vw, 44px)/1.08 var(--font); letter-spacing: -0.03em; text-wrap: balance; }
  h2 { margin: 0 0 var(--s-2); font: 700 var(--fs-display)/1.2 var(--font); }
  header p, section p { margin: var(--s-2) 0 0; font-size: var(--fs-title); line-height: 1.5; color: var(--text-2); }
  .bar { height: 4px; overflow: hidden; background: var(--surface-3); border-radius: 2px; }
  .bar i, .heard i { display: block; height: 100%; background: var(--now); }
  .count { margin: var(--s-2) 0 var(--s-4); font: var(--fs-label) var(--mono); color: var(--text-2); }
  .sides { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-3); }
  .side { display: grid; justify-items: center; align-content: center; gap: var(--s-3); min-height: 180px; padding: var(--s-4); border-radius: var(--r-panel); }
  .side b { font: 700 clamp(40px, 12vw, 56px)/1 var(--mono); }
  .side.on { outline: 2px solid var(--now); outline-offset: -2px; }
  .heard { width: 100%; height: 4px; overflow: hidden; background: var(--surface-3); border-radius: 2px; }
  .votes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-2); margin-top: var(--s-4); }
  .votes button { min-height: 56px; padding: var(--s-1); font: 600 var(--fs-body)/1.2 var(--font); }
  .hint { margin: var(--s-3) 0 0; font-size: var(--fs-body); line-height: 1.5; color: var(--text-2); text-align: center; }
  section { padding: var(--s-4) 0; border-top: 1px solid var(--divider); }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-body); }
  caption { padding-bottom: var(--s-2); text-align: left; color: var(--text-2); }
  th, td { padding: var(--s-2) var(--s-1); text-align: right; font-weight: 400; border-top: 1px solid var(--divider); }
  thead th { color: var(--text-2); border: 0; }
  tbody th { text-align: left; }
  td { font-family: var(--mono); }
  small { display: block; font-size: var(--fs-label); color: var(--text-2); }
  .end { display: flex; flex-wrap: wrap; gap: var(--s-2); margin-top: var(--s-4); }
  .end button { flex: 1 1 200px; min-height: 56px; font: 700 var(--fs-title) var(--font); }
  textarea { box-sizing: border-box; width: 100%; margin-top: var(--s-3); font: var(--fs-label) var(--mono); }
</style>
