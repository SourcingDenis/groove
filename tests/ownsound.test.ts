import { describe, expect, it, vi } from 'vitest';
import { createSound, creditsFor, faultOf, loadSoundKey, promptFor, saveSoundKey, SoundError, soundRequest } from '../src/connect/soundgen';
import { splitGroups } from '../src/export/render';
import { loopReady, rootOfSound, soundStart } from '../src/lab/root';
import { defaultParams, defaultProject, isSampled, migrate, type Project } from '../src/model';
import { decodeShare, encodeShare, fromFile, toFile } from '../src/projects';
import { Store } from '../src/store/store';
import { addTrack } from '../src/tracks';

const SR = 44100;
const tone = (midi: number, seconds = 1, silence = 0, partials = [1, 0.5, 0.3]) => {
  const f = 440 * 2 ** ((midi - 69) / 12);
  const from = Math.round(silence * SR);
  return Float32Array.from({ length: from + Math.round(seconds * SR) }, (_, i) => (i < from ? 0
    : 0.4 * partials.reduce((a, g, k) => a + g * Math.sin((2 * Math.PI * f * (k + 1) * (i - from)) / SR), 0) * Math.exp((-(i - from) / SR) * 1.5)));
};

describe('which note a sound is', () => {
  it.each([33, 45, 60, 67.3, 84])('hears %d, with its cents', (m) => {
    expect(rootOfSound(tone(m), SR)!).toBeCloseTo(m, 0);
    expect(Math.abs(rootOfSound(tone(m), SR)! - m)).toBeLessThan(0.15);
  });
  it('waits for the sound to begin', () => {
    const x = tone(57, 1, 0.3);
    expect(soundStart(x, SR)).toBeCloseTo(0.298, 2);
    expect(Math.abs(rootOfSound(x, SR)! - 57)).toBeLessThan(0.15);
  });
  it('says nothing about noise and silence', () => {
    let s = 1;
    const noise = Float32Array.from({ length: SR }, () => { s = (s * 16807) % 2147483647; return s / 1073741823 - 1; });
    expect(rootOfSound(noise, SR)).toBeNull();
    expect(rootOfSound(new Float32Array(SR), SR)).toBeNull();
    expect(rootOfSound(new Float32Array(100), SR)).toBeNull();
  });
});

describe('a sound that goes round', () => {
  it('has no jump at the seam, and starts as it was', () => {
    // a slow sine cut anywhere: played round as it is, it would click
    const x = Float32Array.from({ length: SR }, (_, i) => 0.8 * Math.cos((2 * Math.PI * 100.37 * i) / SR));
    const l = loopReady([x], SR);
    const y = l.sides[0];
    const step = Math.max(...Array.from({ length: 2000 }, (_, i) => Math.abs(x[i + 1] - x[i])));
    expect(Math.abs(y[Math.round(l.from * SR)] - y[Math.round(l.to * SR) - 1])).toBeLessThan(step * 2);
    expect(Array.from(y.slice(0, 50))).toEqual(Array.from(x.slice(0, 50)));
    expect(l.to).toBeGreaterThan(l.from);
  });
});

describe('a track that plays a sample', () => {
  const lead = defaultProject().tracks.findIndex((t) => t.kind === 'lead');
  it('takes the sound with its note, and a preset takes it off again', () => {
    const s = new Store(defaultProject());
    s.useSample(lead, { id: 'a', name: 'Brass', root: 57.2, loop: true });
    expect(s.get().tracks[lead]).toMatchObject({ sample: 'a', sampleName: 'Brass', root: 57.2, loop: true });
    expect(isSampled(s.get().tracks[lead])).toBe(true);
    s.setPreset(lead, s.get().tracks[lead].preset);
    expect(s.get().tracks[lead].sample).toBeNull();
    expect('root' in s.get().tracks[lead]).toBe(false);
    s.undo();
    expect(s.get().tracks[lead].sample).toBe('a');
  });
  it('gives a drum no note and a sampler one slice', () => {
    const s = new Store(defaultProject());
    s.useSample(0, { id: 'k', name: 'Thud', root: 40, loop: true });
    expect(s.get().tracks[0]).toMatchObject({ sample: 'k' });
    expect(s.get().tracks[0].root).toBeUndefined();
    expect(s.get().tracks[0].loop).toBeUndefined();
    const i = s.get().tracks.findIndex((t) => t.kind === 'sampler');
    s.useSample(i, { id: 'r', name: 'Rain' });
    expect(s.get().tracks[i]).toMatchObject({ sample: 'r', slices: 1 });
    s.applyKit('808');
    expect(s.get().tracks[0].sample).toBeNull();
    expect(s.get().tracks[i].sample).toBe('r');
  });
  it('comes from a saved sound', () => {
    const s = new Store(defaultProject());
    const t = s.get().tracks[lead];
    s.applySound(lead, { name: 'Brass', kind: t.kind, preset: t.preset, params: defaultParams(), arp: 'off', sample: 'a', root: 50 });
    expect(s.get().tracks[lead]).toMatchObject({ sample: 'a', sampleName: 'Brass', root: 50 });
    s.applySound(lead, { kind: t.kind, preset: t.preset, params: defaultParams(), arp: 'off' });
    expect(s.get().tracks[lead].sample).toBeNull();
  });
  it('is checked when a project is read', () => {
    const p = JSON.parse(JSON.stringify(defaultProject())) as Project;
    Object.assign(p.tracks[lead], { sample: 'a', root: 'high', loop: 'yes' });
    const t = migrate(p)!.tracks[lead];
    expect(t.sample).toBe('a');
    expect(t.root).toBeUndefined();
    expect(t.loop).toBeUndefined();
  });
  it('goes back to its preset in a link and travels whole in a file', async () => {
    const s = new Store(defaultProject());
    s.useSample(lead, { id: 'a', name: 'Brass', root: 57, loop: true });
    const back = (await decodeShare(await encodeShare(s.get())))!;
    expect(isSampled(back.tracks[lead])).toBe(false);
    expect(back.tracks[lead].root).toBeUndefined();
    const file = fromFile(await toFile('x', s.get(), { a: new Blob([new Uint8Array([1, 2, 3])]) }));
    expect(file.project.tracks[lead]).toMatchObject({ sample: 'a', root: 57, loop: true });
    expect(Object.keys(file.samples)).toEqual(['a']);
  });
});

