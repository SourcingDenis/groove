<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { ZONES, STYLES, advise, atFaders, call, off, partsGrid, ranges, shares, zonePowers, type Advice } from '../balance';
  import { renderTracks } from '../export/render';
  import { GENRES } from '../lab/starter';
  import { holdsNotes } from '../engine/sequencer';
  import { faderToDb, FADER_MIN } from '../mixer';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { notify, notifyUndo } from './toast.svelte';
  import Sign from './Sign.svelte';

  /** What the scene on screen has too much and too little of, as pictures: the spectrum, and which scene lacks which part. */
  let { project, store, onFill }: { project: Project; store: Store; /** open a track in a scene to write its part */ onFill?: (track: number, scene: number) => void } = $props();

  const KEY = 'groove.balance.style';
  const read = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
  let style = $state(read());
  function pickStyle(v: string) {
    style = v;
    try { localStorage.setItem(KEY, v); } catch { /* storage blocked */ }
  }

  /** everything that changes what a track sounds like; faders, mutes and solos are applied to the measurement instead */
  const sound = () => JSON.stringify([project.current, project.bpm, project.swing, project.key, project.patterns[project.current],
    project.tracks.map(({ vol: _v, muted: _m, solo: _s, ...rest }) => rest)]);
  let busy = $state(false);
  let heard = $state.raw<{ sound: string; powers: number[][] } | null>(null);
  const stale = $derived(!!heard && heard.sound !== sound());

  async function measure() {
    if (busy) return;
    busy = true;
    const now = sound();
    try {
      // this scene only: what other scenes hold is not heard with it
      const one = JSON.parse(JSON.stringify(store.get())) as Project;
      one.patterns.forEach((pt, i) => { if (i !== one.current) pt.has = pt.has.map(() => false); });
      const powers: number[][] = [];
      for (const t of await renderTracks(one)) {
        powers.push(t.sides.length ? zonePowers(t.sides, t.sampleRate) : []);
        await new Promise((r) => setTimeout(r)); // the screen stays alive between tracks
      }
      if (!powers.some((z) => z.some((v) => v > 0))) { notify(tl('Nothing to hear in this scene yet: add a clip first.')); heard = null; return; }
      heard = { sound: now, powers };
    } catch (e) {
      console.warn(e);
      notify(tl('The mix could not be measured on this device.'));
    } finally {
      busy = false;
    }
  }

  const mix = $derived(heard ? atFaders(project, heard.powers) : null);
  // the picture runs from nothing (30 dB under the whole) to the whole
  const FLOOR = -36;
  const at = (db: number) => `${Math.max(0, Math.min(1, 1 - db / FLOOR)) * 100}%`;
  const bars = $derived.by(() => {
    if (!mix) return null;
    const share = shares(mix), usual = ranges(style);
    return ZONES.map((z, i) => ({ ...z, i, share: share[i], range: usual[i], call: call(share[i], usual[i]), off: off(share[i], usual[i]) }));
  });
  let picked = $state<number | null>(null);
  // the worst zone speaks first: one wrong zone moves the shares of all the others
  const shown = $derived(bars ? (picked !== null ? bars[picked] : bars.reduce((a, b) => (b.off > a.off ? b : a))) : null);
  const tip = $derived(shown && mix && shown.call !== 'ok' ? advise(project, mix, shown.i, shown.call) : null);

  const STEP = 2;
  const WORD = { over: 'too much', under: 'too little', ok: 'fine' } as const;
  const WHAT: Record<string, string> = { kick: 'a kick', snare: 'a snare', hat: 'hats', bass: 'a bass', chord: 'chords', lead: 'a lead', bell: 'a bell' };
  function say(a: Advice): string {
    if (a.do === 'add') return tl('Nothing plays here: add {what}.', { what: tl(WHAT[a.kind]) });
    if (a.do === 'lower') return tl('Mostly {name}. Turn it down a little.', { name: project.tracks[a.track].name });
    return tl('{name} belongs here. Turn it up a little.', { name: project.tracks[a.track].name });
  }
  function move(track: number, db: number) {
    const vol = Math.max(FADER_MIN, Math.min(6, project.tracks[track].vol + db));
    store.mixdown((d) => { d.tracks[track].vol = vol; });
    notifyUndo(tl('{name}: {db} dB', { name: project.tracks[track].name, db: `${db > 0 ? '+' : '−'}${Math.abs(db)}` }), store);
  }
  /** raising a fader that is already at the top does nothing */
  const stuck = (a: Advice) => a.do !== 'add' && (a.do === 'raise' ? project.tracks[a.track].vol >= faderToDb(1) : project.tracks[a.track].vol <= FADER_MIN);

  const grid = $derived(partsGrid(project));
</script>

