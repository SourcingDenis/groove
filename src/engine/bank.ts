import type { VoiceConfig } from '../presets';
import type { Voice } from './instruments';

/** One of the sounds a track has to be ready with. */
export interface Wanted {
  /** what a hit names it by; '' is the track's own */
  key: string;
  /** changes when the sound itself does */
  sig: string;
  /** the preset under it: a voice of the same one may take the new patch as it plays */
  base: string;
  cfg: VoiceConfig | null;
  make: () => Voice;
}

export interface Bank extends Voice {
  set(list: Wanted[]): void;
  /** the sound of a hit that names none: what is played by hand */
  at: string;
  /** what an LFO on brightness moves, one for every sound that has it */
  tones<T>(of: (node: Voice['node']) => T | null): T[];
}

/** Several sounds of one track as one voice: each hit says which of them plays it, everything else goes to all. */
export function bankVoice(out: Voice['node'], now: () => number, later: (dispose: () => void) => void): Bank {
  type One = { sig: string; base: string; voice: Voice };
  let parts = new Map<string, One>();
  let last: One | undefined;
  let params: Parameters<Voice['setParams']>[0] | null = null;
  const all = (f: (v: Voice) => void) => parts.forEach((x) => f(x.voice));
  const pick = (key: string) => parts.get(key) ?? parts.get('')!;

  const bank: Bank = {
    node: out,
    at: '',
    set(list) {
      const next = new Map<string, One>();
      const spare = new Set(parts.values());
      for (const w of list) {
        const same = parts.get(w.key);
        if (same?.sig === w.sig && spare.delete(same)) next.set(w.key, same);
      }
      for (const w of list) {
        if (next.has(w.key)) continue;
        const fit = [...spare].find((x) => x.base === w.base && w.cfg && x.voice.respec?.(w.cfg));
        if (fit) {
          spare.delete(fit);
          fit.sig = w.sig;
          next.set(w.key, fit);
          continue;
        }
        const voice = w.make();
        voice.node.connect(out);
        if (params) voice.setParams(params);
        next.set(w.key, { sig: w.sig, base: w.base, voice });
      }
      parts = next;
      if (last && spare.has(last)) last = undefined;
      // what goes may still be ringing
      spare.forEach((x) => { x.voice.releaseHeld?.(now()); later(() => x.voice.dispose()); });
    },
    trigger(time, vel, notes, o) {
      const one = pick(o?.timbre ?? bank.at);
      // a note held in another sound would never hear that it is over
      if (last && last !== one) last.voice.releaseHeld?.(time);
      last = one;
      one.voice.trigger(time, vel, notes, o);
    },
    press(time, vel, notes) {
      const { voice } = (last = pick(bank.at));
      if (voice.press) voice.press(time, vel, notes);
      else voice.trigger(time, vel, notes);
    },
    lift: (time, notes) => all((v) => v.lift?.(time, notes)),
    releaseHeld: (time) => all((v) => v.releaseHeld?.(time)),
    cut: (time) => all((v) => (v.cut ? v.cut(time) : v.releaseHeld?.(time))),
    hush: (time) => all((v) => v.hush?.(time)),
    setParams(p) {
      params = p;
      all((v) => v.setParams(p));
    },
    tones: (of) => [...parts.values()].flatMap((x) => { const n = of(x.voice.node); return n ? [n] : []; }),
    dispose() {
      all((v) => v.dispose());
      parts.clear();
      out.dispose();
    },
  };
  return bank;
}
export const isBank = (v: Voice): v is Bank => 'tones' in v;