describe('many tracks', () => {
  it('are rendered 16 at a time, only where someone is to be heard', () => {
    const wanted = Array.from({ length: 40 }, (_, i) => i < 3 || i === 39);
    expect(splitGroups(wanted)).toEqual([{ from: 0, count: 16 }, { from: 32, count: 8 }]);
    expect(splitGroups([true])).toEqual([{ from: 0, count: 1 }]);
    expect(splitGroups([false, false])).toEqual([]);
  });
  it('can be more than 16', () => {
    const p = defaultProject();
    while (p.tracks.length < 40) expect(addTrack(p, 'hat')).toBe(true);
    expect(migrate(JSON.parse(JSON.stringify(p)))!.tracks).toHaveLength(40);
  });
});

describe('sound from words', () => {
  const ask = { text: ' warm brass ', seconds: 2, loop: false, use: 'note' as const };
  it('asks for what the track needs, once', async () => {
    const send = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const blob = await createSound('sk_test', ask, undefined, send as unknown as typeof fetch);
    expect(blob.size).toBe(3);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/api\.elevenlabs\.io\/v1\/sound-generation\?output_format=mp3/);
    expect(init!.headers).toMatchObject({ 'xi-api-key': 'sk_test' });
    expect(String(url)).not.toContain('sk_test');
    const body = JSON.parse(String(init!.body));
    expect(body).toMatchObject({ duration_seconds: 2, loop: false, model_id: 'eleven_text_to_sound_v3' });
    expect(body.text).toMatch(/^warm brass\. single sustained musical note/);
    expect(promptFor({ text: 'thud', use: 'hit' })).toContain('one-shot');
  });
  it('stays inside the limits of the service', () => {
    const body = (seconds: number) => JSON.parse(String(soundRequest('k', { ...ask, seconds }).init.body)).duration_seconds;
    expect([body(0), body(2.5), body(99)]).toEqual([0.5, 2.5, 30]);
    expect(creditsFor(2)).toBe(80);
  });
  it('says what is wrong and does not try again', async () => {
    expect(faultOf(401, '{"detail":{"status":"invalid_api_key"}}')).toBe('key');
    expect(faultOf(401, '{"detail":{"status":"quota_exceeded"}}')).toBe('credits');
    expect(faultOf(401, '{"detail":{"status":"missing_permissions"}}')).toBe('rights');
    expect(faultOf(403, '')).toBe('rights');
    expect(faultOf(422, '')).toBe('text');
    expect(faultOf(429, '')).toBe('busy');
    expect(faultOf(500, '')).toBe('other');
    const refuse = vi.fn(async () => new Response('no', { status: 422 }));
    await expect(createSound('k', ask, undefined, refuse as unknown as typeof fetch)).rejects.toMatchObject({ fault: 'text' });
    expect(refuse).toHaveBeenCalledTimes(1);
    const off = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(createSound('k', ask, undefined, off as unknown as typeof fetch)).rejects.toBeInstanceOf(SoundError);
    await expect(createSound('k', ask, undefined, off as unknown as typeof fetch)).rejects.toMatchObject({ fault: 'offline' });
  });
  it('keeps the key in this browser and out of links and files', async () => {
    const box = new Map<string, string>();
    const s = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    saveSoundKey('  sk_secret_42 ', s);
    expect(loadSoundKey(s)).toBe('sk_secret_42');
    const p = new Store(defaultProject()).get();
    expect(JSON.stringify(p)).not.toContain('sk_secret_42');
    expect(await toFile('x', p, {})).not.toContain('sk_secret_42');
    expect(JSON.stringify(await decodeShare(await encodeShare(p)))).not.toContain('sk_secret_42');
    saveSoundKey('', s);
    expect(box.size).toBe(0);
  });
});
