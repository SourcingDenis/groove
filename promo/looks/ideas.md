# 50 идей для короны

Собрано из `ideas.ts` командой `node promo/looks/list.mjs`, руками не править. Собрать рилс: `node promo/looks/make.mjs salsa --samples 10`.

Мысль рилса всегда видна по форме: чем дольше инструмент молчит, тем выше прыгает его шар. Всё, что тексты говорят о паттерне, проверяет `tests/reel-ideas.test.ts`.

## Форма кика

### 1. House

`house`, 124 BPM, swing 57%, 17.4 с

**Мысль.** Закон всей серии: чем дольше тишина, тем выше прыжок.

**На экране.** The longer the silence, the higher the jump. / Kick. Every beat. / Clap. Every other beat, so it flies higher. / Hats. No time to jump. / Open hat. Always between the kicks. / Bass. Never the same jump twice in a row. / This is one bar of house.

```
Kick: 1 5 9 13
Clap: 5 13
Hat: 1 (2) 4 5 (6) 8 9 (10) 12 13 (14) 16
Open hat: 3 7 11 15
Bass: 3 A1, 4 A1, 7 C2, 11 G1, 12 A1, 15 E1
```

### 2. 2-step garage

`two-step`, 132 BPM, swing 62%, 14.5 с

**Мысль.** Кика вдвое меньше, чем в хаусе: две дуги вместо четырёх, и ноги сами заполняют пустоту.

**На экране.** Half the kicks of house. / Kick. Not four. Only 1 and 11. / Snare. Stays where the clap was. / Hat. Skips a step on every beat. / Bass. Bounces off the beat. / Two kicks missing. You fill them in.

```
Kick: 1 11
Snare: 5 13
Hat: 1 3 4 5 7 8 9 11 12 13 15 16
Bass: 1 G1, 4 G1, 7 Bb1, 14 F1
```

### 3. Drum & bass

`dnb`, 174 BPM, straight, 20.7 с

**Мысль.** Скорость живёт в хэтах, а кик почти стоит: два коротких прыжка и один длинный.

**На экране.** 174 BPM, only three kicks. / Kick. Two early, one late. / Snare. 5 and 13. It never moves. / Hat. This is the fast part. / Bass. Half as many notes as the hat. / Fast hats, slow legs. Drum and bass.

```
Kick: 1 3 11
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 1 A1, 7 C2, 11 G1, 15 E1
```

### 4. Jersey club

`jersey`, 138 BPM, straight, 13.9 с

**Мысль.** Прыжки кика тают на глазах: 4, 4, 3, 3, 2, поэтому такт разгоняется без смены темпа.

**На экране.** 4, 4, 3, 3, 2. The jumps shrink. / Kick. Five hits, closer and closer. / Clap. Hasn’t noticed. / Hat. Even, so you can hear the rush. / Bass. Speeds up with the kick. / Five kicks. That’s Jersey club.

```
Kick: 1 5 9 12 15
Clap: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 1 G1, 5 G1, 9 Bb1, 12 G1, 15 F1
```

### 5. Footwork

`footwork`, 160 BPM, straight, 22.5 с

**Мысль.** Кик каждые 3 шага, но 16 на 3 не делится: последний прыжок обрезан и бросает тебя вперёд.

**На экране.** A kick every 3 steps. 16 won’t divide. / Kick. 3, 3, 3, 3, 3. Then only 1. / Clap. Once a bar, on beat four. / Hat. Keeps counting in fours. / Bass. Every second kick. / The short jump throws you forward.

```
Kick: 1 4 7 10 13 16
Clap: 13
Hat: 3 7 11 15
Bass: 1 F1, 7 F1, 13 Ab1
```

### 6. Gqom

`gqom`, 126 BPM, straight, 15.2 с

**Мысль.** Четыре длинных прыжка и два коротких: кик почти не попадает в доли и ускоряется к единице.

**На экране.** Four long jumps, two short ones. / Kick. 3, 3, 3, 3, then 2 and 2. / Clap. Barely hangs on. / Tom. Knocks where the kick is not. / Bass. One note, glued to the kick. / It hurries back to the 1. Gqom.

