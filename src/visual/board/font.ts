import latin from './font/latin.woff2?url';
import cyrillic from './font/cyrillic.woff2?url';

/**
 * The Board's own type: JetBrains Mono (SIL OFL 1.1, `font/OFL.txt`), one variable file for latin and one for cyrillic, 51 kB together.
 * Asked for when the Board opens; until it is here, and for other letters, the device's own monospace stands in.
 */
export const FONT = 'Groove Mono';
let asked = false;
export function loadFont() {
  if (asked || typeof FontFace === 'undefined') return;
  asked = true;
  for (const [url, unicodeRange] of [
    [latin, 'U+D, U+20-7E, U+A0-FF, U+131, U+152-153, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+20AC, U+2122, U+2191, U+2193, U+2212'],
    [cyrillic, 'U+301, U+401-40C, U+40E-44F, U+451-45C, U+45E-45F, U+490-491, U+2116'],
  ]) {
    const face = new FontFace(FONT, `url("${url}") format("woff2")`, { weight: '100 800', unicodeRange });
    document.fonts.add(face);
    // offline before the first visit: the stand-in stays
    face.load().catch(() => { asked = false; document.fonts.delete(face); });
  }
}
