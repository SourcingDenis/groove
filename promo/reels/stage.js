import { clock } from './clock.js';
clock.install();
const q = new URLSearchParams(location.search);
const g = (id) => document.getElementById(id).getContext('2d');
await Promise.all([document.fonts.load('800 40px JB'), document.fonts.load('500 40px JB')]);
const reel = await (await import(`./${q.get('reel')}.js`)).default({ dry: q.has('dry') });
const [back, front] = [g('back'), g('front')];
window.total = reel.frames;
window.reel = reel;
// a reel made of pictures (`still`) waits for them, and keeps nothing between two frames
window.frame = reel.still ? async (n) => { back.clearRect(0, 0, 1080, 1920); front.clearRect(0, 0, 1080, 1920); await reel.draw(n / 30, back, front, n); } : (n) => {
  clock.to((n * 1000) / 30);
  back.clearRect(0, 0, 1080, 1920); front.clearRect(0, 0, 1080, 1920);
  reel.draw(n / 30, back, front, n);
  clock.paint();
};
window.ready = true;