```
Kick: 1 4 7 10 13 15
Clap: 5 13
Tom: 6 12 16
Bass: 1 F1, 4 F1, 7 F1, 10 F1, 13 F1, 15 F1
```

### 7. Boom bap

`boom-bap`, 90 BPM, swing 62%, 21.3 с

**Мысль.** Кик перепрыгивает третью долю: ударяет до неё и после, а голова кивает в пустоту.

**На экране.** The kick skips beat three. / Kick. 8 and 11. Never 9. / Snare. Beats two and four. / Hat. Marks the empty 9. / Bass. Goes where the kick goes. / Your head fills the gap. Boom bap.

```
Kick: 1 8 11
Snare (9 ms late): 5 13
Hat: 1 3 5 7 9 11 13 15 16
Bass: 1 A1, 8 A1, 11 C2
```

### 8. Breakbeat

`breakbeat`, 128 BPM, straight, 15 с

**Мысль.** Корона кривая: один кик в первой половине круга, три во второй. Вес на одной стороне.

**На экране.** One kick in half one. Three in half two. / Kick. 1. Then 11, 12, 15. / Snare. Cuts the bar into equal halves. / Hat. Eight even steps. / Bass. Follows the kick home. / All the weight on one side.

```
Kick: 1 11 12 15
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 1 A1, 4 A1, 11 C2, 12 C2, 15 G1
```

### 9. Trip-hop

`trip-hop`, 82 BPM, swing 56%, 23.4 с

**Мысль.** Четыре кика и четыре разных прыжка: 2, 5, 3, 6. Хромает, но не падает, потому что снейр ровный.

**На экране.** Four kicks. Four different jumps. / Kick. 2, 5, 3, 6. Never the same. / Snare. 8 and 8. Always the same. / Hat. Slow and dry. / Bass. Long notes under the stumble. / It limps and never falls.

```
Kick: 1 3 8 11
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 1 E1, 8 G1, 11 E1
```

### 10. Tech house

`tech-house`, 126 BPM, swing 54%, 17.1 с

**Мысль.** Один лишний кик за шаг до единицы: крошечный прыжок, который запускает такт заново.

**На экране.** One extra kick, one step early. / Kick. 1, 5, 9, 13 and a quick 16. / Clap. Stays on 5 and 13. / Open hat. Between the four main kicks. / Rim. Four hits, none on a beat. / Bass. Stays away from the kicks. / That tiny hop starts the bar again.

```
Kick: 1 5 9 13 16
Clap: 5 13
Open hat: 3 7 11 15
Rim: 4 7 10 15
Bass: 3 F1, 7 F1, 8 Ab1, 12 F1, 15 Eb1
```

## Один прыжок

### 11. Dubstep

`dubstep`, 140 BPM, straight, 13.7 с

**Мысль.** Один снейр на такт: он летит все 16 шагов, выше всех. Отсюда тяжесть half-time.

**На экране.** One snare. It flies the whole bar. / Kick. Two hits, then a long wait. / Snare. Only on 9. 16 steps in the air. / Hat. 3, 3, 2. Twice. / Bass. Long notes, low and slow. / 140 BPM that feels like 70.

```
Kick: 1 7
Snare: 9
Hat: 1 4 7 9 12 15
Bass: 1 F1, 7 F1, 11 Ab1, 14 F1
```

### 12. Reggae

`reggae`, 148 BPM, swing 62% on eighths, 25.9 с

**Мысль.** На единице кик в самой верхней точке: все молчат, он висит, а на третьей доле падает.

**На экране.** On the 1, the kick is up in the air. / Kick. Falls once a bar, on beat three. / Rim. Falls with it. Same jump. / Hat. Every eighth except the first. / Guitar. Chops on beats two and four. / Bass. Comes in with the guitar. / Nobody plays the 1. That’s one drop.

```
Kick: 9
Rim: 9
Hat: 3 5 7 9 11 13 15
Guitar: 5 Am/G, 13 Am/G
Bass: 5 A1/G1, 7 C2/B1, 9 E2/D2, 15 D2/E2
```

