<script lang="ts">
  /** Every version of a finished track in one go: what goes in, how it is made, and what was found in the files. */
  import type { Problem } from '../export/check';
  import { FORMATS, guessVoice, jobs, makeRelease, MAX_SIZE, missing, shortBars, sizeOf, type MadeFile, type Missing, type ReleaseOptions, type VersionId, VERSION_IDS } from '../export/release';
  import { stemTracks } from '../export/stems';
  import { download } from '../export/wav';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import Sheet from './Sheet.svelte';
  import Sign from './Sign.svelte';

  interface Props { project: Project; name: string; onBusy: (busy: boolean) => void; onClose: () => void }
  let { project, name, onBusy, onClose }: Props = $props();

  // edits cannot happen under the sheet, but a synced change could: what is packed is the beat it was opened on
  // svelte-ignore state_referenced_locally
  const p = $state.snapshot(project) as Project;
  const audible = stemTracks(p);
  const LENGTHS = [15, 30, 60, 90];
  let wanted = $state<VersionId[]>([...VERSION_IDS]);
  let formats = $state<string[]>([FORMATS[0].id]);
  let voice = $state<number[]>(guessVoice(p).filter((t) => audible.includes(t)));
  let shortSeconds = $state(30);
  const opts = $derived<ReleaseOptions>({ versions: [...wanted], formats: [...formats], voice: [...voice], shortSeconds });
  const list = $derived(jobs(p, name, opts));
  const bytes = $derived(sizeOf(list, opts));
  const tooBig = $derived(bytes > MAX_SIZE);

  const TITLES: Record<VersionId, () => [string, string]> = {
    master: () => [tl('Full mix'), tl('What people will listen to')],
    instrumental: () => [tl('Instrumental'), tl('Without the voice')],
    vocals: () => [tl('Acapella'), tl('Only the voice, for remixes')],
    short: () => [tl('Short version'), tl('For video and radio: repeats are taken out, the beginning and the ending stay. {n} bars', { n: shortBars(p, shortSeconds) })],
    stems: () => [tl('Stems'), tl('One file per track, all equally long')],
  };
  const WHY: Record<Missing, () => string> = {
    'no-voice': () => tl('Choose the tracks of the voice below'),
    'only-voice': () => tl('Every track is marked as the voice'),
    'short-already': () => tl('The song is this short already'),
    'no-song': () => tl('Needs a song: put scenes on the timeline first'),
    empty: () => tl('No tracks to export: every audible track is empty.'),
  };
  const PROBLEMS: Record<Problem, () => string> = {
    silent: () => tl('Nothing can be heard in this file'),
    clipped: () => tl('Distorted: the sound hits the ceiling. Turn the master down'),
    peaks: () => tl('Peaks above −0.3 dBTP: may crackle after MP3 or streaming. Turn the master down a little'),
    late: () => tl('Starts with silence'),
    cut: () => tl('The ending is cut off while it still sounds'),
    quiet: () => tl('Very quiet beside other tracks'),
    mono: () => tl('Gets much quieter in mono: on a phone, in a club'),
    dc: () => tl('The wave is off its center: clicks at the edges and less room for loudness'),
    broken: () => tl('The file is damaged: an effect went out of control'),
  };
  const say = (x: Problem) => PROBLEMS[x]();
  const flip = <T,>(all: T[], x: T): T[] => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

  let at = $state<{ done: number; total: number } | null>(null);
  let stop = false;
  let failed = $state('');
  let made = $state.raw<{ blob: Blob; files: MadeFile[] } | null>(null);
  const troubled = $derived(made?.files.filter((f) => f.problems.length) ?? []);
  async function make() {
    stop = false;
    failed = '';
    at = { done: 0, total: list.length };
    onBusy(true);
    try {
      made = await makeRelease(p, name, opts, say, (done, total) => { at = { done, total }; return !stop; });
    } catch (e) {
      failed = e instanceof Error ? e.message : tl('Could not render');
    } finally {
      at = null;
      onBusy(false);
    }
  }
  function close() { stop = true; onClose(); }
  const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
  const db = (x: number) => (Number.isFinite(x) ? x.toFixed(1).replace('-', '−') : '−∞');
  const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
</script>

