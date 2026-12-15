// Regenerates the link-preview card: public/og-image.svg (the source, hand-drawn vector of the current UI)
// and public/og-image.png (1200x630 raster of it; Facebook, X, LinkedIn, Telegram, WhatsApp and iMessage do not accept SVG).
//   node scripts/make-og.mjs
// The PNG step needs Playwright with Chromium; it is not a dependency of the project and not part of the build.
// Pass --svg-only to skip it. When the UI changes, update the shapes below to match and rerun.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const W = 1200;
const H = 630;

// --- palette (taken from the app) -------------------------------------------------------------
const AMBER = '#ffb300';
const INK = '#f2f2f2';
const PANEL = '#262626';
const LINE = '#4a4a4a';
const BLUE = '#3b6fd9';
const TRACKS = [
  { name: 'Kick', bar: '#4aa3ff', clip: '#3f6c8f' },
  { name: 'Snare', bar: '#ff9a3c', clip: '#8a6040' },
  { name: 'Hat', bar: '#5fd068', clip: '#4f7c4f' },
  { name: 'Bass', bar: '#d9a577', clip: '#7a6c58' },
];
const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const rect = (x, y, w, h, r, attrs) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${attrs}/>`;
const text = (x, y, size, fill, s, attrs = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${attrs}>${s}</text>`;