### 13. Minimal

`minimal`, 127 BPM, straight, 15.1 с

**Мысль.** Один щелчок на такт держит внимание: ты ждёшь его весь круг.

**На экране.** One click a bar. You wait for it. / Kick. Keeps the time. / Hat. Small and even. / Bass. Two notes. The same note. / Rim. One hit. The longest jump. / Take the click out: it’s a metronome.

```
Kick: 1 5 9 13
Hat: 3 7 11 15
Bass: 7 D2, 15 D2
Rim: 12
```

### 14. Ballroom

`ballroom`, 128 BPM, straight, 16.9 с

**Мысль.** Весь такт готовит один удар на четвёртой доле, под него и падают в дип.

**На экране.** One crash a bar. Everyone drops on it. / Kick. Four beats to get ready. / Rim. Quick steps: 3, 3, 4, 3, 3. / Hat. Up between the kicks. / Bass. Moves with the rim. / Open hat. Beat four. The longest jump. / Wait for 13. Then drop.

```
Kick: 1 5 9 13
Rim: 1 4 7 11 14
Hat: 3 7 11 15
Bass: 1 F1, 4 F1, 7 Ab1, 14 F1
Open hat: 13
```

### 15. Snap

`snap`, 78 BPM, straight, 24.6 с

**Мысль.** Десять шагов из шестнадцати пустые: бит делает тишина, а не звук.

**На экране.** 10 of 16 steps are empty. / Kick. Three hits. That’s a lot here. / Bass. Hides under the kick. / Rim. The snap. 5 and 13. / Open hat. One breath before the 1. / The silence does the work.

```
Kick: 1 4 11
Bass: 1 G1, 4 G1, 11 Bb1
Rim: 5 13
Open hat: 15
```

### 16. 80s pop

`pop-80s`, 112 BPM, straight, 19.3 с

**Мысль.** Три подскока и один огромный прыжок: так сбивка забрасывает тебя в следующий такт.

**На экране.** Three small hops, then one huge jump. / Kick. 1, 9, 11. Nothing fancy. / Snare. Big and square. / Hat. Eight steps, like a machine. / Bass. Eight notes, all the same. / Tom. 13, 14, 15, 16. Here it comes. / The fill throws you into the next bar.

```
Kick: 1 9 11
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 1 C2, 3 C2, 5 C2, 7 C2, 9 C2, 11 C2, 13 C2, 15 C2
Tom: 13 14 15 16
```

### 17. Dub

`dub`, 138 BPM, straight, 15.7 с

**Мысль.** Один удар и три его эха: одинаковые прыжки, каждый тише, потом длинная тишина.

**На экране.** One hit. Three echoes. / Kick. Steps on every beat. / Rim. The same hit, quieter each time. / Hat. Off the beat, as always. / Guitar. Two chops, short and dry. / Bass. Slow and very low. / An echo every 3 steps. That’s dub.

```
Kick: 1 5 9 13
Rim: 1 4 7 (10)
Hat: 3 7 11 15
Guitar: 5 Em, 13 Em
Bass: 1 E1, 7 G1, 9 E1, 15 D2
```

## Кто с кем встречается

### 18. Trance

`trance`, 138 BPM, straight, 13.9 с

**Мысль.** Бас сдвинут ровно на полпрыжка: когда кик на земле, бас в верхней точке, и наоборот.

**На экране.** One lands, the other is on top. / Kick. Lands on every beat. / Bass. Lands exactly halfway between. / Clap. With every second kick. / Hat. Loud only with the bass. / They never meet. That’s trance.

```
Kick: 1 5 9 13
Bass: 3 A1, 7 A1, 11 F1, 15 G1
Clap: 5 13
Hat: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
```

### 19. Psytrance

`psytrance`, 145 BPM, straight, 13.2 с

**Мысль.** 12 нот баса, и ни одна не попадает на кик: они делят такт без остатка.

