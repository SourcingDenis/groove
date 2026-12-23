import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimSession, MIC_SAYS, MicError, micSays, openMic } from '../src/engine/mic';
import { UK } from '../src/lang/uk';

/** Safari's rule: no microphone in a `playback` session, and no question either. */
function phone(answer: () => Promise<unknown> = async () => ({ getTracks: () => [{ stop: () => {} }] }), state = 'denied') {
  const audioSession = { type: 'auto' };
  const asked = vi.fn();
  vi.stubGlobal('navigator', {
    audioSession,
    permissions: { query: async () => ({ state }) },
    mediaDevices: {
      getUserMedia: async () => {
        if (audioSession.type === 'playback') throw Object.assign(new Error(), { name: 'InvalidStateError' });
        asked();
        return answer();
      },
    },
  });
  return { audioSession, asked };
}
const named = (name: string) => async () => { throw Object.assign(new Error(), { name }); };
afterEach(() => vi.unstubAllGlobals());

describe('the microphone', () => {
  it('is asked for although the music holds the session as playback', async () => {
    const { audioSession, asked } = phone();
    claimSession();
    expect(audioSession.type).toBe('playback');
    const mic = await openMic();
    expect(asked).toHaveBeenCalledOnce();
    claimSession(); // ▶ during the recording must not end it
    expect(audioSession.type).toBe('play-and-record');
    mic.close();
    mic.close();
    expect(audioSession.type).toBe('playback');
  });
  it('keeps the session until the last of two recordings ends', async () => {
    const { audioSession } = phone();
    const a = await openMic(), b = await openMic();
    a.close();
    expect(audioSession.type).toBe('play-and-record');
    b.close();
    expect(audioSession.type).toBe('playback');
  });
  it('says why it did not start, and gives the session back', async () => {
    for (const [name, state, problem] of [['NotAllowedError', 'denied', 'blocked'], ['NotAllowedError', 'prompt', 'dismissed'], ['NotFoundError', 'prompt', 'missing'], ['NotReadableError', 'granted', 'busy']]) {
      const { audioSession } = phone(named(name), state);
      await expect(openMic()).rejects.toMatchObject({ problem });
      expect(audioSession.type).toBe('playback');
    }
    vi.stubGlobal('navigator', {});
    await expect(openMic()).rejects.toMatchObject({ problem: 'unavailable' });
  });
  it('has every message in Ukrainian', () => {
    for (const s of Object.values(MIC_SAYS)) expect(UK[s], s).toBeTruthy();
    expect(micSays(new MicError('blocked'))).toBe(MIC_SAYS.blocked);
  });
});