<Sheet title={tl('Release package')} onClose={close}>
  {#if made}
    <p class={troubled.length ? 'verdict bad' : 'verdict'} role="status">
      {troubled.length ? tl('Look at these before you send them: {n} of {total}', { n: troubled.length, total: made.files.length }) : tl('Everything is checked, no problems found: {total}', { total: made.files.length })}
    </p>
    <ul class="files">
      {#each [...troubled, ...made.files.filter((f) => !f.problems.length)] as f (f.name)}
        <li class="card">
          <b>{f.name}</b>
          <small>{clock(f.seconds)} · {db(f.loudness)} LUFS · {db(f.peak)} dBTP</small>
          {#each f.problems as x}<span class="err">{say(x)}</span>{/each}
        </li>
      {/each}
    </ul>
    <div class="foot">
      <button onclick={() => (made = null)}>{tl('Back')}</button>
      <button class="primary" onclick={() => made && download(made.blob, `${name}-release.zip`)}>{tl('Save ZIP')} · {mb(made.blob.size)}</button>
    </div>
  {:else}
    <fieldset disabled={at !== null}>
      <div class="card">
        <h3>{tl('What goes in')}</h3>
        {#each VERSION_IDS as v (v)}
          {@const no = missing(p, opts, v)}
          <label class:off={no}>
            <input type="checkbox" checked={wanted.includes(v) && !no} disabled={no !== null} onchange={() => (wanted = flip(wanted, v))} />
            <span><b>{TITLES[v]()[0]}</b><small>{no ? WHY[no]() : TITLES[v]()[1]}</small></span>
          </label>
        {/each}
      </div>
      <div class="card">
        <h3 id="rel-voice">{tl('Which tracks are the voice')}</h3>
        <div class="chips wrap" role="group" aria-labelledby="rel-voice">
          {#each audible as t (t)}
            <button class:sel={voice.includes(t)} aria-pressed={voice.includes(t)} onclick={() => (voice = flip(voice, t))}>{tl(p.tracks[t].name)}</button>
          {/each}
        </div>
      </div>
      <div class="card">
        <h3 id="rel-short">{tl('Short version, no longer than')}</h3>
        <div class="seg" role="group" aria-labelledby="rel-short">
          {#each LENGTHS as s (s)}<button class:sel={shortSeconds === s} aria-pressed={shortSeconds === s} onclick={() => (shortSeconds = s)}>{tl('{n} s', { n: s })}</button>{/each}
        </div>
        <h3 id="rel-format">{tl('File format')}</h3>
        <div class="chips wrap" role="group" aria-labelledby="rel-format">
          {#each FORMATS as f (f.id)}<button class:sel={formats.includes(f.id)} aria-pressed={formats.includes(f.id)} onclick={() => (formats = flip(formats, f.id))}>{f.id}</button>{/each}
        </div>
        <p class="hint">{tl('Shops and labels usually take 24-bit 44.1 kHz, video 48 kHz.')}</p>
      </div>
    </fieldset>
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    {#if tooBig}<p class="err" role="alert">{tl('More than one ZIP can hold: take fewer formats or make the stems separately.')}</p>{/if}
    <div class="foot">
      {#if at}
        <Sign name="tape" at={at.done / at.total} />
        <progress value={at.done} max={at.total} aria-label={tl('Release package')}></progress>
        <span role="status">{tl('{done} of {total}', { done: Math.min(at.done + 1, at.total), total: at.total })}</span>
        <button onclick={() => (stop = true)}>{tl('Cancel')}</button>
      {:else}
        <button class="primary" disabled={!list.length || !formats.length || tooBig} onclick={() => void make()}>{tl('Make and check')}{list.length && formats.length ? ` · ${tl('files: {n}', { n: list.length * formats.length })}, ≈ ${mb(bytes)}` : ''}</button>
      {/if}
    </div>
  {/if}
</Sheet>

<style>
  fieldset { display: contents; }
  h3 { margin: 0; font-size: var(--fs-title); }
  label { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
  label.off { cursor: default; color: var(--text-2); }
  label span, li { display: flex; flex-direction: column; min-width: 0; }
  small { font-size: var(--fs-label); color: var(--text-2); }
  .files { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .files li { gap: 2px; }
  .files b { overflow-wrap: anywhere; }
  .verdict { margin: 4px 6px; font-size: var(--fs-title); font-weight: 600; }
  .bad { color: var(--danger); }
  .foot { position: sticky; bottom: -8px; display: flex; align-items: center; gap: 8px; margin: 0 -8px -8px; padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); background: var(--surface-0); border-top: 1px solid var(--divider); }
  .foot button { min-height: 48px; }
  .foot .primary { flex: 1; }
  progress { flex: 1; min-width: 0; accent-color: var(--on); }
</style>