**На экране.** 12 bass notes. None on a kick. / Kick. One step, then it’s gone. / Bass. The other three steps. Every time. / Open hat. In the middle of the three. / Clap. On 5 and 13, with the kick. / They share the bar and never touch.

```
Kick: 1 5 9 13
Bass: 2 E1, 3 E1, 4 E1, 6 E1, 7 E1, 8 E1, 10 E1, 11 E1, 12 E1, 14 E1, 15 E1, 16 E1
Open hat: 3 7 11 15
Clap: 5 13
```

### 20. Latin house

`latin-house`, 124 BPM, straight, 17.4 с

**Мысль.** Ровный кик и клаве живут в одном такте и встречаются ровно дважды.

**На экране.** Two rhythms. They meet twice. / Kick. Four steps at a time. / Cowbell. 3, 3, 4, 2 and 4. / Clap. Takes the kick’s side. / Shaker. Every step, so nobody gets lost. / Bass. Three hits with the cowbell, then alone. / They meet on 1 and 13. Latin house.

```
Kick: 1 5 9 13
Cowbell: 1 4 7 11 13
Clap: 5 13
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 C2, 4 C2, 7 Eb2, 12 G1, 15 Bb1
```

### 21. Afro house

`afro-house`, 121 BPM, swing 54%, 15.9 с

**Мысль.** Кик считает по 4, конга по 3: два круга крутятся с разным шагом, и их тянет друг к другу.

**На экране.** The kick counts 4. The conga counts 3. / Kick. 4 steps a jump. / Conga. 3 steps a jump. The last one takes 4. / Shaker. Loud between the kicks. / Bass. Lands only with the conga. / 3 against 4. That’s the pull.

```
Kick: 1 5 9 13
Conga: 1 4 7 10 13
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 F1, 7 F1, 10 Ab1, 13 Eb1
```

### 22. Amapiano

`amapiano`, 112 BPM, swing 54%, 17.1 с

**Мысль.** Главный здесь не кик, а бас: он вступает с опозданием на три шага и ведёт всех.

**На экране.** The bass comes in three steps late. / Kick. Soft. It isn’t the boss. / Shaker. The engine. Every step. / Rim. 4, 7, 11, 14. Never on a beat. / Bass. Starts on 4 and runs the show. / Wait for it. Amapiano.

```
Kick: 1 5 9 13
Shaker: 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16
Rim: 4 7 11 14
Bass: 4 A1, 7 A1, 8 C2, 11 G1, 14 A1, 15 E1
```

### 23. Jungle

`jungle`, 165 BPM, straight, 21.8 с

**Мысль.** Брейк играл один барабанщик: кик и снейр ни разу не падают вместе, они ходят по очереди.

**На экране.** Nine hits. Kick and snare never collide. / Kick. Two at the start, two past the half. / Snare. Five hits in the kick’s gaps. / Hat. Straight on, like nothing happened. / Bass. Two notes. Let the drums run. / One drummer’s hands and feet.

```
Kick: 1 3 11 12
Snare: 5 8 10 13 16
Hat: 1 3 5 7 9 11 13 15
Bass: 1 E1, 11 G1
```

### 24. Baile funk

`baile-funk`, 130 BPM, straight, 14.8 с

**Мысль.** Кик и снейр поделили одну клаве: 1 и 11 одному, 4, 7 и 13 другому.

**На экране.** Two drums share one clave. / Kick. Takes 1 and 11. / Snare. Takes 4, 7 and 13. / Shaker. Stays in the background. / Conga. Adds the heat. / 1, 4, 7, 11, 13. Funk from Rio.

```
Kick: 1 11
Snare: 4 7 13
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Conga: 3 6 9 12 15
```

### 25. Bhangra

`bhangra`, 92 BPM, swing 62%, 20.9 с

**Мысль.** Два барабана делят 16 шагов без остатка: 6 тяжёлых и 10 лёгких, ни одного пустого.

**На экране.** 16 steps. Two drums split them. / Kick. The heavy side: six hits. / Conga. The light side: the other ten. / Clap. The crowd. 5 and 13. / Bass. Leans on the heavy side. / No step is empty. Bhangra.

