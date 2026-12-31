import type { Project } from './model';
import { encodeShare, MAX_SHARE_URL, shareUrl, tracksWithSamples } from './projects';
import { shareLink, type ShareResult } from './share';

export interface BeatLink {
  /** 'toobig': the beat does not fit in a link */
  status: ShareResult | 'toobig';
  /** the link, so it can be shown when nothing could send or copy it */
  url: string;
  /** names of the tracks whose samples stay on this device: a link cannot carry audio */
  samples: string[];
}

type Nav = Parameters<typeof shareLink>[0];

/** A link that opens this beat in Groove, sent through the share sheet or copied. Shared by the Projects sheet and the phone's Share page. */
export async function shareBeat(
  project: Project,
  words: { title: string; text: string },
  loc: Pick<Location, 'origin' | 'pathname'>,
  nav: Nav,
  name = '',
): Promise<BeatLink> {
  const url = shareUrl(loc, await encodeShare(project, name));
  const samples = tracksWithSamples(project);
  if (url.length > MAX_SHARE_URL) return { status: 'toobig', url, samples };
  return { status: await shareLink(nav, { ...words, url }), url, samples };
}
