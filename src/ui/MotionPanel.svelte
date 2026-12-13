<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { canEvolve, mulberry32, mutate } from '../lab/genome';
  import { KnockDetector, ShakeDetector, Tilt } from '../lab/motion';
  import type { Project } from '../model';
  import type { Performer } from '../live/perform';
  import { getPreset } from '../presets';
  import type { Store } from '../store/store';

  interface Props {
    project: Project;
    store: Store;
    performer: Performer;
    /** track a knock plays and a shake changes */
    target: number;
    /** the XY pad's handler: tilt drives the same effect */
    perf: (x: number, y: number, active: boolean) => void;
  }
  let { project, store, performer, target, perf }: Props = $props();

  type PermState = { requestPermission?: () => Promise<'granted' | 'denied'> };
  const supported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;

  let on = $state(false);
  let tiltOn = $state(true);
  let knockOn = $state(true);
  let shakeOn = $state(false);
  let status = $state('');
  let dot = $state({ x: 0.5, y: 0.5 });
  let flash = $state('');
  let gotData = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  const tilt = new Tilt();
  const knock = new KnockDetector();
  const shake = new ShakeDetector();
  let muteKnockUntil = 0;

  const say = (s: string) => {
    flash = s;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (flash = ''), 900);
  };

  function onMotion(e: DeviceMotionEvent) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    gotData = true;
    const t = performance.now();
    if (shakeOn && shake.feed(t, a.x, a.y, a.z)) {
      muteKnockUntil = t + 1500;
      surprise();
      return;
    }
    if (knockOn && t >= muteKnockUntil) {
      const k = knock.feed(t, a.x, a.y, a.z);
      if (k) {
        performer.hit(target, undefined, k.vel);
        say(tl('Knock'));
      }
    }
  }

  function onOrient(e: DeviceOrientationEvent) {
    if (e.gamma == null || e.beta == null) return;
    gotData = true;
    if (!tiltOn) return;
    dot = tilt.feed(e.gamma, e.beta);
    perf(dot.x, dot.y, true);
  }

  /** shake: a random nudge to the target track's sound */
  function surprise() {
    const t = project.tracks[target];
    if (!t || !canEvolve(t.kind)) return;
    const base = t.patch ?? getPreset(t.kind, t.preset).config;
    store.setPatch(target, mutate(base, 0.6, mulberry32((Math.random() * 2 ** 32) >>> 0)));
    say(tl('Surprise!'));
  }

  async function enable() {
    status = '';
    const req = (DeviceMotionEvent as unknown as PermState).requestPermission;
    if (typeof req === 'function') {
      try {
        if ((await req.call(DeviceMotionEvent)) !== 'granted') { status = tl('Motion access was refused.'); return; }
      } catch {
        status = tl('Motion access was refused.');
        return;
      }
    }
    gotData = false;
    tilt.calibrate();
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('deviceorientation', onOrient);
    on = true;
    watchdog = setTimeout(() => { if (!gotData) status = tl('No motion data from this device.'); }, 1800);
  }

  function disable() {
    window.removeEventListener('devicemotion', onMotion);
    window.removeEventListener('deviceorientation', onOrient);
    clearTimeout(watchdog);
    perf(0, 0, false);
    on = false;
  }

  function toggleTilt() {
    tiltOn = !tiltOn;
    if (!tiltOn) perf(0, 0, false);
    else tilt.calibrate();
  }

  onDestroy(() => { if (on) disable(); clearTimeout(flashTimer); });
</script>

{#if supported}
  <div class="panel motion" data-tour="motion">
    <span class="lbl">{tl('Motion')}</span>
    <p class="hint">{tl('Tilt the phone to play the effect above, knock on it (or on the table it lies on) to play the selected instrument, shake it to change its sound.')}</p>
    {#if !on}
      <button class="primary" onclick={enable}>{tl('Turn on motion')}</button>
    {:else}
      <div class="row">
        <button class:sel={tiltOn} aria-pressed={tiltOn} onclick={toggleTilt}>{tl('Tilt')}</button>
        <button class:sel={knockOn} aria-pressed={knockOn} onclick={() => (knockOn = !knockOn)}>{tl('Knock')}</button>
        <button class:sel={shakeOn} aria-pressed={shakeOn} onclick={() => (shakeOn = !shakeOn)}>{tl('Shake')}</button>
      </div>
      <div class="row2">
        <div class="pad" aria-hidden="true"><i style:left="{dot.x * 100}%" style:top="{(1 - dot.y) * 100}%"></i></div>
        <div class="col">
          <button onclick={() => { tilt.calibrate(); dot = { x: 0.5, y: 0.5 }; }}>{tl('Calibrate')}</button>
          <button onclick={disable}>{tl('Turn off')}</button>
        </div>
      </div>
      <p class="flash" aria-live="polite">{flash}&nbsp;</p>
    {/if}
    {#if status}<p class="err" role="alert">{status}</p>{/if}
  </div>
{/if}

<style>
  .panel { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .err { margin: 0; font-size: var(--fs-body); color: var(--on); }
  .flash { margin: 0; font-size: var(--fs-body); min-height: 18px; color: var(--on); }
  .row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
  .row button { min-width: 0; }
  .row2 { display: grid; grid-template-columns: 88px 1fr; gap: 8px; }
  .col { display: flex; flex-direction: column; gap: 4px; }
  .pad { position: relative; width: 88px; height: 88px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .pad i { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: var(--on); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
</style>
