/** Sharing the app's link. The card people see comes from the page's Open Graph tags (index.html). */

export interface ShareData { title: string; text: string; url: string }
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** The link to share: this page without any query or hash, so a link never carries local state. */
export function shareData(loc: Pick<Location, 'origin' | 'pathname'>): ShareData {
  return {
    title: 'Groove — groovebox for jamming',
    text: 'Make beats and jam live in the browser: clips, piano roll, arrangement, effects. Free, works offline.',
    url: loc.origin + loc.pathname,
  };
}

interface Nav {
  share?: (d: ShareData) => Promise<void>;
  canShare?: (d: ShareData) => boolean;
  clipboard?: { writeText: (s: string) => Promise<void> };
}

/** The system share sheet when there is one, otherwise copy the link. */
export async function shareLink(nav: Nav, data: ShareData): Promise<ShareResult> {
  if (nav.share && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled'; // the person closed the sheet
      // anything else: fall through to copying
    }
  }
  try {
    if (!nav.clipboard) return 'failed';
    await nav.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export interface FileShareData { files: File[]; title?: string; text?: string }
export type FileShareResult = 'shared' | 'cancelled' | 'unsupported' | 'failed';

interface FileNav {
  share?: (d: FileShareData) => Promise<void>;
  canShare?: (d: FileShareData) => boolean;
}

/**
 * Sends a file through the system share sheet (a messenger, Files, AirDrop). 'unsupported' means this browser cannot share
 * files (no sheet, or it refuses this kind of file): the caller saves the file instead. The sheet only opens from a tap, so
 * call this straight from the click handler, with the file already made.
 */
export async function shareFile(nav: FileNav, file: File, data: { title?: string; text?: string } = {}): Promise<FileShareResult> {
  const payload: FileShareData = { files: [file], ...data };
  if (!nav.share || !nav.canShare || !nav.canShare(payload)) return 'unsupported';
  try {
    await nav.share(payload);
    return 'shared';
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
