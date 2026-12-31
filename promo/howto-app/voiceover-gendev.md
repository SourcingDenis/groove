# Generate & develop: voice-over

Three reels, `promo/out/reels/gendev-1.mp4` … `gendev-3.mp4`. The time is where a line starts. `—` means: say nothing, let the music play. The first 4 seconds of every reel are its hook.

## 1/3 · A loop from empty (0:54)

| Time | Say |
|---|---|
| 0:00 | This whole loop took under a minute. Watch. |
| 0:04 | Empty project. |
| 0:06 | Open the drum clip and press Generate. |
| 0:10 | Those dashed notes are a take. It's already playing. |
| 0:12 | I want four on the floor, two bars. |
| 0:17 | Not feeling it? Another. Good? Use. |
| 0:23 | Next: bass. It's written for these exact drums. |
| 0:28 | — |
| 0:32 | Chords. They follow the bass. |
| 0:39 | Then a melody on top. |
| 0:44 | — |
| 0:49 | Drums, bass, chords, melody. Done. |

## 2/3 · Steer the generator (0:47)

| Time | Say |
|---|---|
| 0:00 | Generate isn't a slot machine. You can steer it. |
| 0:04 | Let's add bells over the loop. |
| 0:09 | Open the settings. |
| 0:10 | Mood: hypnotic. |
| 0:14 | Density: sparse. Leave some air. |
| 0:18 | Roll again… and again. |
| 0:24 | The last one was better? Just go back. |
| 0:28 | Almost right? Similar changes it a little. |
| 0:32 | — |
| 0:33 | Drag the ruler and only that piece gets rewritten. |
| 0:40 | Happy? Use it. |
| 0:44 | Next: develop. |

## 3/3 · Develop (0:51)

| Time | Say |
|---|---|
| 0:00 | One loop. Now let's turn it into a track. |
| 0:04 | Open the melody. |
| 0:07 | The button now says Develop. |
| 0:09 | Octave up… and back. |
| 0:13 | Play it backwards. Nah, undo. |
| 0:18 | Now the magic: four variations. |
| 0:21 | It even tells you what it did to each one. |
| 0:25 | Same for the bass, with Contrast. |
| 0:31 | They're all in the rows below. |
| 0:33 | Make a song from the rows, and keep drums and chords in the first three parts. |
| 0:38 | — |
| 0:47 | Free in your browser: groovebox dot online. |

## Post captions

1. A house loop from an empty project with Generate. #beatmaking #housemusic #musicproduction
2. Mood, density, "similar", or rewrite just one bar: steering the generator. #producertips #melody
3. From one loop to a song: variations and contrast. Made in a browser tab, link in bio. #arrangement #beatmaking

## Recording them again

```sh
node node_modules/.bin/vite --config promo/vite.config.mjs   # keep it running, port 5199
node promo/howto-app/record.cjs gendev 1 2 3
```

The lessons are in `gendev.cjs`. The generator's dice are seeded there, so a new recording gets the same takes.