```
Kick: 1 6 7 9 14 15
Conga: 2 3 4 5 8 10 11 12 13 16
Clap: 5 13
Bass: 1 E1, 6 E1, 7 G1, 9 E1, 14 E1, 15 D2
```

### 26. Samba

`samba`, 98 BPM, swing 54%, 19.6 с

**Мысль.** Два больших барабана: один спрашивает, другой отвечает, и ответ громче.

**На экране.** Two big drums. One asks, one answers. / Kick. The question. 1 and 9. / Tom. The answer. 5 and 13, louder. / Shaker. Sand on every step. / Rim. Chatters over all of it. / The second beat is the heavy one.

```
Kick: 1 9
Tom: 5 13
Shaker: 1 (2) 3 4 5 (6) 7 8 9 (10) 11 12 13 (14) 15 16
Rim: 1 3 5 6 8 10 12 14 15
```

### 27. Afrobeats

`afrobeats`, 104 BPM, swing 56%, 18.5 с

**Мысль.** Кик только на долях, рим только мимо них, бас ходит между ними по очереди.

**На экране.** Kick on every beat. Rim on none. / Kick. 1, 5, 9, 13. Only beats. / Rim. 4, 7, 11, 15. No beats at all. / Shaker. Sews them together. / Bass. Kick, rim, kick, rim. / They split the bar. Afrobeats.

```
Kick: 1 5 9 13
Rim: 4 7 11 15
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 D2, 7 D2, 9 F1, 15 A1
```

### 28. Drill

`drill`, 142 BPM, straight, 2 bars, 23.7 с

**Мысль.** Второй снейр опаздывает на целую долю: прыжок в 20 шагов, потом в 12, и бит всё время спотыкается.

**На экране.** The second snare comes one beat late. / Snare. 9, then 29 instead of 25. / Hat. 3, 3, 2. Twice a bar. / Kick. Never lands with a snare. / Bass. An 808, on every kick. / Long jump, short jump. That’s drill.

```
Snare: 9 29
Hat: 1 4 7 9 12 15 17 20 23 25 28×3 31
Kick: 1 4 12 17 23 31
Bass: 1 F1, 4 F1, 12 Ab1, 17 F1, 23 Eb1, 31 C2
```

### 29. Dancehall

`dancehall`, 100 BPM, straight, 19.2 с

**Мысль.** Снейр договаривает за кик: 3 шага, ещё 3, и только 2 до повтора.

**На экране.** 3 steps. 3 steps. Then only 2. / Kick. Two hits, three steps apart. / Snare. Answers three steps later. / Shaker. Rolls underneath. / Bass. Walks with both of them. / Boom, boom, bap. Dancehall.

```
Kick: 1 4 9 12
Snare: 7 15
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 D2, 4 D2, 7 F2, 9 C2, 12 C2, 15 A1
```

## Счёт и симметрия

### 30. Techno

`techno`, 132 BPM, straight, 16.4 с

**Мысль.** Идеально ровная корона: у каждого инструмента один прыжок, и он не меняется.

**На экране.** Each drum knows one jump. / Kick. Four jumps, all equal. / Open hat. The same, two steps later. / Clap. Two jumps, twice as long. / Hat. Eight jumps, half as long. / Bass. Right before every kick. / No surprises. That’s techno.

```
Kick: 1 5 9 13
Open hat: 3 7 11 15
Clap: 5 13
Hat: 1 3 5 7 9 11 13 15
Bass: 4 A1, 8 A1, 12 A1, 16 A1
```

### 31. Electro

`electro`, 128 BPM, straight, 16.9 с

**Мысль.** Корона зеркальная: сыграй паттерн задом наперёд от единицы, получится то же самое.

**На экране.** Left and right are the same. / Kick. 6, 4, 6. Same backwards. / Snare. One on each side. / Hat. Every other step, all the way round. / Cowbell. Mirrored around the 1. / Bass. Same steps as the kick. / Play it backwards. Still electro.

```
Kick: 1 7 11
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
Cowbell: 1 4 6 12 14
Bass: 1 E1, 7 E1, 11 G1
```

