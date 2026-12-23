<script lang="ts">
  /** The pictures of the articles: the moving ones of the site, and still ones for what those do not show. */
  import { tl } from '../../i18n.svelte';
  import { LFO_SHAPES, wave } from '../../lfo';
  import type { LfoShape } from '../../model';
  import type { ArtId } from '../../help/types';
  import DiagramClips from '../site/diagrams/DiagramClips.svelte';
  import DiagramSong from '../site/diagrams/DiagramSong.svelte';
  import DiagramSound from '../site/diagrams/DiagramSound.svelte';
  import DiagramSteps from '../site/diagrams/DiagramSteps.svelte';

  let { id }: { id: ArtId } = $props();

  const W = 128;
  /** Two cycles of a wave (eight of the random one), drawn with the function that the sound follows. */
  function path(shape: LfoShape): string {
    const cycles = shape === 'random' ? 8 : 2;
    return Array.from({ length: W + 1 }, (_, i) => {
      const x = Math.min(cycles - 1e-6, (i / W) * cycles);
      return `${i ? 'L' : 'M'}${i} ${(24 - 18 * wave(shape, x % 1, 'icon', Math.floor(x))).toFixed(1)}`;
    }).join('');
  }
  const WAVES = LFO_SHAPES.map((s) => ({ ...s, path: path(s.id) }));

  // [row, first step, steps, volume]
  const NOTES = [[4, 0, 4, 0.9], [2, 4, 2, 0.6], [3, 6, 2, 0.7], [1, 8, 6, 1], [2, 14, 2, 0.5]];
  const FX = ['EQ', 'Comp', 'Sat', 'Delay', 'Reverb'];
</script>

<figure class="art" class:moving={['clips', 'steps', 'song', 'sound'].includes(id)}>
  {#if id === 'clips'}<DiagramClips />
  {:else if id === 'steps'}<DiagramSteps />
  {:else if id === 'song'}<DiagramSong />
  {:else if id === 'sound'}<DiagramSound />
  {:else if id === 'waves'}
    <div class="waves">
      {#each WAVES as w (w.id)}
        <div><svg viewBox="0 0 {W} 48" aria-hidden="true"><line x2={W} y1="24" y2="24" class="mid" /><path d={w.path} class="line" /></svg><span>{tl(w.label)}</span></div>
      {/each}
    </div>
  {:else if id === 'roll'}
    <svg viewBox="0 0 400 190" role="img" aria-label={tl('A piano roll: keys at the left, notes as bars, their volume below')}>
      {#each Array(6) as _, r}
        <rect x="0" y={r * 22} width="30" height="21" class={r === 1 || r === 4 ? 'black' : 'white'} />
        <rect x="34" y={r * 22} width="366" height="21" class="lane" />
      {/each}
      {#each Array(17) as _, s}<line x1={34 + s * 22.8} x2={34 + s * 22.8} y1="0" y2="180" class="grid" class:beat={s % 4 === 0} />{/each}
      {#each NOTES as [r, s, n, v]}
        <rect x={35 + s * 22.8} y={r * 22 + 1} width={n * 22.8 - 3} height="19" rx="3" class="note" />
        <rect x={35 + s * 22.8 + n * 22.8 - 8} y={r * 22 + 1} width="5" height="19" rx="2" class="edge" />
        <rect x={35 + s * 22.8} y={180 - 40 * v} width="12" height={40 * v} rx="2" class="vel" />
      {/each}
    </svg>
    <figcaption>{tl('Drag the bright edge to change the length. The bars below are the volume.')}</figcaption>
  {:else if id === 'cycle'}
    <svg viewBox="0 0 400 96" role="img" aria-label={tl('A step set to 3:4 plays on the third of every four passes')}>
      {#each Array(8) as _, i}
        <rect x={i * 50 + 2} y="22" width="44" height="44" rx="6" class="pass" class:on={i % 4 === 2} />
        <text x={i * 50 + 24} y="49" text-anchor="middle" class:lit={i % 4 === 2}>{(i % 4) + 1}</text>
      {/each}
      <path d="M2 14 H196 M202 14 H396" class="span" />
      <text x="0" y="86" class="cap">3:4</text>
    </svg>
    <figcaption>{tl('A step set to 3:4 plays on the third of every four passes')}</figcaption>
  {:else if id === 'chain'}
    <ol class="chain">
      <li class="end">{tl('Sound')}</li>
      {#each FX as f}<li>{f}</li>{/each}
      <li class="end">{tl('Mixer')}</li>
    </ol>
  {/if}
</figure>

<style>
  .art { margin: 0; padding: var(--s-4); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 8px; }
  .moving { max-width: 460px; }
  svg { display: block; width: 100%; height: auto; }
  figcaption { margin-top: var(--s-2); font-size: 14px; color: var(--text-2); }
  .waves { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: var(--s-4); }
  .waves span { display: block; margin-top: 4px; font-size: 14px; text-align: center; }
  .line { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linejoin: round; }
  .mid { stroke: var(--divider); stroke-dasharray: 3 3; }
  .white { fill: #f4f4f4; stroke: var(--divider); } .black { fill: #222; stroke: var(--divider); }
  .lane { fill: var(--surface-2); }
  .grid { stroke: var(--divider); } .grid.beat { stroke: var(--text-3); }
  .note { fill: var(--track-0); } .edge { fill: var(--accent); } .vel { fill: var(--track-0); opacity: .7; }
  .pass { fill: var(--surface-2); stroke: var(--divider); } .pass.on { fill: var(--accent); stroke: var(--accent); }
  text { font: 700 16px var(--mono); fill: var(--text-2); } text.lit { fill: var(--on-accent); }
  .cap { font-size: 13px; }
  .span { stroke: var(--text-3); stroke-width: 1.5; }
  .chain { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 0; padding: 0; list-style: none; font: 600 14px var(--mono); }
  .chain li { position: relative; padding: 8px 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 6px; }
  .chain li + li::before { content: '→'; position: absolute; left: -17px; color: var(--accent); }
  .chain .end { background: none; border-style: dashed; }
</style>
