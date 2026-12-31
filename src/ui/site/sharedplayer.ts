import { Engine } from '../../engine/engine';
import { registerSample } from '../../engine/samples';
import { arrBars } from '../../arrangement';
import type { Project } from '../../model';
import { toHear } from '../../store/shared';
import { Store } from '../../store/store';

/** A shared beat on its page, played by the app's own engine, so it sounds as its author heard it. A chunk of its own, with Tone.js in it. */
export class SharedPlayer {
  private engine: Engine;
  /** how far along it is, 0..1 */
  onPlace: (at: number) => void = () => {};

  private constructor(p: Project) {
    this.engine = new Engine(new Store(p));
    const bars = p.mode === 'arrangement' ? arrBars(p.arr) : 0;
    const steps = p.patterns[p.current].length;
    this.engine.onPosition = (pos) => this.onPlace(bars ? (Math.max(0, pos.bar) + pos.step / 16) / bars : (Math.max(0, pos.pos) % steps) / steps);
  }

  /** With all its audio decoded: Play has to start inside the press, with nothing left to wait for. */
  static async load(project: Project, file: (sample: string) => Promise<Blob>): Promise<SharedPlayer> {
    const p = toHear(project);
    const samples = [...new Set(p.tracks.map((t) => t.sample).filter((s): s is string => !!s))];
    await Promise.all(samples.map(async (s) => {
      const blob = await file(s);
      await registerSample(s, blob).catch(() => {}); // a file this browser can't decode: the rest still plays
    }));
    return new SharedPlayer(p);
  }

  play() { return this.engine.play(); }
  stop() { this.engine.stop(); }
}