### 32. Phonk

`phonk`, 134 BPM, straight, 14.3 с

**Мысль.** Полтакта, сыгранные дважды: поверни корону на пол-оборота, и ничего не изменится.

**На экране.** Half a bar, played twice. / Kick. 3, 3, 2. 3, 3, 2. / Clap. Once in each half. / Cowbell. Five hits. Then the same five. / Bass. Rides on the kick. / Turn it half way round. Nothing changes.

```
Kick: 1 4 7 9 12 15
Clap: 5 13
Cowbell: 1 3 4 6 7 9 11 12 14 15
Bass: 1 E1, 4 E1, 7 E1, 9 G1, 12 G1, 15 G1
```

### 33. Disco

`disco`, 118 BPM, straight, 16.3 с

**Мысль.** Бас прыгает восемь раз одинаково: вниз, вверх, вниз, вверх. Поэтому не остановиться.

**На экране.** Eight bass notes. Eight equal jumps. / Kick. Four on the floor. / Snare. With every second kick. / Open hat. In the gaps, wide open. / Bass. Low, high, low, high. / It never runs out. That’s disco.

```
Kick: 1 5 9 13
Snare: 5 13
Open hat: 3 7 11 15
Bass: 1 A1, 3 A2, 5 A1, 7 A2, 9 F1, 11 F2, 13 G1, 15 G2
```

### 34. Rock

`rock`, 116 BPM, straight, 14.5 с

**Мысль.** Самый первый бит: 2 + 2 + 8 = 12 ударов, его можно сыграть сегодня.

**На экране.** Twelve hits. That’s a rock beat. / Kick. Two hits. 1 and 9. / Snare. Two more. 5 and 13. / Hat. Eight. Now count. / 2 + 2 + 8. You can play it today.

```
Kick: 1 9
Snare: 5 13
Hat: 1 3 5 7 9 11 13 15
```

### 35. Miami bass

`miami-bass`, 130 BPM, straight, 14.8 с

**Мысль.** Сверху 16 хэтов без единой паузы, снизу два длинных гула: быстро и медленно сразу.

**На экране.** 16 hats. Not one rest. / Kick. 7 and 8, back to back. / Clap. Straight across the disc. / Hat. 16 steps, 16 hits. / Bass. Two long booms. / Fast on top, slow below.

```
Kick: 1 7 8 11
Clap: 5 13
Hat: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 F1, 11 F1
```

### 36. Hardgroove

`hardgroove`, 138 BPM, straight, 13.9 с

**Мысль.** 7 ударов на 16 шагов ровно не разложить: два прыжка длиннее, и на них всё качается.

**На экране.** 7 toms, 16 steps. It can’t be even. / Kick. 16 by 4. Perfectly even. / Tom. 16 by 7. Two jumps are longer. / Open hat. Holds the middle. / Shaker. Every step, quietly. / Even kick, uneven tom. Hardgroove.

```
Kick: 1 5 9 13
Tom: 1 4 6 8 11 13 15
Open hat: 3 7 11 15
Shaker: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
```

### 37. Soul

`soul`, 120 BPM, straight, 16 с

**Мысль.** Снейр занял место кика на всех четырёх долях, а кик ушёл в щели.

**На экране.** The snare took the kick’s place. / Snare. Every beat. All four. / Kick. Only 7 and 15. / Shaker. Between the snares. / Bass. Long, short, long, short. / Four snares a bar. That’s soul.

```
Snare: 1 5 9 13
Kick: 7 15
Shaker: 3 7 11 15
Bass: 1 C2, 4 C2, 5 E2, 8 G1, 9 A1, 12 A1, 13 G1, 16 B1
```

### 38. Metal

`metal`, 112 BPM, straight, 17.1 с

**Мысль.** Самый большой шар делает самые маленькие прыжки: 16 киков на такт, две ноги.

**На экране.** The biggest ball, the smallest jumps. / Kick. 16 hits. Two feet. / Snare. Two hits. It has time to fly. / Ride. Counts the beats. / Bass. Four notes to hold on to. / Fast feet, slow hands. Metal.