// --- phone screen, drawn in the 390x844 CSS-pixel space of a phone ----------------------------
function phoneScreen() {
  const o = [];
  o.push(rect(0, 0, 390, 844, 0, 'fill="#121212"'));

  // top bar: logo, project pill, position, undo, more
  o.push(text(14, 36, 19, AMBER, 'Groove', 'font-weight="800"'));
  o.push(rect(84, 7, 152, 43, 21.5, `fill="#181818" stroke="${LINE}" stroke-width="1.5"`));
  o.push(text(98, 36, 17, INK, 'My beat'));
  o.push('<path d="M216 25h10l-5 7z" fill="#e8e8e8"/>');
  o.push(text(247, 35, 17, '#8f8f8f', '1.1', 'letter-spacing="2"'));
  o.push(`<circle cx="306" cy="28" r="22" fill="#1b1b1b" stroke="${LINE}" stroke-width="1.5"/>`);
  o.push('<path d="M298 31c0-5 4-8 9-6 3 1 5 3 5 6" fill="none" stroke="#777" stroke-width="2" stroke-linecap="round"/><path d="M296 27l2 5 5-2" fill="none" stroke="#777" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
  o.push(`<circle cx="356" cy="28" r="22" fill="#1b1b1b" stroke="${LINE}" stroke-width="1.5"/>`);
  o.push('<g fill="#e8e8e8"><circle cx="347" cy="28" r="2"/><circle cx="356" cy="28" r="2"/><circle cx="365" cy="28" r="2"/></g>');

  // launch quantise row
  o.push(text(6, 84, 15, '#8a8a8a', 'Launch'));
  o.push(rect(63, 64, 238, 43, 3, 'fill="#383838" stroke="#555" stroke-width="1"'));
  o.push(text(68, 92, 15, INK, '1 bar'));
  o.push('<path d="M284 82l6 6 6-6" fill="none" stroke="#fff" stroke-width="2"/>');
  o.push(rect(308, 64, 76, 43, 10, `fill="#1d1d1d" stroke="#333" stroke-width="1.5"`));
  o.push('<rect x="322" y="80" width="10" height="10" rx="1.5" fill="#6a6a6a"/>');
  o.push(text(338, 92, 15, '#6a6a6a', 'All'));

  // tracks fold-out
  o.push('<path d="M8 124l9 6-9 6z" fill="#e8e8e8"/>');
  o.push(text(22, 138, 14, INK, 'Tracks · 8'));

  // 1-4 / 5-8 scene pages
  o.push(rect(6, 161, 188, 44, 14, `fill="${BLUE}"`));
  o.push(text(100, 190, 15, '#fff', '1–4', 'text-anchor="middle"'));
  o.push(rect(196.5, 161.5, 187, 43, 14, `fill="#1d1d1d" stroke="${LINE}" stroke-width="1.5"`));
  o.push(text(290, 190, 15, INK, '5–8', 'text-anchor="middle"'));

  // clip grid
  o.push(rect(6.5, 211.5, 377, 640, 22, `fill="#141414" stroke="${LINE}" stroke-width="1"`));
  TRACKS.forEach((t, c) => {
    const x = 59 + c * 81;
    o.push(rect(x, 214, 78.5, 3, 1.5, `fill="${t.bar}"`));
    o.push(text(x + 39, 233, 13, '#e0e0e0', t.name, 'text-anchor="middle"'));
    o.push(rect(x, 240.5, 78.5, 43, 10, `fill="#222" stroke="${LINE}" stroke-width="1"`));
    o.push(rect(x + 33, 255, 12, 12, 1.5, 'fill="#777"'));
  });
  for (let r = 0; r < 8; r++) {
    const y = 286 + r * 54;
    o.push(rect(9.5, y + 0.5, 47, 50, 10, `fill="#1d1d1d" stroke="${LINE}" stroke-width="1"`));
    o.push(`<path d="M22 ${y + 15}l11 7-11 7z" fill="#cfcfcf"/>`);
    o.push(text(38, y + 32, 15, INK, String(r + 1), 'font-weight="600"'));
    TRACKS.forEach((t, c) => {
      const x = 59 + c * 81;
      if (r === 0) {
        o.push(rect(x, y, 78.5, 51, 6, `fill="${t.clip}"${c === 0 ? ' stroke="#fff" stroke-width="2"' : ''}`));
        o.push(`<path d="M${x + 33} ${y + 17}l14 8.5-14 8.5z" fill="#fff"/>`);
      } else {
        o.push(rect(x + 0.5, y + 0.5, 77.5, 50, 6, `fill="${PANEL}" stroke="${LINE}" stroke-width="1"`));
        o.push(`<path d="M${x + 39} ${y + 19}v14M${x + 32} ${y + 26}h14" stroke="#a8a8a8" stroke-width="1.6" stroke-linecap="round"/>`);
      }
    });
  }

  // bottom dock: transport + tab bar
  o.push(rect(6.5, 725, 377, 112, 28, 'fill="#171717" stroke="#3a3a3a" stroke-width="1.5"'));
  o.push('<circle cx="43.5" cy="754" r="23.5" fill="#f3f3f3"/><path d="M38 742l17 12-17 12z" fill="#141414"/>');
  o.push('<circle cx="88" cy="755" r="23" fill="none" stroke="#ff5252" stroke-width="3"/><circle cx="88" cy="755" r="15" fill="#ff5252"/>');
  o.push(rect(114.5, 731.5, 83, 45, 22.5, `fill="#1a1a1a" stroke="${AMBER}" stroke-width="1.8"`));
  o.push(`<path d="M127 747h16M127 754h22M127 761h12" stroke="${AMBER}" stroke-width="2.4" stroke-linecap="round"/>`);
  o.push(text(150, 760, 16, AMBER, 'Song', 'font-weight="700"'));
  o.push(rect(202.5, 731.5, 91, 45, 22.5, `fill="#1a1a1a" stroke="${LINE}" stroke-width="1.5"`));
  o.push(text(212, 761, 20, INK, '–', 'font-weight="300"'));
  o.push(text(248, 761, 20, INK, '123', 'text-anchor="middle" font-weight="500"'));
  o.push(text(279, 761, 20, INK, '+', 'font-weight="300"'));
  o.push(rect(298.5, 731.5, 78, 45, 22.5, `fill="#1a1a1a" stroke="${LINE}" stroke-width="1.5"`));
  o.push(text(312, 760, 15, INK, '‹', 'font-weight="500"'));
  o.push(text(337, 760, 15, INK, 'P1', 'text-anchor="middle" font-weight="600"'));
  o.push(text(362, 760, 15, INK, '›', 'text-anchor="middle" font-weight="500"'));

  const tabs = [
    ['Clips', 'M0 0h8v8h-8zM10 0h8v8h-8zM0 10h8v8h-8zM10 10h8v8h-8z'],
    ['Steps', 'M0 4h5v10h-5zM7 4h5v10h-5zM14 4h5v10h-5z'],
    ['Sound', 'M0 9h4l2-6 4 12 3-9 2 3h4'],
    ['Timeline', 'M0 3h18M0 9h12M0 15h16'],
    ['Mixer', 'M3 0v18M9 0v18M15 0v18'],
    ['Live', 'M10 0L3 10h6l-2 8 8-11h-6z'],
  ];
  tabs.forEach(([name, d], i) => {
    const cx = 43.5 + i * 60.7;
    const on = i === 0;
    if (on) o.push(rect(cx - 22, 787, 44, 28, 10, 'fill="#2e2e2e"'));
    const stroke = i === 0 ? INK : '#8a8a8a';
    if (i === 0) o.push(`<path transform="translate(${cx - 9} 792)" d="${d}" fill="${stroke}"/>`);
    else if (i === 1 || i === 5) o.push(`<path transform="translate(${cx - 9} 793)" d="${d}" fill="${stroke}"/>`);
    else o.push(`<path transform="translate(${cx - 9} 793)" d="${d}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
    o.push(text(cx, 830, 12.5, on ? INK : '#8a8a8a', name, 'text-anchor="middle"'));
  });
  return o.join('\n');
}

// --- desktop window, drawn in the 1280x800 CSS-pixel space of a laptop -------------------------
function desktopScreen() {
  const o = [];
  o.push(rect(0, 0, 1280, 800, 0, 'fill="#121212"'));
  // top bar
  o.push(rect(6, 6, 1268, 44, 8, `fill="#181818" stroke="${LINE}" stroke-width="2"`));
  o.push(text(18, 36, 20, AMBER, 'Groove', 'font-weight="800"'));
  o.push(rect(94, 16, 84, 24, 5, `fill="#2a2a2a" stroke="#555" stroke-width="1.5"`));
  o.push(rect(316, 13, 55, 30, 5, `fill="#232323" stroke="#555" stroke-width="2"`));
  o.push('<path d="M335 20l15 8-15 8z" fill="#f2f2f2"/>');
  o.push(text(406, 36, 20, '#cfcfcf', '1.1', 'text-anchor="middle"'));
  o.push(text(568, 36, 20, INK, '123', 'text-anchor="middle"'));
  o.push(rect(721, 11, 82, 8, 4, `fill="#3a3a3a"`)); o.push(`<circle cx="729" cy="15" r="8" fill="${AMBER}"/>`);
  o.push(rect(1074, 16, 100, 24, 6, 'fill="#2a1a1a" stroke="#a33" stroke-width="2"'));
  o.push('<circle cx="1090" cy="28" r="5" fill="#ff5252"/>');
  o.push(rect(1236, 14, 30, 28, 6, `fill="#232323" stroke="#555" stroke-width="2"`));
  // left nav
  o.push(rect(8, 60, 78, 734, 8, `fill="#171717" stroke="${LINE}" stroke-width="2"`));
  [['Create', 'M0 0h8v8h-8zM11 0h8v8h-8zM0 11h8v8h-8zM11 11h8v8h-8z', true], ['Arrange', 'M0 3h19M0 10h13M0 17h17', false], ['Mix', 'M3 0v19M10 0v19M17 0v19', false], ['Perform', '', false]].forEach(([n, d, on], i) => {
    const y = 74 + i * 76;
    if (on) o.push(rect(8, y - 6, 78, 70, 8, `fill="#202020" stroke="${LINE}" stroke-width="1.5"`), rect(8, y - 6, 4, 70, 2, `fill="${BLUE}"`));
    const c = on ? INK : '#8a8a8a';
    if (d) o.push(`<path transform="translate(${38} ${y + 6})" d="${d}" ${on ? `fill="${c}"` : `fill="none" stroke="${c}" stroke-width="2.4"`}/>`);
    else o.push(`<circle cx="47" cy="${y + 16}" r="9" fill="none" stroke="${c}" stroke-width="2.4"/><circle cx="47" cy="${y + 16}" r="4" fill="${c}"/>`);
    o.push(text(47, y + 50, 14, c, n, 'text-anchor="middle"'));
  });
  // clip grid
  o.push(rect(96, 143, 830, 318, 6, 'fill="#141414" stroke="#444" stroke-width="2"'));
  const clipCols = ['#3f6c8f', '#8a6040', '#4f7c4f', '#7a6c58', null, '#8a6040', null, null];
  const bars = ['#4aa3ff', '#ff9a3c', '#5fd068', '#d9a577', '#cfcfcf', '#ff9a3c', '#b48cff', '#3cd6c4'];
  for (let c = 0; c < 8; c++) {
    const x = 129 + c * 99.7;
    o.push(rect(x, 145, 96, 3, 1.5, `fill="${bars[c]}"`));
    o.push(rect(x + 25, 153, 46, 14, 3, 'fill="#3a3a3a"'));
    o.push(rect(x, 172, 96, 28, 4, `fill="#222" stroke="#444" stroke-width="1.5"`));
    for (let r = 0; r < 7; r++) {
      const y = 205 + r * 38;
      if (r === 0 && clipCols[c]) o.push(rect(x, y, 96, 35, 4, `fill="${clipCols[c]}"${c === 0 ? ' stroke="#fff" stroke-width="2"' : ''}`), `<path d="M${x + 44} ${y + 11}l10 6-10 6z" fill="#fff"/>`);
      else if (y < 440) o.push(rect(x + 0.5, y, 95, 35, 4, `fill="${PANEL}" stroke="#4a4a4a" stroke-width="1.5"`), `<path d="M${x + 48} ${y + 11}v13M${x + 41.5} ${y + 17.5}h13" stroke="#a8a8a8" stroke-width="1.6"/>`);
    }
  }
  // step sequencer below
  o.push(rect(96, 470, 830, 324, 6, 'fill="#141414" stroke="#444" stroke-width="2"'));
  o.push(rect(108, 480, 50, 12, 3, 'fill="#3a3a3a"'));
  const pat = [[1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0], [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0]];
  pat.forEach((row, r) => {
    const y = 560 + r * 62;
    o.push(rect(108, y - 38, 44, 12, 3, 'fill="#3a3a3a"'));
    o.push(rect(844, y - 40, 24, 22, 4, 'fill="#232323" stroke="#555" stroke-width="1.5"'), rect(878, y - 40, 24, 22, 4, 'fill="#232323" stroke="#555" stroke-width="1.5"'));
    row.forEach((on, s) => o.push(rect(108 + s * 51, y - 14, 48, 24, 4, on ? 'fill="#f4f4f4"' : 'fill="#262626" stroke="#3a3a3a" stroke-width="1.5"')));
  });
  // right inspector
  o.push(rect(935, 62, 335, 566, 6, 'fill="#171717" stroke="#444" stroke-width="2"'));
  const chips = [[948, 72, 100, 'on'], [1012, 72, 100], [1075, 72, 70], [1140, 72, 70]];
  [['#3b6fd9', 950, 74, 98], [PANEL, 1013, 74, 78], [PANEL, 1076, 74, 52], [PANEL, 1139, 74, 58], [PANEL, 1202, 74, 56]].forEach(([f, x, y, w]) => o.push(rect(x, y, w, 24, 4, `fill="${f}" stroke="#555" stroke-width="1.5"`)));
  void chips;
  [[950, 104, 100], [1054, 104, 100], [1158, 104, 100]].forEach(([x, y, w]) => o.push(rect(x, y, w, 24, 4, `fill="${PANEL}" stroke="#555" stroke-width="1.5"`)));
  [[950, 156, 100, 0], [1054, 156, 100, 1], [1158, 156, 100, 0]].forEach(([x, y, w, on]) => o.push(rect(x, y, w, 24, 4, on ? 'fill="#3b6fd9"' : `fill="${PANEL}" stroke="#555" stroke-width="1.5"`)));
  [[260, 0.5], [290, 0.5], [320, 1]].forEach(([y, v]) => o.push(rect(1050, y - 8, 148, 6, 3, 'fill="#3a3a3a"'), rect(1050, y - 8, 148 * v, 6, 3, `fill="${AMBER}"`), `<circle cx="${1050 + 148 * v}" cy="${y - 5}" r="7" fill="${AMBER}"/>`));
  ['Evolve', 'Generate', 'Voice', 'Vocal FX'].forEach((_, i) => o.push(rect(950, 385 + i * 40, 308, 33, 4, `fill="#1c1c1c" stroke="#555" stroke-width="1.5"`), rect(959, 397 + i * 40, 52, 9, 3, 'fill="#4a4a4a"')));
  o.push(rect(950, 596, 308, 24, 4, `fill="${PANEL}" stroke="#555" stroke-width="1.5"`));
  return o.join('\n');
}

// --- the card ----------------------------------------------------------------------------------
function logoGrid() {
  const on = [0, 3, 5, 8, 10, 13];
  return Array.from({ length: 16 }, (_, i) => rect(88 + (i % 4) * 19, 128 + Math.floor(i / 4) * 19, 14, 14, 3, `fill="${on.includes(i) ? AMBER : '#3a3a3a'}"`)).join('');
}

function chip(x, y, w, label, hot) {
  const c = hot ? AMBER : '#e6e6e6';
  return rect(x + 1, y + 1, w - 2, 42, 21, `fill="${hot ? 'rgba(255,179,0,.06)' : 'rgba(255,255,255,.04)'}" stroke="${hot ? AMBER : LINE}" stroke-width="2"`) + text(x + w / 2, y + 30, 22, c, label, 'text-anchor="middle"');
}

function build() {
  const phoneScale = 0.636;
  const phoneW = 390 * phoneScale; // 248
  const phoneH = 844 * phoneScale; // 537
  const bezel = 9;
  const phoneX = 812;
  const phoneY = 37;
  const deskScale = 0.3;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-labelledby="t d">
<title id="t">Groove — groovebox for jamming</title>
<desc id="d">Groove link-preview card: the clip launcher on a phone in front of the desktop layout, with the tagline "A groovebox for jamming, right in your browser."</desc>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1b1b"/><stop offset="1" stop-color="#101010"/></linearGradient>
  <radialGradient id="glow" cx="0.82" cy="0.2" r="0.62"><stop offset="0" stop-color="#3a2f12"/><stop offset="1" stop-color="#3a2f12" stop-opacity="0"/></radialGradient>
  <filter id="shadow" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="26" stdDeviation="26" flood-color="#000" flood-opacity=".7"/></filter>
  <clipPath id="phoneClip"><rect width="390" height="844" rx="46"/></clipPath>
  <clipPath id="deskClip"><rect width="1280" height="800" rx="14"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>

<!-- desktop layout, behind -->
<g transform="translate(628 104) scale(${deskScale})" filter="url(#shadow)">
  <rect x="-10" y="-10" width="1300" height="820" rx="22" fill="#0a0a0a" stroke="#3d3d3d" stroke-width="6"/>
  <g clip-path="url(#deskClip)">${desktopScreen()}</g>
</g>

<!-- left column -->
${logoGrid()}
${text(180, 193, 92, INK, 'Groove', 'font-weight="800" letter-spacing="-2"')}
${text(88, 272, 38, '#d8d8d8', 'A groovebox for jamming,', 'font-weight="500"')}
${text(88, 320, 38, '#d8d8d8', 'right in your browser.', 'font-weight="500"')}
${chip(88, 366, 118, 'Session', true)}${chip(218, 366, 130, 'Piano roll')}${chip(360, 366, 172, 'Arrangement')}
${chip(88, 420, 156, 'Automation')}${chip(256, 420, 100, 'Evolve', true)}${chip(368, 420, 92, 'Voice')}
${text(88, 572, 24, '#9a9a9a', 'Free · works offline · no install', 'letter-spacing=".3"')}

<!-- phone, in front -->
<g transform="translate(${phoneX} ${phoneY}) rotate(3 ${(phoneW + bezel * 2) / 2} ${(phoneH + bezel * 2) / 2})" filter="url(#shadow)">
  <rect width="${phoneW + bezel * 2}" height="${phoneH + bezel * 2}" rx="42" fill="#0a0a0a" stroke="#3d3d3d" stroke-width="3"/>
  <g transform="translate(${bezel} ${bezel}) scale(${phoneScale})"><g clip-path="url(#phoneClip)">${phoneScreen()}</g></g>
</g>
</svg>
`;
}

const svg = build();
writeFileSync(join(root, 'public', 'og-image.svg'), svg);
console.log(`public/og-image.svg  ${svg.length} bytes`);

if (!process.argv.includes('--svg-only')) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><body style="margin:0;background:#101010">${svg}</body>`);
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
    writeFileSync(join(root, 'public', 'og-image.png'), png);
    console.log(`public/og-image.png  ${png.length} bytes`);
  } finally {
    await browser.close();
  }
}
