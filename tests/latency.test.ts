import { describe, expect, it } from 'vitest';
import { outputDelay } from '../src/engine/engine';

describe('output delay', () => {
  it('reads the output latency from the native context the audio library wraps', () => {
    const native = { baseLatency: 0.01, outputLatency: 0.03 };
    expect(outputDelay(native)).toBeCloseTo(0.04);
    expect(outputDelay({ baseLatency: 0.01, _nativeAudioContext: native } as never)).toBeCloseTo(0.04);
  });

  it('is what is known, or nothing, where the browser does not say', () => {
    expect(outputDelay({ baseLatency: 0.01 } as never)).toBeCloseTo(0.01);
    expect(outputDelay({} as never)).toBe(0);
  });
});