```
Kick: 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16
Snare: 5 13
Ride: 1 5 9 13
Bass: 1 E1, 5 E1, 9 G1, 13 F1
```

## Клаве и танцы

### 39. Salsa

`salsa`, 94 BPM, straight, 20.4 с

**Мысль.** Пять ударов клаве держат весь оркестр: остальные ходят вокруг них.

**На экране.** Five hits. Everyone follows them. / Rim. 3, 3, 4, 2, 4. This is the clave. / Conga. Talks around it. / Bass. Never on the 1. / Kick. Only marks the halves. / Lose the clave, lose the dancers.

```
Rim: 1 4 7 11 13
Conga: 3 7 8 11 15 16
Bass: 4 C2, 7 G1, 12 C2, 15 F1
Kick: 1 9
```

### 40. Bossa nova

`bossa-nova`, 72 BPM, straight, 23.3 с

**Мысль.** Та же клаве, но последний удар сдвинут с 13 на 14: один шаг меняет страну.

**На экране.** Salsa lands on 13. Bossa on 14. / Rim. 3, 3, 4, 3, 3. One hit has moved. / Kick. Long, short. Like a heart. / Hat. Whispers every step. / Bass. Walks with the kick. / One step changes the country.

```
Rim: 1 4 7 11 14
Kick: 1 4 5 8 9 12 13 16
Hat: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Bass: 1 D2, 4 A1, 5 A1, 8 D2, 9 D2, 12 A1, 13 A1, 16 D2
```

### 41. Rumba

`rumba`, 96 BPM, straight, 20 с

**Мысль.** Третий удар клаве приходит на шаг позже, на 8 вместо 7, и тело это чувствует.

**На экране.** The third hit comes one step late. / Rim. 1, 4, 8, 11, 13. Feel the 8. / Shaker. Straight, so you can feel it. / Conga. Three hits in each half. / Kick. 1 and 9. The rest is air. / On 7 it’s salsa. On 8 it’s rumba.

```
Rim: 1 4 8 11 13
Shaker: 1 3 5 7 9 11 13 15
Conga: 5 7 8 13 15 16
Kick: 1 9
```

### 42. Reggaeton

`reggaeton`, 95 BPM, straight, 20.2 с

**Мысль.** Под ровным киком снейр хромает: короткий прыжок, длинный прыжок, и так дважды.

**На экране.** Short jump, long jump. / Kick. Straight four, like house. / Snare. 3 steps, then 5. Twice. / Hat. Stays out of the way. / Bass. 3, 3, 2 under both. / 3 and 5. That’s reggaeton.

```
Kick: 1 5 9 13
Snare: 4 7 12 15
Hat: 1 3 5 7 9 11 13 15
Bass: 1 A1, 4 A1, 7 C2, 9 F1, 12 F1, 15 G1
```

### 43. Cumbia

`cumbia`, 92 BPM, swing 54%, 20.9 с

**Мысль.** Гуиро скребёт длинно, коротко, коротко, и этого хватает на целый танец.

**На экране.** Long, short, short. Four times a bar. / Shaker. 2, 1, 1. It never stops. / Kick. Every other beat. / Conga. Off the beat, where you lift. / Bass. Three notes, twice. / One scrape carries the dance.

```
Shaker: 1 3 4 5 7 8 9 11 12 13 15 16
Kick: 1 9
Conga: 3 7 11 15
Bass: 1 A1, 5 E1, 7 A1, 9 D2, 13 A1, 15 E1
```

### 44. Cha-cha

`cha-cha`, 120 BPM, straight, 16 с

**Мысль.** Танец назван по трём ударам: 13, 15 и 1. Три коротких прыжка и один огромный.

**На экране.** Cha, cha, cha: 13, 15 and 1. / Conga. Three hits, then a long wait. / Cowbell. Counts to four. / Kick. Holds the floor. / Bass. Says it too: 13, 15, 1. / Three hits named the dance.

```
Conga: 1 13 15
Cowbell: 1 5 9 13
Kick: 1 9
Bass: 1 C2, 7 G1, 13 C2, 15 E2
```

