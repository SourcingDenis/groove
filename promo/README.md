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

`tour` and `jump` are filmed in the real app. `film/film.js` runs it on a clock and an audio context that the camera holds, so every frame, playhead and meter belongs to the sound under it, and the sound is the app's own. `film/takes.cjs` says what the hands do; `film/cam.cjs` clicks, drags and flips one running session between a computer and a phone.

```sh
node promo/beats/render.cjs                                    # Paper Moon and First Light
node promo/film/takes.cjs jump dry                             # pictures only, to check the hands
for t in tour-phone tour-desk jump; do node promo/film/takes.cjs $t; done    # frames in promo/out/film, sound in promo/out/stems
promo/reels/make.sh tour && promo/reels/make.sh jump
node promo/reels/rec.cjs tour cover 106 && node promo/reels/rec.cjs jump cover 99
```
