<script lang="ts">
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import { blobToWav, renderProject, renderSeconds } from '../export/render';
  import { download } from '../export/wav';
  import { install, isIos, onPwa, type PwaState } from '../pwa/pwa';

  import { SHORTCUTS } from '../live/input';
  import { applyTheme, loadTheme, type Theme } from './theme';

  interface Props {
    project: Project;
    engine: Engine;
    midiSupported: boolean;
    midiState: 'off' | 'on' | 'denied';
    midiInputs: string[];
    onConnectMidi: () => void;
  }
  let { project, engine, midiSupported, midiState, midiInputs, onConnectMidi }: Props = $props();

  let busy = $state(false);
  let recording = $state(false);
  let status = $state('');
  let error = $state('');

  let pwa = $state<PwaState>({ update: false, canInstall: false, installed: false });
  $effect(() => onPwa((s) => (pwa = s)));
  let theme = $state<Theme>(loadTheme());
  function setTheme(t: Theme) {
    theme = t;
    applyTheme(t);
  }
  const ios = isIos();
  // shortcuts only matter with a physical keyboard, which comes with a mouse or trackpad
  const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: fine)').matches;

  const seconds = $derived(Math.round(renderSeconds(project)));
  const what = $derived(project.song.length ? 'весь ланцюжок «Пісні»' : 'поточний патерн ×4');

  async function render() {
    busy = true;
    error = '';
    status = 'Рендерю…';
    try {
      const wav = await renderProject(project);
      download(wav, 'groove-song.wav');
      status = 'Готово: groove-song.wav';
    } catch (e) {
      error = e instanceof Error ? e.message : 'Не вдалося відрендерити';
      status = '';
    } finally {
      busy = false;
    }
  }

  async function toggleRecord() {
    error = '';
    if (!recording) {
      try {
        // never leave the button dead: if the browser is slow to confirm, carry on after 2 s
        await Promise.race([engine.startRecording(), new Promise((r) => setTimeout(r, 2000))]);
        recording = true;
        status = 'Іде запис. Грай і міксуй — натисни «Стоп», коли закінчиш.';
      } catch {
        error = 'Не вдалося почати запис';
      }
      return;
    }
    recording = false;
    busy = true;
    try {
      const blob = await engine.stopRecording();
      download(await blobToWav(blob), 'groove-set.wav');
      status = 'Готово: groove-set.wav';
    } catch (e) {
      error = e instanceof Error ? e.message : 'Не вдалося зберегти запис';
      status = '';
    } finally {
      busy = false;
    }
  }
</script>

<section class="page">
  <h2>Експорт WAV</h2>

  <div class="card">
    <h3>Рендер пісні</h3>
    <p>Швидше за реальний час: {what}, ≈ {seconds} с + хвіст.</p>
    <button onclick={render} disabled={busy || recording}>Зберегти WAV</button>
  </div>

  <div class="card">
    <h3>Запис сету</h3>
    <p>Записує все, що ти чуєш: мʼюти, ефекти на XY-педі, повтори.</p>
    <button class:rec={recording} onclick={toggleRecord} disabled={busy}>{recording ? '■ Стоп і зберегти' : '● Почати запис'}</button>
  </div>

  <div class="card">
    <h3>Вигляд</h3>
    <div class="seg2" role="group" aria-label="Тема">
      <button class:sel={theme === 'dark'} aria-pressed={theme === 'dark'} onclick={() => setTheme('dark')}>Темна</button>
      <button class:sel={theme === 'light'} aria-pressed={theme === 'light'} onclick={() => setTheme('light')}>Світла</button>
    </div>
  </div>

  {#if midiSupported}
    <div class="card">
      <h3>MIDI-клавіатура</h3>
      {#if midiState === 'on'}
        <p>{midiInputs.length ? `Підключено: ${midiInputs.join(', ')}` : 'Дозвіл є, але жодного пристрою не знайдено — підключи його, він зʼявиться сам.'}</p>
        <p>Ноти грають трек, обраний у «Жива → Грати»; 10-й канал — ударні (36 бочка, 38 малий, 42 хет). З ● REC записується.</p>
      {:else}
        <p>{midiState === 'denied' ? 'Браузер не дав доступу до MIDI.' : 'Грай з USB- або Bluetooth-клавіатури.'}</p>
        <button onclick={onConnectMidi}>Підключити MIDI</button>
      {/if}
    </div>
  {/if}

  {#if finePointer}
  <div class="card keys-card">
    <h3>Клавіатура комп'ютера</h3>
    <dl>
      {#each SHORTCUTS as [k, what]}
        <dt>{k}</dt><dd>{what}</dd>
      {/each}
    </dl>
  </div>
  {/if}

  {#if !pwa.installed && (pwa.canInstall || ios)}
    <div class="card">
      <h3>Застосунок</h3>
      {#if pwa.canInstall}
        <p>Встанови Groove: окреме вікно, іконка на екрані, працює без мережі.</p>
        <button onclick={() => void install()}>Встановити</button>
      {:else}
        <p>На iPhone: кнопка «Поділитися» в Safari → «На екран „Додому“». Після першого відкриття працює без мережі.</p>
      {/if}
    </div>
  {/if}

  {#if status}<p class="status" role="status">{status}</p>{/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 4px 4px 0; font-size: 18px; }
  h3 { margin: 0; font-size: 15px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  p { margin: 0; font-size: 14px; color: var(--dim); }
  dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 14px; }
  dt { font-variant-numeric: tabular-nums; color: var(--text); }
  dd { margin: 0; color: var(--dim); }
  .seg2 { display: flex; gap: 4px; }
  .seg2 button { min-width: 96px; }
  .seg2 .sel { background: var(--hit); color: var(--on-hit); border-color: var(--hit); }
  .status { padding: 0 4px; }
  .err { padding: 0 4px; color: var(--err); }
  .rec { background: #7a1f1f; border-color: #c33; }
</style>
