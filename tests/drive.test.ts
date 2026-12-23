import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadSample, folderId, listFolder, MAX_FILE_BYTES, openFolder } from '../src/connect/drive';

const ID = '1AbC_def-GhIjKlMnOpQrStUv';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function serve(...answers: Response[]) {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => answers.shift()!);
  vi.stubGlobal('fetch', f);
  return { f, params: (i: number) => new URL(f.mock.calls[i][0]).searchParams };
}
afterEach(() => vi.unstubAllGlobals());

describe('folderId', () => {
  it('reads the links Drive gives, and a bare id', () => {
    for (const s of [
      `https://drive.google.com/drive/folders/${ID}?usp=sharing`,
      `https://drive.google.com/drive/u/1/folders/${ID}`,
      `drive.google.com/drive/folders/${ID}`,
      `https://drive.google.com/open?id=${ID}`,
      `  ${ID} `,
    ]) expect(folderId(s), s).toBe(ID);
  });
  it('refuses anything else, so nothing odd reaches the query', () => {
    for (const s of ['', 'my samples', `https://example.com/drive/folders/${ID}`, "https://drive.google.com/open?id=a'%20or%20'b", `https://drive.google.com/file/d/${ID}/view`])
      expect(folderId(s), s).toBeNull();
  });
});

describe('listFolder', () => {
  it('follows pages and keeps folders and audio, also audio Drive does not recognise', async () => {
    const { f, params } = serve(
      json({ nextPageToken: 'p2', files: [
        { id: 'f', name: 'Kicks', mimeType: 'application/vnd.google-apps.folder' },
        { id: 'a', name: 'kick.wav', mimeType: 'application/octet-stream', size: '1200' },
        { id: 'x', name: 'readme.txt', mimeType: 'text/plain', size: '5' },
      ] }),
      json({ files: [{ id: 'b', name: 'no extension', mimeType: 'audio/mpeg', size: '900' }] }),
    );
    expect(await listFolder(ID)).toEqual({
      folders: [{ id: 'f', name: 'Kicks' }],
      samples: [{ id: 'a', name: 'kick.wav', bytes: 1200 }, { id: 'b', name: 'no extension', bytes: 900 }],
    });
    expect(f).toHaveBeenCalledTimes(2);
    expect(params(0).get('q')).toContain(`'${ID}' in parents`);
    expect(params(0).has('pageToken')).toBe(false);
    expect(params(1).get('pageToken')).toBe('p2');
  });
});

describe('errors', () => {
  it('says what to do about a private folder, a limit and a refused key', async () => {
    serve(json({}, 404));
    await expect(openFolder(ID)).rejects.toThrow(/Anyone with the link/);
    serve(json({ error: { message: 'slow down', errors: [{ reason: 'userRateLimitExceeded' }] } }, 403));
    await expect(listFolder(ID)).rejects.toThrow(/busy/);
    serve(json({ error: { message: 'API key not valid.', errors: [{ reason: 'badRequest' }] } }, 400));
    await expect(listFolder(ID)).rejects.toThrow(/API key not valid/);
  });
  it('refuses a link to a file', async () => {
    serve(json({ id: ID, name: 'kick.wav', mimeType: 'audio/wav' }));
    await expect(openFolder(ID)).rejects.toThrow(/not a folder/);
  });
  it('refuses a huge file before downloading it', async () => {
    const { f } = serve();
    await expect(downloadSample({ id: 'a', name: 'set.wav', bytes: MAX_FILE_BYTES + 1 })).rejects.toThrow(/50 MB/);
    expect(f).not.toHaveBeenCalled();
  });
});

it('downloads the file itself', async () => {
  const { params } = serve(new Response('RIFF'));
  expect(await (await downloadSample({ id: 'a', name: 'k.wav', bytes: 4 })).text()).toBe('RIFF');
  expect(params(0).get('alt')).toBe('media');
});
