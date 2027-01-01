// A look by its id (?id=crown). Opened by hand it plays with its sound on a click; make.mjs asks it for frames.
import '@fontsource-variable/martian-mono';
import '@fontsource-variable/onest';
import { Score, type Reel } from './score.ts';
import { pcm16, render, SR } from './sound.ts';
import { FONTS, type Look } from './type.ts';

const LOOKS: Record<string, () => Promise<{ reel: Reel; make: (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement) => Look }>> = { chase: () => import('./chase.ts'), angle: () => import('./angle.ts'), train: () => import('./train.ts'), crown: () => import('./crown.ts'), sand: () => import('./sand.ts'), word: () => import('./word.ts') };
const q = new URLSearchParams(location.search), id = q.get('id') ?? 'crown', fps = 30;
await Promise.all(FONTS.map((f) => document.fonts.load(f, "Aa1&'")));
const { reel, make } = await LOOKS[id](), score = new Score(reel), canvas = (x: string) => document.getElementById(x) as HTMLCanvasElement, look = make(score, canvas('front'), canvas('gl'));
Object.assign(window, {
  total: Math.round(score.seconds * fps), score, look, frame: (n: number, samples: number) => look.draw(n / fps, samples, fps),
  sound: async () => { const x = new Uint8Array(pcm16(await render(score)).buffer); let s = ''; for (let k = 0; k < x.length; k += 32768) s += String.fromCharCode(...x.subarray(k, k + 32768)); return btoa(s); },
  ready: true,
});
if (!q.has('still')) {
  const stage = document.getElementById('stage')!, fit = () => { const k = Math.min(innerWidth / 1080, innerHeight / 1920); stage.style.transform = `translate(${(innerWidth - 1080 * k) / 2}px,${(innerHeight - 1920 * k) / 2}px) scale(${k})`; };
  addEventListener('resize', fit); fit(); look.draw(0);
  let ctx: AudioContext | null = null;
  stage.onclick = async () => {
    if (ctx) return void (ctx.state === 'running' ? ctx.suspend() : ctx.resume());
    ctx = new AudioContext({ sampleRate: SR });
    const src = ctx.createBufferSource(); src.buffer = await render(score); src.loop = true; src.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.05; src.start(t0);
    const tick = () => { if (ctx!.state === 'running') look.draw(Math.max(0, ctx!.currentTime - t0 - (ctx!.outputLatency || 0)) % score.seconds, 2); requestAnimationFrame(tick); };
    tick();
  };
}
