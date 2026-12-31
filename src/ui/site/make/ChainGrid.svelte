<script lang="ts">
  /** The four parts of the track as they are: a lane per part, its notes drawn where they sound, and the playhead. */
  import { tl } from '../../../i18n.svelte';
  import type { Project } from '../../../model';
  import { ROLES, type PageRole } from '../../../lab/chain';
  import { roleTracks } from '../../../lab/guide';

  let { project, scene, steps, head, done, fresh, onRoll }: {
    project: Project;
    /** the scene that is drawn */
    scene: number;
    /** how much of it: a phrase */
    steps: number;
    /** step of the drawn scene that is heard, -1 for none */
    head: number;
    /** how many links are done */
    done: number;
    /** the lane that has just been written */
    fresh: PageRole | null;
    onRoll: (role: PageRole) => void;
  } = $props();

  const NAMES: Record<PageRole, string> = { beat: 'Beat', bass: 'Bass', chords: 'Chords', lead: 'Melody' };
  const H = 40;

  interface Mark { x: number; y: number; w: number; h: number; o: number }

  const lanes = $derived(ROLES.map((role, i) => {
    const pt = project.patterns[scene];
    const tracks = roleTracks(project, role);
    const marks: Mark[] = [];
    const rows = tracks.map((t) => (i < done && pt.has[t] ? Array.from({ length: steps }, (_, s) => pt.steps[t][s % (pt.trackLen[t] || pt.length)]) : []));
    if (role === 'beat') {
      // a line per drum, the kick lowest
      const h = H / Math.max(1, tracks.length);
      rows.forEach((row, k) => row.forEach((s, x) => {
        if (s?.on) marks.push({ x: x + 0.08, y: H - (k + 1) * h + 1.5, w: 0.84, h: h - 3, o: 0.35 + s.vel * 0.65 });
      }));
    } else {
      const notes = rows.flat().flatMap((s) => (s?.on ? s.notes : []));
      const low = Math.min(...notes), span = Math.max(7, Math.max(...notes) - low);
      rows.forEach((row) => row.forEach((s, x) => {
        if (!s?.on) return;
        for (const n of s.notes) marks.push({ x: x + 0.08, y: 2 + (1 - (n - low) / span) * (H - 8), w: Math.min(steps - x, s.len ?? 1) - 0.16, h: 4, o: 0.45 + s.vel * 0.55 });
      }));
    }
    return { role, marks, color: `var(--track-${(tracks[0] ?? i) % 8})`, on: i < done };
  }));
</script>

<ol class="grid" class:low={done > 4}>
  {#each lanes as l, i (l.role)}
    <li class:on={l.on} class:fresh={fresh === l.role} class:next={i === done} style="--c:{l.color}">
      <span class="name">{tl(NAMES[l.role])}</span>
      <span class="lane">
        <svg viewBox="0 0 {steps} {H}" preserveAspectRatio="none" aria-hidden="true">
          {#each Array.from({ length: steps / 16 - 1 }, (_, i) => (i + 1) * 16) as x (x)}<line x1={x} x2={x} y1="0" y2={H} class:bar={x * 2 === steps} />{/each}
          {#each l.marks as m, k (k)}<rect x={m.x} y={m.y} width={m.w} height={m.h} opacity={m.o} />{/each}
        </svg>
        {#if head >= 0 && l.on}<i class="head" style:left="{(head % steps) / steps * 100}%"></i>{/if}
      </span>
      {#if l.on}
        <button class="roll" onclick={() => onRoll(l.role)} aria-label={tl('Another {part}', { part: tl(NAMES[l.role]).toLocaleLowerCase() })}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="9" cy="9" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="15" cy="15" r="1.6" /></svg>
        </button>
      {:else}<span class="roll" aria-hidden="true">{i + 1}</span>{/if}
    </li>
  {/each}
</ol>

<style>
  .grid { display: grid; gap: var(--s-2); margin: 0; padding: 0; list-style: none; }
  li { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) var(--ctl); gap: var(--s-2); align-items: end; }
  .name { grid-column: 1 / -1; font: 600 var(--fs-caption) var(--font); color: var(--text-2); line-height: 1; }
  .on .name { color: var(--c); }
  .next .name { color: var(--now); }
  .lane { position: relative; display: block; height: clamp(40px, 7.2dvh, 64px); overflow: hidden; background: var(--surface-1); border: 1px solid transparent; border-radius: var(--r-cell); }
  .next .lane { border: 1px dashed color-mix(in srgb, var(--now) 60%, transparent); }
  .lane svg { display: block; width: 100%; height: 100%; }
  line { stroke: var(--divider); stroke-width: 1; vector-effect: non-scaling-stroke; }
  line.bar { stroke: var(--text-3); }
  rect { fill: var(--c); }
  .head { position: absolute; top: 0; bottom: 0; width: max(3px, calc(100% / 128)); background: color-mix(in srgb, var(--text-1) 16%, transparent); border-left: 2px solid var(--text-1); box-sizing: border-box; }
  .roll { display: grid; place-items: center; width: var(--ctl); height: clamp(40px, 7.2dvh, 64px); min-height: 0; padding: 0; color: var(--text-1); }
  .roll svg rect, .roll svg circle { fill: currentColor; }
  .roll svg rect { fill: none; }
  span.roll { font: 600 var(--fs-body) var(--mono); color: var(--text-3); }
  .next span.roll { color: var(--now); }
  /* the new part is drawn in from the left, the way it is read */
  .fresh .lane svg { animation: draw .5s cubic-bezier(.2, .8, .25, 1); }
  /* the variations and the song need the room */
  .low .lane, .low .roll { height: clamp(36px, 5.6dvh, 64px); min-height: 0; }
  .low li { row-gap: var(--s-1); }
  @keyframes draw { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
  @media (prefers-reduced-motion: reduce) { .fresh .lane svg { animation: none; } }
</style>
