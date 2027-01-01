# Promo: beats and reels

Six beats written with the app's own generators and critics, and the reels made from them. Everything finished lands in `promo/out` (not in git).

```sh
node node_modules/.bin/vite --config promo/vite.config.mjs     # keep it running, port 5199
node promo/beats/render.cjs                                    # compose and balance: .groove files and links
node promo/beats/render.cjs --wav                              # the same files as WAV, about 3 minutes each
python3 promo/check.py promo/out/beats/undertow.wav@126        # loudness, peaks, bands, eight bars at a time

node promo/stems.cjs undertow Drop                             # a reel is mixed from stems (also glassteeth, firstlight, papermoon)
node promo/reels/rec.cjs draw patches > draw.json              # `draw` and `layers` also need one stem per patch
node promo/stems.cjs undertow Drop --patches draw.json         # (layers: glassteeth)
promo/reels/make.sh draw                                       # sound, frames, video
```

`six` takes its sound from the WAVs of all six beats. `reels/takes.cjs` writes `takes.json`, the real takes shown in `keep`. Post texts: `captions.md`.

The "how to" reels (`how-bass`, `how-drums`, `how-sidechain`, `how-swing`, `how-drop`) teach one thing each. Their beats are written by hand in `beats/howto.js`, a scene per step of the lesson, and `reels/howto.js` draws the drum machine from the same steps.

```sh
node promo/beats/render.cjs how-bass                           # how-swing also needs how-robot, the same drums without a feel
promo/reels/stems.sh how-bass                                  # the stems its score asks for
promo/reels/make.sh how-bass
node promo/reels/rec.cjs how-bass cover 655                    # the picture for the profile, in promo/out/frames/how-bass
```

The voice reels (`voc-hook`, `voc-line`, `voc-chop`, `voc-dark`, `voc-word`) are lessons too, made with the same commands. What they say is in `beats/voice.js`: two recorded voices (`assets/voices`, cut and tuned by its `make.py`) through Groove's own vocal effects, eight bars per clip. `stems.sh` renders the clips that are missing; after a change to `beats/voice.js` run `node promo/voice.cjs voc-hook` again.

`how-make` shows the site's Make page itself: `reels/make-page.js` opens it with a clock, a chance and an AudioContext that the reel holds, and the presses are real clicks. It needs no beat; its one stem is what the page's own player wrote.

```sh
node promo/reels/rec.cjs how-make sound                        # again after every change to the presses
promo/reels/make.sh how-make
node promo/reels/rec.cjs how-make cover 30
```

## The puppet

`strings/` makes reels about one wooden puppet in the dark: every string is an instrument, its notes run down the string and the limb moves on the hit. A reel is a script in `strings/reels.ts`: the pattern in the format of the beat library, the strings, and scenes that say what plays, what is cut, what is written and where the camera stands. `strings/score.ts` turns it into one timeline, and both the picture and the sound read it, so the two cannot drift apart. The fifty ideas are in `strings/ideas.md`.

```sh
export NODE_PATH=$(npm root -g)                                # playwright is installed globally
node promo/strings/make.mjs played --still 0,300,600           # look at single frames first
node promo/strings/make.mjs played --samples 6                 # sound, frames, video: about half an hour without a GPU
```

To watch a reel live, with the dev server from above running: `/promo/strings/page.html?id=played`, one click starts the sound.
