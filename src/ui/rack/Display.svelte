<script lang="ts">
  /** One bar of a device on 16 steps: rows of pads for drums, notes for the rest. The light column is the step that is heard. */
  import { STEPS, type Project } from '../../model';
  import { noteName } from '../../notes';
  import { barNotes, isKit, pads, type Lane, type Unit } from '../../rack';
  import { tl } from '../../i18n.svelte';

  interface Props { project: Project; unit: Unit; lanes: Lane[]; onMute: (track: number) => void }
  let { project, unit, lanes, onMute }: Props = $props();
  const kit = $derived(isKit(unit));
  const main = $derived(lanes[0]);
  const roll = $derived(kit ? null : barNotes(project, main));
  const sampler = $derived(unit.kind === 'sampler');
  /** few pitches are drawn as if there were more, so that one note is not a slab */
  const span = $derived(roll ? Math.max(sampler ? 1 : 8, roll.hi - roll.lo + 1) : 1);
  const top = $derived(roll ? roll.hi + (span - (roll.hi - roll.lo + 1)) / 2 : 0);
  const name = (n: number) => (sampler ? String(n + 1) : noteName(n));
</script>

<div class="gutter" class:kit>
  {#if kit}
    {#each lanes as l (l.track)}
      {@const t = project.tracks[l.track]}
      <button class:off={t.muted} aria-pressed={t.muted} aria-label={tl('Mute {name}', { name: t.name })} title={tl('Mute {name}', { name: t.name })} onclick={() => onMute(l.track)}>{t.name}</button>
    {/each}
  {:else if roll && roll.notes.length}
    <span>{name(roll.hi)}</span>{#if roll.lo !== roll.hi}<span>{name(roll.lo)}</span>{/if}
  {/if}
</div>
<div class="screen" class:kit aria-hidden="true">
  {#if kit}
    {#each lanes as l (l.track)}
      <div class="row" class:mute={project.tracks[l.track].muted}>
        {#each pads(project, l) as v, i}
          <i class:none={v === null} class:hit={!!v} class:now={l.at >= 0 && l.at % STEPS === i} class:beat={i % 4 === 0} style:--v={v || null}></i>
        {/each}
      </div>
    {/each}
  {:else if roll}
    <div class="grid"></div>
    {#if main.len < (main.bar + 1) * STEPS}<div class="past" style:left={`${((main.len - main.bar * STEPS) / STEPS) * 100}%`}></div>{/if}
    {#if main.at >= 0}<div class="head" style:left={`${((main.at % STEPS) / STEPS) * 100}%`}></div>{/if}
    {#each roll.notes as n}
      <b class:on={n.on} style:left={`${(n.x / STEPS) * 100}%`} style:width={`calc(${(n.w / STEPS) * 100}% - 2px)`} style:top={`${((top - n.pitch) / span) * 100}%`} style:height={`max(4px, calc(${100 / span}% - 1px))`} style:--v={n.vel}></b>
    {/each}
  {/if}
</div>

<style>
  .gutter { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; min-width: 0; padding: 3px 0; font-size: var(--fs-caption); line-height: 14px; color: var(--text-2); }
  .gutter.kit { gap: 2px; align-items: stretch; }
  .gutter button { flex: 1 1 0; min-height: 16px; min-width: 0; padding: 0 2px; border: 0; background: none; font-size: var(--fs-caption); line-height: 16px; text-align: right; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gutter button:hover { background: var(--surface-3); }
  .gutter button.off { color: var(--text-2); text-decoration: line-through; }
  .screen { position: relative; min-width: 0; min-height: 64px; border-radius: 3px; background: var(--surface-0); box-shadow: inset 0 0 0 1px var(--divider); overflow: hidden; }
  .screen.kit { display: flex; flex-direction: column; gap: 2px; padding: 3px 0; }
  .row { flex: 1 1 0; min-height: 16px; display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); }
  i { margin: 0 1px; border-radius: 2px; background: var(--surface-2); }
  i.beat { background: var(--surface-3); }
  i.none { background: none; }
  i.now { background: color-mix(in srgb, var(--on) 40%, var(--surface-2)); }
  i.hit { background: color-mix(in srgb, var(--c) calc(35% + var(--v) * 50%), var(--surface-1)); }
  i.hit.now { background: var(--on); }
  .mute i.hit { opacity: .35; }
  .grid { position: absolute; inset: 0; background: repeating-linear-gradient(90deg, var(--divider) 0 1px, transparent 1px 25%); }
  .past { position: absolute; top: 0; bottom: 0; right: 0; background: var(--surface-2); }
  .head { position: absolute; top: 0; bottom: 0; width: 6.25%; background: color-mix(in srgb, var(--on) 28%, transparent); }
  b { position: absolute; margin-left: 1px; border-radius: 2px; background: color-mix(in srgb, var(--c) calc(35% + var(--v) * 50%), var(--surface-0)); }
  b.on { background: var(--on); }
</style>
