<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { trackColor } from './color';
  import Score from './Score.svelte';
  import { barsText, tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import { holdsNotes, newClipScene } from '../engine/sequencer';
  import { loopOf, repeatHits } from '../lab/build';
  import { CLASSICS, COMPOSERS, keyOf, settle, trackFor, type Classic, type Setting } from '../lab/classics';
  import { film, MOODS_FILM, seatFor, SHELVES } from '../lab/film';
  import { getPreset } from '../presets';
  import { newSeed } from '../lab/generate';
  import { MUSE_KINDS, type MuseKind } from '../lab/muse';
  import { classics } from './classics.svelte';
  import { plantMuse } from './muse.svelte';
  import { gen } from './simple/gen.svelte';
  import { notify, notifyUndo } from './toast.svelte';

  interface Props { project: Project; store: Store; engine: Engine; onShowClips: () => void; onMuse: () => void }
  let { project, store, engine, onShowClips, onMuse }: Props = $props();

  const KIND_LABEL: Record<MuseKind, string> = { lead: 'Melody', bass: 'Bass', chord: 'Chords', bell: 'Bell' };
  const GROUPS = [{ id: 'all', label: 'All' }, ...COMPOSERS.map((c) => ({ id: c, label: c === 'Other' ? 'Others' : c }))] as { id: typeof classics.group; label: string }[];

  /** a film mood's phrase on screen */
  const take = (m: (typeof MOODS_FILM)[number]): Classic => film(m, classics.takes[m.id].seeds[classics.takes[m.id].at]);
  const moodOf = (id: string) => MOODS_FILM.find((m) => m.id === id)!;
  /** the sound a film mood brings along for this part; none = the project's own */
  const soundOf = (c: Classic, s: Setting) => (classics.film && classics.dressed ? { kind: s.kind, preset: moodOf(c.id).sound[s.kind] } : undefined);
  const root = $derived(classics.ours ? project.key.root : null);
  const shown = $derived((classics.film ? MOODS_FILM.filter((m) => classics.shelf === 'all' || m.shelf === classics.shelf).map(take) : CLASSICS.filter((c) => classics.group === 'all' || c.group === classics.group))
    .map((c) => ({ c, s: settle(c, root, classics.kind ?? c.kind) })));

  // --- hearing it: with the project's own sounds, over the drums of the open scene ---
  let heard = $state<{ id: string; bars: number; s: Setting } | null>(null);
  /** the event under the playhead */
  let now = $state(-1);
  let raf = 0;
  function follow() {
    raf = requestAnimationFrame(follow);
    const at = engine.previewPos;
    if (!heard || at === null) { now = -1; return; }
    const step = at % (heard.s.bars * 16);
    now = heard.s.events.findIndex((e) => step >= e.step && step < e.step + e.len);
  }
  async function play(c: Classic) {
    const s = settle(c, root, classics.kind ?? c.kind);
    const track = trackFor(project, s.kind);
    if (track < 0) { notify(tl('This project has no track for it.')); return; }
    const scene = project.current;
    const drums = classics.drums ? project.tracks.flatMap((t, i) => (['kick', 'snare', 'hat'].includes(t.kind) && holdsNotes(project.patterns[scene], i) ? [i] : [])) : [];
    const base = loopOf($state.snapshot(project) as Project, scene, drums, s.bars);
    const inTime = heard?.bars === base.bars;
    heard = { id: c.id, bars: base.bars, s };
    engine.onPreviewEnd = () => (heard = null);
    cancelAnimationFrame(raf);
    follow();
    await engine.previewPhrase([...base.parts, { track, sound: soundOf(c, s), hits: repeatHits(s.hits, s.bars, base.bars) }], base.bars, true, inTime);
  }
  function stop() {
    engine.stopPreview();
    cancelAnimationFrame(raf);
    heard = null;
    now = -1;
  }
  const toggle = (c: Classic) => (heard?.id === c.id ? stop() : void play(c));
  /** a switch above the list is heard at once in what plays */
  function again() {
    const c = heard && shown.find((x) => x.c.id === heard!.id)?.c;
    if (c) void play(c);
  }
  /** another phrase in the same mood, or back to one before it; it is heard at once */
  function another(id: string, by: 1 | -1) {
    const t = classics.takes[id];
    if (by > 0 && t.at === t.seeds.length - 1) t.seeds.push(newSeed());
    t.at = Math.max(0, t.at + by);
    void play(take(moodOf(id)));
  }
  onMount(() => () => stop());

  // --- taking it ---
  function intoClip(c: Classic, s: Setting) {
    const sound = soundOf(c, s);
    const seat = sound ? seatFor(project, sound.kind, sound.preset) : trackFor(project, s.kind);
    if (seat === null) { notify(tl('There is no room for another track.')); return; }
    const track = seat;
    if (track < 0) { notify(tl('This project has no track for it.')); return; }
    const scene = track === project.tracks.length ? project.current : newClipScene(project, [track], project.current);
    if (scene < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    stop();
    if (sound) store.setPhraseAs(scene, s.bars, track, s.hits, sound);
    else store.setPhrase(scene, s.bars, [{ track, hits: s.hits }]);
    if (scene !== project.current) store.selectPattern(scene);
    engine.joinScene([track], scene);
    notifyUndo(tl('“{name}” is on the track “{track}”, scene {n}. Undo removes it.', { name: tl(c.title), track: project.tracks[track].name, n: scene + 1 }), store);
  }
  function intoMuse(c: Classic, s: Setting) {
    // Muse plays the project's tracks: the one with this sound, if it is there already
    const sound = soundOf(c, s);
    const same = sound ? project.tracks.findIndex((t) => t.kind === sound.kind && t.preset === sound.preset && !t.patch && !t.sample) : -1;
    const track = same >= 0 ? same : trackFor(project, s.kind);
    if (track < 0) { notify(tl('This project has no track for it.')); return; }
    stop();
    // the branches go by the scale the motif is in, not by the project's, which may be all twelve notes
    plantMuse({ kind: s.kind, bars: s.bars, hits: s.hits, move: c.title }, track, classics.ours && project.key.scale !== 'chromatic' ? $state.snapshot(project.key) : keyOf(s), gen.mood);
    onMuse();
  }
  const tonicName = (t: string) => t.replace('#', '♯').replace('b', '♭');
  /** "D → A minor" when it was moved out of the key of the score */
  const keyName = (c: Classic, s: Setting) => `${s.tonic === c.tonic ? '' : `${tonicName(c.tonic)} → `}${tonicName(s.tonic)} ${tl(s.minor ? 'Minor' : 'Major').toLowerCase()}`;
</script>

<div class="set">
  {#if classics.film}
    <p class="sub">{tl('No quotes from soundtracks: the devices of the genre, and a new phrase on every roll. It is yours to use.')}</p>
    <div class="seg wrap" role="group" aria-label={tl('Mood')}>
      {#each [{ id: 'all', label: 'All' }, ...SHELVES] as const as g (g.id)}
        <button class:sel={classics.shelf === g.id} aria-pressed={classics.shelf === g.id} onclick={() => (classics.shelf = g.id)}>{tl(g.label)}</button>
      {/each}
    </div>
  {:else}
  <div class="seg wrap" role="group" aria-label={tl('Composer')}>
    {#each GROUPS as g (g.id)}
      <button class:sel={classics.group === g.id} aria-pressed={classics.group === g.id} onclick={() => (classics.group = g.id)}>{tl(g.label)}</button>
    {/each}
  </div>
  {/if}
  <div class="seg wrap" role="group" aria-label={tl('Play it with')}>
    <button class:sel={!classics.kind} aria-pressed={!classics.kind} onclick={() => { classics.kind = null; again(); }}>{tl('What suits it')}</button>
    {#each MUSE_KINDS as k (k)}
      <button class:sel={classics.kind === k} aria-pressed={classics.kind === k} onclick={() => { classics.kind = k; again(); }}>{tl(KIND_LABEL[k])}</button>
    {/each}
  </div>
  <div class="row">
    <label><input type="checkbox" checked={classics.ours} onchange={(e) => { classics.ours = e.currentTarget.checked; again(); }} /> {tl('In the key of the project')}</label>
    <label><input type="checkbox" checked={classics.drums} onchange={(e) => { classics.drums = e.currentTarget.checked; again(); }} /> {tl('Over your drums')}</label>
    {#if classics.film}<label><input type="checkbox" checked={classics.dressed} onchange={(e) => { classics.dressed = e.currentTarget.checked; again(); }} /> {tl('With film sounds')}</label>{/if}
    <button onclick={onShowClips}>{tl('Open the clips')}</button>
  </div>
</div>

<ul>
  {#each shown as { c, s } (c.id)}
    {@const on = heard?.id === c.id}
    <li class:playing={on} style:--c={trackFor(project, s.kind) >= 0 ? trackColor(project.tracks[trackFor(project, s.kind)]) : undefined}>
      <div class="head">
        <button class="play" class:on onclick={() => toggle(c)} aria-label={`${on ? tl('Stop') : tl('Play')}: ${tl(c.title)}`}><Icon name={on ? 'stop' : 'play'} size={18} /></button>
        <div class="meta">
          <strong>{tl(c.title)}</strong>
          <span class="sub">{[[c.composer && tl(c.composer), c.opus].filter(Boolean).join(', '), keyName(c, s), barsText(s.bars), tl(KIND_LABEL[s.kind]), soundOf(c, s) && getPreset(s.kind, soundOf(c, s)!.preset).name].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
      <Score events={s.events} bars={s.bars} fifths={s.fifths} now={on ? now : -1} label={tl('The notes of “{name}”', { name: tl(c.title) })} />
      <p class="sub">{tl(c.about)}</p>
      {#if classics.film}
        <div class="row acts">
          <button onclick={() => another(c.id, 1)}><Icon name="dice" /> {tl('Another variation')}</button>
          {#if classics.takes[c.id].at}<button onclick={() => another(c.id, -1)}><Icon name="undo" /> {tl('The one before')}</button>{/if}
        </div>
      {/if}
      <div class="row acts" class:last={classics.film}>
        <button class="primary" onclick={() => intoClip(c, s)}>{tl('Into a new clip')}</button>
        <button onclick={() => intoMuse(c, s)}>{tl('Grow it in Muse')}</button>
      </div>
    </li>
  {/each}
</ul>

<style>
  .set { display: flex; flex-direction: column; gap: var(--s-2); }
  .wrap { flex-wrap: wrap; }
  .seg button { flex: 1 1 auto; padding: 0 10px; white-space: nowrap; }
  .row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--s-2) var(--s-3); }
  label { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--s-2); margin: 0; padding: 0; }
  li { display: flex; flex-direction: column; gap: var(--s-2); min-width: 0; padding: var(--s-3); list-style: none; background: var(--surface-1); border-radius: var(--r-panel); }
  li.playing { box-shadow: inset 0 0 0 2px var(--on); }
  .head { display: flex; align-items: center; gap: var(--s-2); }
  .play { width: var(--round); height: var(--round); padding: 0; display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 50%; }
  .play.on { background: var(--on); color: var(--on-text); }
  .meta { display: flex; flex-direction: column; min-width: 0; }
  .meta strong { font-size: var(--fs-title); }
  .sub { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .acts { margin-top: auto; gap: 4px; }
  .acts.last { margin-top: 0; }
  .acts button { flex: 1 1 auto; padding: 0 12px; }
</style>
