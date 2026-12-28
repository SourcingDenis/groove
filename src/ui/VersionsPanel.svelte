<script lang="ts">
  /**
   * Named versions of the open beat: save one, hear it beside the beat, see what differs, go back to it, or join the two.
   * Going back and joining first keep what is here as a version of its own, so nothing can be lost by it.
   */
  import { onDestroy, onMount } from 'svelte';
  import { newId } from '../engine/samples';
  import type { Engine } from '../engine/engine';
  import { heardBeside } from '../history';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import { decodeShare, SHARE_PREFIX } from '../projects';
  import type { Library } from '../store/library';
  import { changeVersions, readVersions } from '../store/persist';
  import type { Store } from '../store/store';
  import {
    adoptSamples, commit, commonAncestor, diff, dropVersion, emptyLog, findSame, keep, lanes, merged, nearest, planMerge, projectOf, renameVersion, versionOf,
    type MergePlan, type Side, type Version, type VersionLog,
  } from '../versions';
  import { sayPart, sayValues } from './history.svelte';
  import Icon from './Icon.svelte';
  import { notifyUndo, showToast } from './toast.svelte';
  import { MAX_TRACKS } from '../tracks';

  interface Props { project: Project; store: Store; engine: Engine; library: Library; playing: boolean; onToggle: () => void | Promise<void>; onClose: () => void }
  let { project, store, engine, library, playing, onToggle, onClose }: Props = $props();

  // the sheet is over one project; its versions are kept under that project's id
  // svelte-ignore state_referenced_locally
  const id = library.current?.id ?? null;
  // the beat itself, not the reactive copy: comparing clones it. `project` changes with every edit
  const beat = $derived.by(() => { void project; return store.get(); });
  let log = $state.raw<VersionLog>(emptyLog());
  let ready = $state(false);
  let failed = $state('');
  let name = $state('');
  let picked = $state<string | null>(null);
  const beats = new Map<string, Project>();
  const beatOf = (v: Version): Project => {
    let p = beats.get(v.id);
    if (!p) beats.set(v.id, (p = projectOf(v)));
    return p;
  };

  onMount(async () => {
    if (id) log = await readVersions(id);
    ready = true;
    // Undo may have led back to a kept version: the beat goes on from that one now
    if (isAt && isAt !== log.head) await change((l) => ({ ...l, head: isAt }));
  });
  onDestroy(() => engine.listenTo(null));

  const cur = $derived(versionOf(log, picked) ?? null);
  const head = $derived(versionOf(log, log.head) ?? null);
  /** the kept version the beat is equal to: the one it goes on from if that fits, else any */
  const isAt: string | null = $derived(findSame(log, beat)?.id ?? null);
  const column = $derived(lanes(log));
  const width = $derived(Math.min(6, Math.max(0, ...column.values()) + 1));
  const differences = $derived(cur ? diff(beat, beatOf(cur)) : []);
  const audible = $derived(!cur || heardBeside(beatOf(cur), beat) !== null);
  const when = (at: number) => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const nextName = () => tl('Version {n}', { n: log.list.length + 1 });

  async function change(fn: (l: VersionLog) => VersionLog): Promise<boolean> {
    failed = '';
    if (!id) { failed = tl('This browser does not let Groove store anything, so versions cannot be kept.'); return false; }
    try {
      log = await changeVersions(id, fn);
      return true;
    } catch {
      failed = tl('Could not save the version: the browser refused to store it.');
      return false;
    }
  }

  async function save() {
    const label = name.trim() || nextName();
    // undo or redo may have led to a kept version: then the new one goes on from that
    const parents = isAt ? [isAt] : undefined;
    if (await change((l) => commit(l, { id: newId(), name: label, at: Date.now(), project: store.get(), parents }))) { name = ''; picked = null; }
  }
  /** What is on screen becomes a version, unless it is one. The id of that version; null when it could not be kept. */
  async function keepNow(): Promise<string | null> {
    return (await change((l) => keep(l, { id: newId(), name: tl('Kept automatically'), at: Date.now(), project: store.get() }))) ? log.head : null;
  }

  async function hear(v: Version | null, p?: Project) {
    if (v && !p) picked = v.id;
    const beat = p ?? (v && beatOf(v));
    if (beat) await library.loadSamples(beat);
    if (!engine.listenTo(beat)) { engine.listenTo(null); return; }
    if (!playing) await onToggle();
  }

  let working = $state(false);
  async function goTo(v: Version) {
    working = true;
    engine.listenTo(null);
    if ((await keepNow()) && (await change((l) => ({ ...l, head: v.id })))) {
      const p = structuredClone(beatOf(v));
      await library.loadSamples(p);
      store.restore(p);
      notifyUndo(tl('Now at “{name}”', { name: v.name }), store);
      onClose();
    }
    working = false;
  }

  // --- joining ---
  let joining = $state.raw<{ with: Version; plan: MergePlan; based: boolean } | null>(null);
  let picks = $state<Record<string, Side>>({});
  const result = $derived(joining ? merged(joining.plan, { ...picks }) : null);
  const conflicts = $derived(joining?.plan.items.filter((x) => x.conflict) ?? []);
  const settled = $derived(joining?.plan.items.filter((x) => !x.conflict) ?? []);
  async function startJoin(v: Version) {
    const mine = isAt ?? log.head;
    const base = mine ? commonAncestor(log, mine, v.id) : undefined;
    engine.listenTo(null);
    picks = {};
    joining = { with: v, plan: planMerge(base ? beatOf(base) : null, store.get(), beatOf(v)), based: !!base };
  }
  function pickSide(x: string, side: Side) {
    picks = { ...picks, [x]: side };
    // what sounds is the result: it follows the choice
    if (listening) void hear(null, merged(joining!.plan, picks));
  }
  let listening = $state(false);
  async function hearResult() {
    listening = !listening;
    if (listening && result) await hear(null, result);
    else engine.listenTo(null);
  }
  const tooMany = $derived((result?.tracks.length ?? 0) > MAX_TRACKS);
  const resultAudible = $derived(!result || heardBeside(result, beat) !== null);
  async function finishJoin() {
    if (!joining || !result) return;
    working = true;
    engine.listenTo(null);
    const other = joining.with;
    const beat = result;
    const mine = await keepNow();
    if (mine && (await change((l) => commit(l, { id: newId(), name: tl('Joined with “{name}”', { name: other.name }), at: Date.now(), project: beat, parents: [mine, other.id] })))) {
      await library.loadSamples(beat);
      store.restore(beat);
      notifyUndo(tl('Two versions are one now'), store);
      onClose();
    }
    working = false;
  }

  // --- a version made by somebody else ---
  let link = $state('');
  async function bringIn(theirs: Project | null, label: string) {
    if (!theirs) { failed = tl('No beat could be read from this.'); return; }
    // the project may have been changed since the last version: that is what theirs is set against
    if (!(await keepNow())) return;
    const beat = adoptSamples(theirs, store.get());
    const from = nearest(log, beat);
    const made = newId();
    if (await change((l) => commit(l, { id: made, name: label, at: Date.now(), project: beat, parents: from ? [from.id] : [], stay: true }))) { link = ''; picked = made; }
  }
  async function fromLink() {
    const at = link.indexOf(SHARE_PREFIX);
    await bringIn(await decodeShare(at >= 0 ? link.slice(at).trim() : link.trim()), tl('From a link'));
  }
  async function fromFile(e: Event & { currentTarget: HTMLInputElement }) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const got = await library.readFile(await file.text(), store.get());
      await bringIn(got.project, got.name);
    } catch {
      failed = tl('No beat could be read from this.');
    }
    input.value = '';
  }

  let renaming = $state<string | null>(null);
  async function rename(v: Version, to: string) {
    renaming = null;
    if (to.trim() && to.trim() !== v.name) await change((l) => renameVersion(l, v.id, to));
  }
  async function drop(v: Version) {
    const before = log;
    if (await change((l) => dropVersion(l, v.id))) {
      const after = log;
      picked = null;
      engine.listenTo(null);
      showToast({
        message: tl('Version “{name}” deleted', { name: v.name }),
        // what was saved meanwhile stays
        undo: () => void change((l) => ({ head: l.head === after.head ? before.head : l.head, list: [...before.list, ...l.list.filter((x) => !versionOf(before, x.id))] })),
      });
    }
  }
