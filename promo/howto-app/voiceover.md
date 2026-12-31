# A beat from zero: voice-over

Six reels, `promo/out/reels/howto-1.mp4` … `howto-6.mp4`. The time is where a line starts. `—` means: say nothing, let the beat play. The first 4 seconds of every reel are its hook.

## 1/6 · Kick & clap (0:49)

| Time | Say |
|---|---|
| 0:00 | This house beat? We're building it from nothing, in your browser. |
| 0:04 | Empty project. No samples, no plugins. |
| 0:07 | Tempo first: one twenty-four. |
| 0:12 | Tap the empty drum clip. Rows are drums, columns are time. |
| 0:15 | Kick on one. Press play. Then two, three, four. |
| 0:21 | — |
| 0:23 | Four on the floor. That's your house foundation. |
| 0:28 | Now clap on two and four. |
| 0:33 | — |
| 0:39 | Already nodding? |
| 0:44 | Part two: hats and swing. Follow so you don't miss it. |

## 2/6 · Hats & swing (0:57)

| Time | Say |
|---|---|
| 0:00 | Stiff drums? Hats fix that. |
| 0:04 | Back into our drum clip. |
| 0:09 | Open hat right between the kicks. That's the house "tss". |
| 0:15 | — |
| 0:18 | Now closed hats on the last sixteenth of every beat. |
| 0:26 | Too busy? Hold a hit and pull the volume down. |
| 0:32 | Do it on every other one, and the hats start to breathe. |
| 0:39 | Then swing. Tempo button, drag to about twenty-three percent. |
| 0:44 | — |
| 0:48 | Hear it roll? |
| 0:53 | Next: the bassline. |

## 3/6 · The bassline (0:42)

| Time | Say |
|---|---|
| 0:00 | A bass that dances around the kick. |
| 0:04 | First, set the key: C minor. Now wrong notes are simply gone. |
| 0:08 | Open the bass clip. |
| 0:10 | Put C between the kicks, not on them. Drag to make it longer. |
| 0:16 | Then walk up: E flat, F, and back down. |
| 0:21 | — |
| 0:30 | Want to hear it alone? Mix, then solo. |
| 0:34 | — |
| 0:40 | Next: chords. |

## 4/6 · The chords (0:46)

| Time | Say |
|---|---|
| 0:00 | Three chords. That's all the harmony you need. |
| 0:04 | Open the chord clip. |
| 0:06 | C, E flat, G, stacked on one step. That's C minor. |
| 0:11 | — |
| 0:15 | Second one: same shape, move the top note up to A flat. |
| 0:19 | — |
| 0:28 | One more stab in between: D, F, B flat. |
| 0:33 | — |
| 0:38 | Short, off the beat: very house. |
| 0:43 | Next: the melody. |

## 5/6 · Melody & sound (0:54)

| Time | Say |
|---|---|
| 0:00 | Now the part people will hum. |
| 0:04 | Lead clip. |
| 0:06 | Six notes, with space between them. Don't fill everything. |
| 0:15 | — |
| 0:21 | Same notes, better sound: open Sound and pick Pluck. |
| 0:27 | Knobs. A bit of delay, a bit of reverb. |
| 0:33 | — |
| 0:37 | Brightness down… |
| 0:40 | …and open it back up. Hear that? |
| 0:44 | — |
| 0:51 | Last part: mix and song. |

## 6/6 · Mix & song (0:51)

| Time | Say |
|---|---|
| 0:00 | A loop is not a track yet. Let's finish it. |
| 0:04 | In Mix, drag the bass and the chords up. |
| 0:13 | Sidechain on the chords: now they duck under every kick. |
| 0:20 | Song: make it from your clips, then add two more parts. |
| 0:29 | Intro: drums only. |
| 0:31 | Break: no drums, no bass. |
| 0:34 | — |
| 0:43 | Built from zero. It's free in your browser: groovebox dot online. |

## Post captions

1. Building a house beat from zero, part 1: kick and clap. #beatmaking #housemusic #musicproduction
2. Part 2: hats and swing, the difference between stiff and groovy. #drumprogramming #housemusic
3. Part 3: a bassline that leaves room for the kick. #bassline #beatmaking
4. Part 4: three chords, off the beat. #chords #housemusic
5. Part 5: a six-note melody and a better sound for it. #sounddesign #melody
6. Part 6: mix, sidechain and arrange. The whole track was made in a browser tab, link in bio. #musicproducer #beatmaking

## Recording them again

```sh
node node_modules/.bin/vite --config promo/vite.config.mjs   # keep it running, port 5199
node promo/howto-app/record.cjs 1 2 3 4 5 6 1                # 1 once more: its hook is the finished track
```

The lessons (what is tapped, and how fast) are in `parts.cjs`. The recording is in real time, so the line times may move by a fraction of a second; the new ones are printed and kept in `promo/out/howto/marks-N.txt`.
