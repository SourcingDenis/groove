import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadSample, isAudio, listSamples, MAX_FILE_BYTES, mergeSamples, projectNumber, signedIn, signIn, SignInNeeded, signOut } from '../src/connect/drive';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function serve(...answers: Response[]) {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => answers.shift()!);
  vi.stubGlobal('fetch', f);
  return { f, params: (i: number) => new URL(f.mock.calls[i][0]).searchParams };
}
type Config = google.accounts.oauth2.TokenClientConfig;
/** Google's sign-in, answering at once. */
function stubGoogle(answer: (c: Config) => void) {
  const revoke = vi.fn();
  vi.stubGlobal('google', { accounts: { oauth2: { revoke, initTokenClient: (c: Config) => ({ requestAccessToken: () => answer(c) }) } } });
  return revoke;
}
const grant = (c: Config) => c.callback({ access_token: 'tok', expires_in: '3600' } as google.accounts.oauth2.TokenResponse);

beforeEach(async () => { stubGoogle(grant); await signIn(); });
afterEach(() => { signOut(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('sign-in', () => {
  it('asks only for the files the person picks', async () => {
    let scope = '';
    stubGoogle((c) => { scope = c.scope; grant(c); });
    expect(await signIn()).toBe(true);
    expect(scope).toBe('https://www.googleapis.com/auth/drive.file');
  });
  it('closing the window or saying no is not an error; a blocked popup is', async () => {
    stubGoogle((c) => c.error_callback!({ type: 'popup_closed' } as never));
    expect(await signIn()).toBe(false);
    stubGoogle((c) => c.callback({ error: 'access_denied' } as never));
    expect(await signIn()).toBe(false);
    stubGoogle((c) => c.error_callback!({ type: 'popup_failed_to_open' } as never));
    await expect(signIn()).rejects.toThrow(/pop-ups/);
  });
  it('ends with the token, on 401 and on disconnect', async () => {
    vi.useFakeTimers();
    await signIn();
    vi.advanceTimersByTime(3600_000);
    expect(signedIn()).toBe(false);
    await signIn();
    serve(json({}, 401));
    await expect(listSamples()).rejects.toBeInstanceOf(SignInNeeded);
    expect(signedIn()).toBe(false);
    const revoke = stubGoogle(grant);
    await signIn();
    signOut();
    expect(revoke).toHaveBeenCalledWith('tok', expect.anything());
    const { f } = serve();
    await expect(listSamples()).rejects.toBeInstanceOf(SignInNeeded);
    expect(f).not.toHaveBeenCalled();
  });
});

it('lists every page of picked audio with the token, by name', async () => {
  const { f, params } = serve(
    json({ nextPageToken: 'p2', files: [
      { id: 'a', name: 'kick 10.wav', mimeType: 'application/octet-stream', size: '1200' },
      { id: 'x', name: 'readme.txt', mimeType: 'text/plain', size: '5' },
    ] }),
    json({ files: [{ id: 'b', name: 'kick 9', mimeType: 'audio/mpeg', size: '900' }] }),
  );
  expect(await listSamples()).toEqual([{ id: 'b', name: 'kick 9', bytes: 900 }, { id: 'a', name: 'kick 10.wav', bytes: 1200 }]);
  expect(params(1).get('pageToken')).toBe('p2');
  expect(f.mock.calls[0][1]?.headers).toEqual({ Authorization: 'Bearer tok' });
});

describe('downloads', () => {
  const s = { id: 'a', name: 'k.wav', bytes: 4 };
  it('gets the file itself', async () => {
    const { params } = serve(new Response('RIFF'));
    expect(await (await downloadSample(s)).text()).toBe('RIFF');
    expect(params(0).get('alt')).toBe('media');
  });
  it('explains a deleted file, a limit and a refusal', async () => {
    serve(json({}, 404));
    await expect(downloadSample(s)).rejects.toThrow(/no longer/);
    serve(json({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403));
    await expect(downloadSample(s)).rejects.toThrow(/busy/);
    serve(json({ error: { message: 'Drive API is off' } }, 403));
    await expect(downloadSample(s)).rejects.toThrow(/Drive API is off/);
  });
  it('refuses a huge file before downloading it', async () => {
    const { f } = serve();
    await expect(downloadSample({ ...s, bytes: MAX_FILE_BYTES + 1 })).rejects.toThrow(/50 MB/);
    expect(f).not.toHaveBeenCalled();
  });
});

it('small helpers', () => {
  expect(projectNumber('123456-abc.apps.googleusercontent.com')).toBe('123456');
  expect(isAudio('a.FLAC', 'application/octet-stream')).toBe(true);
  expect(isAudio('a.zip', 'application/octet-stream')).toBe(false);
  expect(mergeSamples([{ id: '1', name: 'b', bytes: 1 }], [{ id: '2', name: 'a', bytes: 1 }, { id: '1', name: 'b', bytes: 1 }]).map((s) => s.id)).toEqual(['2', '1']);
});
