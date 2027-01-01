import { describe, expect, it } from 'vitest';
import { bankVoice, type Wanted } from '../src/engine/bank';
import type { Voice } from '../src/engine/instruments';

function made() {
  const log: string[] = [];
  const disposed: string[] = [];
  const voice = (name: string, takes = false): Voice => ({
    node: { connect: () => {}, dispose: () => {} } as unknown as Voice['node'],
    trigger: (time) => log.push(`${name}:hit@${time}`),
    releaseHeld: (time) => log.push(`${name}:release@${time}`),
    setParams: (p) => log.push(`${name}:tone ${p.tone}`),
    ...(takes && { respec: () => (log.push(`${name}:respec`), true) }),
    dispose: () => disposed.push(name),
  });
  const wanted = (key: string, name: string, sig = name, base = name, takes = false): Wanted => ({ key, sig, base, cfg: {} as never, make: () => voice(name, takes) });
  const later: (() => void)[] = [];
  const bank = bankVoice({ dispose: () => {} } as unknown as Voice['node'], () => 0, (f) => later.push(f));
  return { bank, log, disposed, wanted, ring: () => later.splice(0).forEach((f) => f()) };
}
const hit = (bank: Voice, time: number, timbre?: string) => bank.trigger(time, 1, [60], { timbre });

describe('a voice with several sounds', () => {
  it('plays each hit with the sound it names, the track’s own for one it does not have', () => {
    const { bank, log, wanted } = made();
    bank.set([wanted('', 'own'), wanted('b', 'other')]);
    hit(bank, 1, '');
    hit(bank, 2, 'b');
    hit(bank, 3, 'gone');
    // a note held by the sound that was left is let go
    expect(log).toEqual(['own:hit@1', 'own:release@2', 'other:hit@2', 'other:release@3', 'own:hit@3']);
  });
  it('plays what is played by hand with the sound of the open scene', () => {
    const { bank, log, wanted } = made();
    bank.set([wanted('', 'own'), wanted('b', 'other')]);
    bank.at = 'b';
    hit(bank, 1);
    expect(log).toEqual(['other:hit@1']);
  });
  it('keeps the voices whose sound is the same, and hands a changed patch to one of its preset', () => {
    const { bank, log, disposed, wanted, ring } = made();
    bank.setParams({ tune: 0, decay: 0.5, tone: 0.3 });
    bank.set([wanted('', 'own'), wanted('b', 'other', 'other:1', 'acid', true)]);
    // a new voice takes the knobs where they stand
    expect(log).toEqual(['own:tone 0.3', 'other:tone 0.3']);
    log.length = 0;
    bank.set([wanted('', 'own'), wanted('b2', 'never', 'other:2', 'acid')]);
    expect(log).toEqual(['other:respec']);
    bank.set([wanted('', 'own')]);
    ring();
    expect(disposed).toEqual(['other']);
    bank.dispose();
    expect(disposed).toEqual(['other', 'own']);
  });
});
