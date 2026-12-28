#!/bin/sh
# promo/reels/stems.sh <reel>: renders the stems that the reel's own score asks for (the "how to" reels), four at a time; one newer than its beat stays.
set -e
cd "$(dirname "$0")/../.."
node promo/reels/rec.cjs "$1" audio | node -e '
const fs = require("fs"), at = (f) => fs.statSync(`promo/out/${f}`, { throwIfNoEntry: false })?.mtimeMs ?? 0, set = new Set(); for (const p of JSON.parse(fs.readFileSync(0)).parts) set.add(p.src);
const said = {}; for (const s of set) if (s.includes("/Voice-")) { const [beat, clip] = s.split("/Voice-"); (said[beat] ??= []).push(clip); set.delete(s); }
for (const [beat, clips] of Object.entries(said)) console.log("promo/voice.cjs", beat, clips.join());
for (const s of set) { const [, beat, scene, track] = s.match(/^(.+)\/([^-]+)-(.+)$/); if (at(`stems/${s}.s16`) < at(`beats/${beat}.groove`)) console.log("promo/stems.cjs", beat, scene, track); }' | xargs -r -P 4 -L 1 node