</script>

{#snippet what(d: ReturnType<typeof diff>[number])}
  <b>{sayPart(d)}</b>{#if sayValues(d)}<small>{sayValues(d)}</small>{/if}
{/snippet}

{#if joining}
  {@const other = joining.with}
  <div class="card">
    <h3>{tl('Join with “{name}”', { name: other.name })}</h3>
    {#if !joining.based}<p class="hint">{tl('These two have no version in common, so Groove cannot tell who changed what. Choose for each part.')}</p>
    {:else if !joining.plan.items.length}<p class="hint">{tl('The two sound the same: there is nothing to join.')}</p>
    {:else if !conflicts.length}<p class="hint">{tl('Nothing was changed on both sides, so the two fit together as they are.')}</p>{/if}
    {#if conflicts.length}
      {#if joining.based}<p class="hint">{tl('Both sides changed these. Choose which one stays.')}</p>{/if}
      <ul class="parts">
        {#each conflicts as x (x.id)}
          {@const side = picks[x.id] ?? x.side}
          <li>
            <span class="t">{@render what(x)}</span>
            <span class="seg" role="group" aria-label={sayPart(x)}>
              <button class:sel={side === 'mine'} aria-pressed={side === 'mine'} onclick={() => pickSide(x.id, 'mine')}>{tl('Mine')}</button>
              <button class:sel={side === 'theirs'} aria-pressed={side === 'theirs'} onclick={() => pickSide(x.id, 'theirs')}>{tl('Theirs')}</button>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if settled.length}
      <details open={!conflicts.length}>
        <summary>{tl('Joined by themselves: {n}', { n: settled.length })}</summary>
        <ul class="parts">
          {#each settled as x (x.id)}
            {@const side = picks[x.id] ?? x.side}
            <li>
              <span class="t">{@render what(x)}</span>
              <span class="seg" role="group" aria-label={sayPart(x)}>
                <button class:sel={side === 'mine'} aria-pressed={side === 'mine'} onclick={() => pickSide(x.id, 'mine')}>{tl('Mine')}</button>
                <button class:sel={side === 'theirs'} aria-pressed={side === 'theirs'} onclick={() => pickSide(x.id, 'theirs')}>{tl('Theirs')}</button>
              </span>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
    {#if tooMany}<p class="err">{tl('That would be more than {n} tracks. Leave some of them out.', { n: MAX_TRACKS })}</p>{/if}
    {#if !resultAudible}<p class="hint">{tl('The result has other tracks, so it can be heard only after joining. Undo returns here.')}</p>{/if}
  </div>
  <div class="foot">
    <button onclick={() => { joining = null; listening = false; engine.listenTo(null); }}>{tl('Cancel')}</button>
    <button class:on={listening} aria-pressed={listening} disabled={!resultAudible || !joining.plan.items.length} onclick={() => void hearResult()}>{tl('Hear the result')}</button>
    <button class="primary" disabled={working || tooMany || !joining.plan.items.length} onclick={() => void finishJoin()}>{tl('Join')}</button>
  </div>
{:else}
  <p class="hint lead">{tl('A version stays until you delete it. Go back to any of them and take the beat another way: the two ways can be joined later.')}</p>
  <form class="save" onsubmit={(e) => { e.preventDefault(); void save(); }}>
    <input bind:value={name} maxlength="60" placeholder={nextName()} aria-label={tl('Name of the version')} />
    <button class="primary" disabled={!ready || !id || (isAt !== null && !name.trim())}>{tl('Save version')}</button>
  </form>
  {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  {#if ready && !log.list.length}<p class="hint lead">{tl('No versions yet. Save one before you try something bold.')}</p>{/if}

  <ol>
    {#if log.list.length && !isAt}
      <li class="now"><span class="dot" style:margin-left="{(column.get(log.head ?? '') ?? 0) * 14}px"></span><span class="t"><b>{tl('The beat now')}</b><small>{head ? tl('Changed since “{name}”', { name: head.name }) : tl('Not saved as a version')}</small></span></li>
    {/if}
    {#each [...log.list].reverse() as v (v.id)}
      <li style:--w="{width * 14}px">
        <button class="v" class:sel={v === cur} aria-pressed={v === cur} onclick={() => void hear(v)}>
          <span class="graph" aria-hidden="true"><i class="dot" class:join={v.parents.length > 1} style:margin-left="{Math.min(5, column.get(v.id) ?? 0) * 14}px"></i></span>
          <span class="t">
            <b>{v.name}</b>
            <small>{[v.id === isAt ? tl('The beat now') : '', when(v.at), v.parents.map((x) => versionOf(log, x)?.name).filter(Boolean).length ? tl('from {names}', { names: v.parents.map((x) => versionOf(log, x)?.name).filter(Boolean).join(' + ') }) : ''].filter(Boolean).join(' · ')}</small>
          </span>
          <Icon name={v === cur && playing && audible ? 'wave' : 'play'} size={18} />
        </button>
        {#if v === cur}
          <div class="about">
            {#if v.id === isAt}<p class="hint">{tl('This is what you have now.')}</p>
            {:else}
              <p class="hint">{tl('What is different there: {n}', { n: differences.length })}</p>
              <ul class="diff">{#each differences.slice(0, 12) as d}<li>{@render what(d)}</li>{/each}</ul>
              {#if differences.length > 12}<p class="hint">{tl('and {n} more', { n: differences.length - 12 })}</p>{/if}
              {#if !audible}<p class="hint">{tl('It has other tracks, so it can be heard only after going back to it. Undo returns here.')}</p>{/if}
            {/if}
            <div class="acts">
              {#if v.id !== isAt}
                <button class="primary" disabled={working} onclick={() => void goTo(v)}>{tl('Go to this version')}</button>
                <button disabled={working} onclick={() => void startJoin(v)}>{tl('Join with mine…')}</button>
              {/if}
              <button onclick={() => (renaming = renaming === v.id ? null : v.id)}>{tl('Rename')}</button>
              <button class="danger" onclick={() => void drop(v)}>{tl('Delete')}</button>
            </div>
            {#if renaming === v.id}
              <!-- svelte-ignore a11y_autofocus -->
              <input autofocus value={v.name} maxlength="60" aria-label={tl('Name of the version')} onchange={(e) => void rename(v, e.currentTarget.value)} />
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>

  <details class="card">
    <summary>{tl('Bring in somebody else’s version')}</summary>
    <p class="hint">{tl('You sent a beat, they changed it and sent it back? Paste their link or open their file here instead of making a new project, then join it with yours.')}</p>
    <form class="save" onsubmit={(e) => { e.preventDefault(); void fromLink(); }}>
      <input bind:value={link} placeholder="https://…#beat=…" aria-label={tl('Link to a beat')} />
      <button disabled={!link.trim() || !id}>{tl('Add')}</button>
    </form>
    <label class="btn file">{tl('Open a .groove file')}<input class="sr" type="file" accept=".groove,application/json" disabled={!id} onchange={(e) => void fromFile(e)} /></label>
  </details>
{/if}

<style>
  h3 { margin: 0; font-size: var(--fs-title); overflow-wrap: anywhere; }
  .lead { margin: 4px 6px; }
  .save { display: flex; gap: 8px; }
  .save input { flex: 1; min-width: 0; }
  .file { align-self: flex-start; background: var(--surface-3); cursor: pointer; }
  .file:focus-within { outline: 2px solid var(--text-1); outline-offset: 2px; }
  ol, ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .v { width: 100%; min-height: 52px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; text-align: left; background: var(--surface-1); }
  .now { display: flex; align-items: center; gap: 10px; padding: 8px 12px; }
  .graph { flex: none; width: var(--w); }
  .dot { display: block; flex: none; width: 10px; height: 10px; border-radius: 50%; background: currentColor; }
  .now .dot { background: var(--now); }
  .dot.join { border-radius: 2px; transform: rotate(45deg); }
  .t { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  b { font-weight: 600; overflow-wrap: anywhere; }
  small { font-size: var(--fs-label); color: var(--text-2); overflow-wrap: anywhere; }
  .sel small { color: inherit; }
  .about { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; }
  .diff li { display: flex; flex-direction: column; }
  .acts { display: flex; flex-wrap: wrap; gap: 6px; }
  .parts li { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
  .parts .seg { flex: none; }
  .parts .seg button { min-width: 72px; }
  .foot { position: sticky; bottom: -8px; display: flex; gap: 8px; margin: 0 -8px -8px; padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); background: var(--surface-0); border-top: 1px solid var(--divider); }
  .foot button { min-height: 48px; }
  .foot .primary { flex: 1; }
</style>