### 45. Soukous

`soukous`, 124 BPM, straight, 15.5 с

**Мысль.** Три прыжка, подскок и рывок: самый короткий шаг стоит прямо перед самым длинным.

**На экране.** Three jumps, a hop and a leap. / Kick. A plain four underneath. / Snare. 3, 3, 4. Then 1. Then 5. / Hat. Light, off the beat. / Bass. Learns the same steps. / The leap brings you back. Soukous.

```
Kick: 1 5 9 13
Snare: 1 4 7 11 12
Hat: 3 7 11 15
Bass: 1 C2, 4 G1, 7 C2, 11 F1, 12 G1
```

## Время и громкость

### 46. Lo-fi

`lo-fi`, 80 BPM, swing 58%, 24 с

**Мысль.** Опоздание видно: шары падают мимо меток на диске, и только кик приходит вовремя.

**На экране.** Only the kick is on time. / Kick. The only one you can trust. / Rim. 32 milliseconds late. / Hat. 14 late. Just enough. / Bass. 20 late. Nobody minds. / Late on purpose. That’s lo-fi.

```
Kick: 1 7 10
Rim (32 ms late): 5 13
Hat (14 ms late): 1 3 5 7 9 11 13 15 16
Bass (20 ms late): 1 D2, 7 F1, 10 A1
```

### 47. New jack swing

`new-jack-swing`, 106 BPM, swing 66%, 18.1 с

**Мысль.** Свинг можно увидеть: хэты скачут длинно, коротко, длинно, коротко.

**На экране.** Long hop, short hop. That’s swing. / Hat. Every second hop comes late. / Kick. 4 and 8 land on the late ones. / Snare. 5 and 13 stay straight. / Bass. Swings with the kick. / 66% swing. New jack swing.

```
Hat: 1 (2) 3 (4) 5 (6) 7 (8) 9 (10) 11 (12) 13 (14) 15 (16)
Kick: 1 4 8 11
Snare: 5 13
Bass: 1 G1, 4 G1, 8 Bb1, 11 C2
```

### 48. Funk

`funk`, 104 BPM, swing 54%, 18.5 с

**Мысль.** Два громких снейра и четыре призрака между ними: тихие удары и есть фанк.

**На экране.** Two loud snares, four ghosts. / Kick. Hard on the 1. / Snare. 5 and 13 shout. The rest whisper. / Hat. Keeps it tidy. / Bass. Leaves holes on purpose. / Nobody hears them. Everybody feels them.

```
Kick: 1 3 11 14
Snare: (2) 5 (8) (10) 13 (15)
Hat: 1 3 5 7 9 11 13 15
Bass: 1 E1, 3 E1, 7 G1, 8 A1, 11 E1, 14 D2
```

### 49. Trap

`trap`, 140 BPM, straight, 13.7 с

**Мысль.** Ролл видно: на 7 и 15 жёлтый шар рассыпается на мелкую дрожь.

**На экране.** Watch the yellow one on 7 and 15. / Kick. Heavy and uneven. / Clap. Once, on beat three. / Hat. 7 is a roll of 3, 15 a roll of 4. / Bass. An 808. It rings between the kicks. / The roll does the talking.

```
Kick: 1 4 7 11
Clap: 9
Hat: 1 3 5 7×3 9 11 13 15×4
Bass: 1 F1, 4 F1, 7 F1, 11 Ab1
```

### 50. Speed garage

`speed-garage`, 130 BPM, swing 58%, 14.8 с

**Мысль.** Снейр спотыкается между своими местами, два тихих шага, и точно приходит домой на 13.

**На экране.** The snare trips and lands on time. / Kick. Steady. Somebody has to be. / Snare. 5, 8, 10 and home on 13. / Open hat. Lifts between the kicks. / Bass. Lets the kick go first. / Straight kick, crooked snare.

```
Kick: 1 5 9 13
Snare: 5 8 10 13
Open hat: 3 7 11 15
Bass: 3 E1, 4 E1, 7 G1, 11 B1, 15 A1
```
