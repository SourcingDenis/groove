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

## Looks

`looks/` holds one house beat drawn six ways. `crown` is the one chosen for the pattern reels; the rest are trials. `score.ts` turns a pattern and its scenes into one timeline, and both the picture and the sound (`sound.ts`, the app's own drums) read it, so the two cannot drift apart. `beat.ts` is the beat and the order of the scenes.

- `crown`: a bar is a circle, every drum is a ball that runs round it. The longer it waits, the higher it jumps; the wire behind it is the shape of the groove. A drum has a ball and a colour of its own (`HUE`, `SIZE`), and its numbers and its name in the text take that colour.
- `sand`: every drum throws its own share of the sand to its own line.
- `word`: HOUSE, every letter is a drum.
- `chase`: a glass ball runs through a machine and every drum misses it by 19 ms. Then one kick comes 20 ms early.
- `angle`: 28 splinters hang in the dark, one for each hit of the bar. From one point they are the word.
- `train`: pylons, signals, fence posts, houses and hills go by a window, each on its own drum. Then the eye leaves the carriage, and the land is a record.

`ideas.ts` holds fifty reels for the crown: a style, a beat of its own, the words, and one thought that shows in the shape the beat makes. `make.mjs` takes the id of an idea as it takes the id of a look and writes `crown-<id>.mp4`. Whatever the words say of a beat (equal gaps, two drums that never meet, a bar that reads the same backwards) is checked in `tests/reel-ideas.test.ts`, so change a pattern and its words together. A beat may have a `guitar` in chords (`4:C4+E4+A4*1`), a second bar in its bass and guitar, swung eighths (`eighths`), two bars that go round together (`round: 32`, as in drill) and a mix of its own (`level`, dB); reggae shows most of them. `list.mjs` writes all fifty to `ideas.md` to read, and to `promo/out/ideas.json` with a caption for each.

A pattern reel ends with a card: a last scene with `card: true`, two bars long, where the steps of every drum fill the screen for people to save. `recipe()` in `type.ts` draws it from the pattern itself, and `card()` sizes the numbers so that they stay clear of the buttons and the caption Instagram lays over a reel.

```sh
export NODE_PATH=$(npm root -g)                                # playwright is installed globally
node promo/looks/make.mjs crown --still 0,150,440              # look at single frames first
node promo/looks/make.mjs crown --samples 12                   # sound, frames, video
node promo/looks/make.mjs salsa --still whole,card             # an idea: the whole shape, and the card
node promo/looks/make.mjs salsa --samples 10                   # the reel, about four minutes
node promo/looks/list.mjs                                      # ideas.md, after a change to ideas.ts
node promo/looks/make.mjs train --px 0.67                      # a trial: fewer pixels drawn, twice as fast
```

Several looks go in one command (`make.mjs chase angle train`). Two commands started at the same moment share Vite's cache, and one of them can fail on a page that does not load: start it again.

To watch one live, with the dev server from above running: `/promo/looks/page.html?id=word`, one click starts the sound.
