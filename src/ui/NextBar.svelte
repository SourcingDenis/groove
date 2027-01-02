<script lang="ts">
  import { used } from '../analytics';
  import { tl } from '../i18n.svelte';
  import type { NextStep, StepId } from '../next';
  import Icon from './Icon.svelte';
  import Sign from './Sign.svelte';
  import { mixing } from './mixHelp.svelte';

  /** One suggestion for this project (src/next.ts): what it lacks, why, and a button that does it. */
  interface Props {
    step: NextStep;
    /** the way into Ableton Live stands beside the link (a computer) */
    live: boolean;
    busy: boolean;
    onDo: (step: NextStep) => void;
    onLive: () => void;
    onSkip: (id: StepId) => void;
    onClose: () => void;
  }
  let { step, live, busy, onDo, onLive, onSkip, onClose }: Props = $props();

  const words = $derived.by((): { what: string; why: string; go: string } => {
    switch (step.id) {
      case 'beat': return { what: tl('Start with a beat'), why: tl('Everything else will lean on it.'), go: tl('Make a beat') };
      case 'bass': return { what: tl('There is no bass yet'), why: tl('It is written to fit what already plays.'), go: tl('Write a bass') };
      case 'chords': return { what: tl('There are no chords yet'), why: tl('They set the mood of the track.'), go: tl('Write chords') };
      case 'melody': return { what: tl('There is no melody yet'), why: tl('One line that stays in the head.'), go: tl('Write a melody') };
      case 'song': return { what: tl('The clips are not a song yet'), why: tl('Groove lays them out from an intro to an ending. Your clips stay as they are.'), go: tl('Make a song') };
      case 'longer': return { what: tl('The song lasts only {n} s', { n: step.seconds }), why: tl('Repeat a part or add another one.'), go: tl('Go to the song') };
      case 'break': return { what: tl('The song never changes'), why: tl('Without drums for one bar, their return is heard.'), go: tl('Take the drums out for a bar') };
      case 'mix': return { what: tl('Time to balance the mix'), why: tl('Groove listens to every track and sets the faders.'), go: mixing.busy ? tl('Listening…') : tl('Balance the mix') };
      case 'share': return { what: tl('The track is ready to go out'), why: live ? tl('Send it to a friend or go on in Ableton Live.') : tl('Send a link or save the audio.'), go: live ? tl('Share a link to this beat') : tl('Share and export') };
    }
  });
  const off = $derived((step.id === 'mix' && mixing.busy) || (step.id === 'share' && busy));
  const count = (what: string) => used('next', `${step.id}_${what}`);
</script>

<section class="next" aria-label={tl('What next?')}>
  <p><b>{words.what}</b> <span>{words.why}</span></p>
  <div class="acts">
    {#if step.id === 'share' && live}<button class="go" disabled={off} onclick={() => { count('live'); onLive(); }}>{tl('Export to Ableton Live')}</button>{/if}
    <button class="go" disabled={off} aria-busy={step.id === 'mix' && mixing.busy} onclick={() => { count('do'); onDo(step); }}>{#if step.id === 'mix' && mixing.busy}<Sign name="faders" size={18} plain />&nbsp;{/if}{words.go}</button>
    <button class="skip" disabled={off} onclick={() => { count('skip'); onSkip(step.id); }}>{tl('Not now')}</button>
  </div>
  <button class="x" aria-label={tl('Close the suggestions')} title={tl('Close the suggestions')} onclick={() => { count('close'); onClose(); }}><Icon name="close" /></button>
</section>

<style>
  .next { display: flex; align-items: center; gap: 4px 12px; padding: 4px 4px 4px 12px; border-radius: var(--r-panel); background: var(--surface-2); --key: var(--surface-3); font-size: var(--fs-label); line-height: 1.35; }
  p { flex: 1 1 auto; min-width: 0; margin: 0; }
  p span { color: var(--text-2); }
  .acts { flex: 0 0 auto; display: flex; align-items: center; gap: 4px; }
  .go { padding: 0 14px; font-weight: 600; background: var(--on); color: var(--on-text); }
  .skip, .x { background: transparent; }
  .x { flex: 0 0 auto; }
  /* a phone: the words, and the buttons under them */
  @media (max-width: 699px) {
    .next { display: grid; grid-template-columns: minmax(0, 1fr) auto; margin: 6px 0; padding: 4px 4px 6px 12px; }
    .acts { grid-column: 1 / -1; grid-row: 2; }
    .acts .go { flex: 0 1 auto; min-width: 0; }
  }
  /* sideways a phone has no height to spare */
  @media (orientation: landscape) and (max-height: 500px) { .next { display: none; } }
</style>