<section class="balance" aria-label={tl('What is missing')}>
  <div class="row">
    <button class="go" disabled={busy} aria-busy={busy} onclick={measure}>{#if busy}<Sign name="faders" size={18} plain />&nbsp;{/if}{busy ? tl('Listening…') : heard ? tl('Check again') : tl('Check this scene')}</button>
    <label class="style"><span>{tl('Compare with')}</span>
      <select value={style} onchange={(e) => pickStyle(e.currentTarget.value)}>
        <option value="">{tl('Any style')}</option>
        {#each GENRES as g (g.id)}{#if STYLES[g.id]}<option value={g.id}>{tl(g.label)}</option>{/if}{/each}
      </select>
    </label>
    {#if stale}<span class="stale">{tl('The scene has changed since. Check again.')}</span>{/if}
  </div>

  {#if bars && shown}
    <div class="zones" class:old={stale}>
      {#each bars as b (b.id)}
        <button class="zone {b.call}" class:picked={shown.id === b.id} aria-pressed={shown.id === b.id} onclick={() => (picked = b.i)}
          title={tl('{zone}: {lo}–{hi} Hz', { zone: tl(b.label), lo: b.lo, hi: b.hi })}>
          <span class="plot" aria-hidden="true">
            <i class="usual" style:bottom={at(b.range[0])} style:top={`calc(100% - ${at(b.range[1])})`}></i>
            <i class="bar" style:height={at(b.share)}></i>
          </span>
          <b>{tl(b.label)}</b>
          <small>{tl(WORD[b.call])}</small>
        </button>
      {/each}
    </div>
    <p class="tip" aria-live="polite">
      <b>{tl(shown.label)}: {tl(WORD[shown.call])}.</b>
      {#if tip}{say(tip)}{:else}{tl('As much as is usual.')}{/if}
      {#if tip && tip.do !== 'add' && !stuck(tip)}
        <button onclick={() => move(tip.track, tip.do === 'raise' ? STEP : -STEP)}>{project.tracks[tip.track].name} {tip.do === 'raise' ? '+' : '−'}{STEP} dB</button>
      {:else if tip?.do === 'add' && tip.track !== null && onFill && !holdsNotes(project.patterns[project.current], tip.track)}
        <button onclick={() => onFill(tip.track!, project.current)}>{tl('Write it')}</button>
      {/if}
    </p>
    <p class="legend">{tl('The bar is how much of the sound sits there; the frame is what is usual for the style. A hint, not a rule.')}</p>
  {/if}

  {#if grid.scenes.length}
    <div class="parts" style:--n={grid.scenes.length}>
      <span class="title">{tl('Parts in each scene')}</span>
      {#each grid.scenes as s (s)}<span class="head" class:cur={s === project.current} title={project.patterns[s].name}>{project.patterns[s].name}</span>{/each}
      {#each grid.rows as r (r.id)}
        <span class="role">{tl(r.label)}</span>
        {#each grid.scenes as s, k (s)}
          {#if r.has[k]}
            <span class="cell has" role="img" aria-label={tl('{part}, {scene}: there', { part: tl(r.label), scene: project.patterns[s].name })}></span>
          {:else if onFill}
            <button class="cell" aria-label={tl('{part}, {scene}: missing, write it', { part: tl(r.label), scene: project.patterns[s].name })} onclick={() => onFill(r.track, s)}>+</button>
          {:else}
            <span class="cell" role="img" aria-label={tl('{part}, {scene}: missing', { part: tl(r.label), scene: project.patterns[s].name })}>–</span>
          {/if}
        {/each}
      {/each}
    </div>
  {/if}
</section>

<style>
  .balance { display: flex; flex-direction: column; gap: 8px; background: var(--surface-1); border-radius: var(--r-panel); padding: 8px; min-width: 0; }
  .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .go { background: var(--on); color: var(--on-text); }
  .style { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); font-size: var(--fs-label); }
  .stale { font-size: var(--fs-label); color: var(--now); }
  .zones { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
  .zones.old { opacity: .5; }
  .zone { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 2px; height: auto; min-width: 0; background: transparent; }
  .zone.picked { box-shadow: inset 0 0 0 2px var(--text-1); }
  .zone b { font-size: var(--fs-label); white-space: nowrap; }
  .zone small { font-size: var(--fs-caption); color: var(--text-2); }
  .plot { position: relative; width: 100%; height: 96px; }
  .usual { position: absolute; left: 12%; right: 12%; border: 1px dashed var(--text-2); border-radius: 4px; z-index: 1; }
  .bar { position: absolute; bottom: 0; left: 30%; right: 30%; background: var(--text-2); border-radius: 4px 4px 0 0; }
  .over .bar { background: var(--danger); }
  .under .bar { background: var(--now); }
  .over small { color: var(--danger); }
  .under small { color: var(--now); }
  .tip { margin: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: var(--ctl); }
  .legend { margin: 0; font-size: var(--fs-caption); color: var(--text-2); }
  .parts { display: grid; grid-template-columns: max-content repeat(var(--n), minmax(36px, 96px)); gap: 2px; align-items: center; overflow-x: auto; }
  .title, .role { font-size: var(--fs-label); color: var(--text-2); padding-right: 8px; }
  .head { font-size: var(--fs-caption); text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); }
  .head.cur { color: var(--text-1); font-weight: 700; }
  .cell { display: grid; place-items: center; height: 28px; min-height: 28px; padding: 0; border-radius: var(--r-cell); border: 1px dashed var(--text-2); background: transparent; color: var(--text-2); }
  .cell.has { border: 0; background: var(--text-2); }
</style>
