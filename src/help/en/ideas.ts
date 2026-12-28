import { fix, h, list, p, set, steps, table, tip } from '../types';

export const ideas = {
  ideas: {
    title: 'Ideas: catch it before it is gone',
    summary: 'Record a phrase, spark a random line or keep the loop that is playing. Sort it out later.',
    keywords: 'sketchbook notebook voice memo record spark random inspiration favourite',
    blocks: [
      p('The Ideas page is a notebook, not a project. Nothing there changes the track you are working on until you ask it to. Every idea keeps its own audio, so it sounds the same a month later even if the project has changed.'),
      h('One word, a whole track'),
      p('The big button at the top. You say a word, and a loop made of it plays at once, in a new project. It stays your voice: you can still hear what was said.'),
      steps(
        '**Say it.** Tap, say “groove”, tap again. A clap or a door will do too.',
        '**Pick the parts.** Tap one to bring it in or take it out. The dice on it makes another take while the music goes on; [[Everything new]] rolls them all.',
        '**Pick what plays under it.** Drums, bass and chords in a style, or [[Only the word]].',
        '**Finish it.** [[Make it a whole song]] lays out what is switched on, from the intro to the end.',
      ),
      table(
        ['Part', 'What it is'],
        ['[[The word]]', 'The word said in time, with its first syllable running up to it.'],
        ['[[Cut-up]]', 'Its syllables as a rhythm, tuned to the key.'],
        ['[[Vocal line]]', 'The word sings a melody over the chords.'],
        ['[[Beatbox]]', 'Kick, snare and hat made of it. Try it with the drums off.'],
        ['[[Percussion]]', 'Ticks and small hits between the beats.'],
        ['[[Choir]]', 'Its vowel held as chords.'],
      ),
      tip('If a part starts late or has a breath in it, drag the white lines on the waveform to the edges of the word: every part is made again.'),
      h('Chopper: many small sounds out of one'),
      p('Open it with [[Chop up some percussion]] on the track, or with [[Chop it up]] on any idea in the list: then the chops go into the project that is open.'),
      list(
        'Four rows of pads: ticks, hits, textures and long ones. Tap a pad to hear it.',
        'Press + and the sound gets a rhythm on the steps the other chops left free. The dice gives it another rhythm, the cross takes it out.',
        'Drag the light part of the waveform to crop another place, or its edges to make it longer or shorter. Below it are ten treatments and the pitch.',
        '[[Add three at once]] picks three pads from different rows.',
        '[[16 new sounds]] rolls every pad that is not in the beat.',
      ),
      p('All sixteen are one sampler track with a slice for every pad, so you can move the hits by hand like any others.'),
      h('Three ways to catch one'),
      table(
        ['[[Record]]', 'One tap starts the microphone, one tap stops it. A melody, a rhythm on the table, a sound from the street. Up to 2 minutes.'],
        ['[[Spark]]', 'A random line with a random sound, in the key and tempo of the open project. Choose what to spark in the row below: a melody, a bass, a beat, or [[Anything]].'],
        ['[[Keep this loop]]', 'Saves the sound of the scene you are in, together with a copy of the whole project. Press it before a risky change.'],
      ),
      h('Working with a spark'),
      list(
        '[[Another]] rolls new notes and a new sound.',
        '[[Same notes, new sound]] keeps the line and changes the instrument.',
        '[[Keep it]] puts it in the list. Until then it is not saved.',
      ),
      h('From an idea to a track'),
      table(
        ['[[Into this project]]', 'For sparks: notes and sound go to a matching track, in the first scene where the slot is free. A missing track is added.'],
        ['[[Make a track of it]]', 'For recordings: a loop is made of it at once, see above.'],
        ['[[Into the sampler]]', 'For recordings and loops: the audio lands on a sampler track, ready to be sliced. See [Sampler](sampler).'],
        ['[[Start a project]]', 'A new project that begins with this idea, at the tempo it was caught at.'],
        ['WAV', 'Saves the audio as a file.'],
      ),
      tip('Tap the name to rename an idea and add a note with what you heard in your head: “chorus, half as fast, strings”. In a week you will not remember.'),
      fix(
        ['The microphone does not start', 'If the browser asks, choose “Allow”. If it does not ask, the microphone is blocked for this site: open the site settings with the icon beside the address, allow it and try again.'],
        ['My ideas are not on my other device', 'They are stored in this browser only. Save the good ones as WAV, or start a project from them and export its file.'],
      ),
    ],
  },

  classics: {
    title: 'El Clásico: Bach and Beethoven in a beat',
    summary: 'Motifs from classical music with their notes: listen, take one into a clip, make it your own.',
    keywords: 'classical bach beethoven mozart vivaldi score sheet music notes motif melody riff public domain film movie cinema soundtrack spy western horror',
    blocks: [
      p('Every card is a short motif of one to four bars, written out as a score. Play it and the note that sounds lights up.'),
      steps(
        'Choose a composer and press Play. The motif sounds with the instruments of your project and at its tempo.',
        'Try another part under [[Play it with]]: a cello line as a bell, an organ theme as a bass.',
        'Press [[Into a new clip]]. The notes go to the matching track, in the first scene where its slot is free.',
      ),
      h('The switches'),
      table(
        ['[[In the key of the project]]', 'The motif is moved to the key of your track, and the score with it. Switched off, it is as the composer wrote it. Major stays major and minor stays minor.'],
        ['[[Over your drums]]', 'You hear the motif over the drums of the open scene. Switched off, it plays alone.'],
      ),
      h('Cinema: in the manner of a film'),
      p('Film themes are under copyright, so [[Cinema]] quotes none of them. It takes what a whole genre has in common, the semitones of a spy film or the open fifths of a western, and writes a phrase of its own. [[Another variation]] writes the next one, [[The one before]] goes back.'),
      p('[[With film sounds]] plays each mood with an instrument of its own: a trembling guitar for the spy, a theremin for the ghost. Into a clip it goes on a track that is still empty, or on a new one, so the sounds you have chosen stay as they are. Switch it off to hear the phrase with your own sounds. [[Grow it in Muse]] always plays the tracks of the project.'),
      h('Make it yours'),
      list(
        '[[Grow it in Muse]] opens the motif as the first phrase: nearby, turned around or far out variations grow from it.',
        'Remove every second note in the [piano roll](piano-roll), or let it loop on 3, 5 or 7 steps: see [Polymeter](polymeter).',
        'Keep the rhythm and change the notes, or the other way round.',
      ),
      tip('The music itself is in the public domain, so you may use these notes in your own releases. A recording of an orchestra is another matter: that belongs to whoever made it.'),
      fix(
        ['It does not sound quite like the original', 'The grid is sixteenths in 4/4. Waltzes, triplets and free tempo were fitted to it, and the card says how.'],
        ['It clashes with my chords', 'The motif brings its own harmony. Mute the chords or write new ones under it.'],
      ),
    ],
  },

  voice: {
    title: 'Beatbox and hum',
    summary: 'Your voice becomes drum steps or notes in the key of the project.',
    keywords: 'beatbox hum sing voice to midi microphone pitch detection melody from voice',
    blocks: [
      p('This does not put a recording of your voice into the track. Groove listens to the take and writes **notes**, which the track then plays with its own sound. If you want the voice itself, go to [Vocal FX](vocal-fx) or the [sampler](sampler).'),
      h('Three modes'),
      table(
        ['[[Beatbox]]', '“Boom” is a kick, “pff” a snare, “tss” a hat. Sounds are sorted from dark to bright, so what matters is that the three differ.'],
        ['[[Hum]]', 'A melody for the selected track. One note at a time, on “da” or “na”: a clear start makes a clear note.'],
        ['[[Hum → drums]]', 'The rhythm of a tune becomes a beat: low notes kick, middle ones snare, high ones hat.'],
      ),
      h('How to record'),
      steps(
        'Put on headphones. Otherwise the click gets into the microphone and turns into extra hits.',
        'For [[Hum]] select the melodic track first: the notes are folded into its range.',
        'Stop playback, choose the mode and 1, 2 or 4 bars, and press [[Record]].',
        'One bar is counted in. Then perform to the click.',
        'Look at the steps that were found. [[Put in scene]] writes them, [[Discard]] throws them away.',
      ),
      p('The delay of your microphone is estimated and taken out: the line “Shifted … ms” tells you by how much.'),
      tip('Do not aim for a perfect take. Get the rhythm right, then fix two wrong notes in the [piano roll](piano-roll). It is faster than a tenth attempt.'),
      fix(
        ['It replaced my drums', 'The take replaces what these tracks hold in the current scene. Undo brings it back. Next time go to an empty scene first.'],
        ['Kick and snare are mixed up', 'Make them more different: a deep, short “boom” and a sharp “ka”. A whispered beatbox has little bass to go by.'],
        ['The notes are in the wrong key', 'They are snapped to the project key. Set [[Key]] to the one you sing in before recording.'],
        ['Chords come out as nonsense', 'Only one note at a time is recognised. Hum the top line and generate chords under it.'],
      ),
    ],
  },

  speech: {
    title: 'Text to speech: type it, and it is said',
    summary: 'Type a phrase, pick a robot, a woman or a man, bend the voice and drop it into the beat, a word on every step.',
    keywords: 'text2speech tts sam robot voice talk say speak vocal synth phrase words computer',
    blocks: [
      p('The voice is computed in your browser: no recording, no account, no internet. It reads English, Ukrainian and Russian, also mixed in one phrase.'),
      steps(
        'Type up to 160 characters. The wave above the text changes as you type.',
        'Choose [[Female]], [[Male]] or [[Robot]], and go through the voices with the arrows.',
        'Press Play and turn the knobs: the phrase goes on and changes under your hand. Tap a word on the wave to hear it from there.',
        'Press [[Put in the beat]]. The phrase gets a sampler track of its own in the open scene, cut into words, with every word on the step nearest to where it was said.',
      ),
      h('The knobs'),
      table(
        ['[[Speed]]', 'How fast it talks. Vowels stretch, consonants stay sharp.'],
        ['[[Pitch]]', 'The note of the voice, in semitones. The note itself is shown beside them.'],
        ['[[Melody]]', 'How much the voice rises and falls. At 0% every word is on one note, so the voice can be tuned to the track.'],
        ['[[Throat]]', 'Size of the throat: to the left a giant, to the right a cartoon.'],
        ['[[Mouth]]', 'How wide the mouth opens.'],
        ['[[Grit]]', 'Overload and the low resolution of an old computer.'],
      ),
      h('More to do with a phrase'),
      list(
        '[[Backwards]] turns the whole phrase around.',
        'The dice picks another voice with other knobs. The round arrow puts the knobs back.',
        'Change the voice after the phrase is in the beat and press [[Update in the beat]]: the sound changes, the steps you moved stay.',
        '[[Make a track of it]] on the Ideas page builds a whole loop out of the phrase, as it does with a recorded word.',
        '[[Save WAV]] saves the phrase as a file.',
      ),
      tip('Set [[Melody]] to 0% and [[Pitch]] to the root of your key, then move single words by hand in the [steps](steps): that is the classic robot hook.'),
      fix(
        ['The stress is on the wrong syllable', 'In Ukrainian and Russian write the stressed vowel as a capital: “замОк”.'],
        ['A word is read wrong', 'Write it the way it sounds: “groov” or “bayss”.'],
        ['The end of the phrase is missing in the beat', 'The clip is shorter than the phrase. Make the clip longer or turn [[Speed]] up, and put it in again.'],
      ),
    ],
  },

  'vocal-fx': {
    title: 'Vocal FX: vocoder, robot, radio',
    summary: 'Record your voice, run it through eight effects and put the result in the sampler.',
    keywords: 'vocoder autotune robot voice pitch chipmunk radio telephone vocal effects reverb echo',
    blocks: [
      steps(
        'Press [[Record]] and say or sing something, or [[Load]] a file. Up to 30 seconds.',
        'Pick a ready-made look under [[Look]]. That is a whole chain of effects at once.',
        'Compare [[Original]] and [[With effects]].',
        'Switch single effects on and off and turn their knobs.',
        'Press [[Put in sampler]]. The voice is now a sample: slice it and place it on steps.',
      ),
      h('What each effect does'),
      p('They always run in this order, top to bottom.'),
      set('vocal', {
        pitch: 'A few semitones down give weight, an octave up gives a cartoon.',
        vocoder: 'Set the note to the root of your key. More bands make the words clearer, more sibilance brings back “s” and “t”.',
        robot: 'Below 100 Hz it growls, higher up it rings like metal.',
        drive: 'A little makes a voice sit in front of a dense beat.',
        filter: 'A band-pass around 1.8 kHz is a telephone. Wobble moves the cutoff by itself.',
        chorus: 'Doubles a thin voice.',
        delay: 'The time is in milliseconds. At 120 BPM an eighth note is 250 ms.',
        reverb: 'Keep the mix under 30% if the words must be understood.',
      }),
      tip('One word is enough. Chop it into 8 slices and play them as a rhythm: that is how most vocal hooks in club music are made.'),
      fix(
        ['The result went to a new track', 'If the project has no sampler track, one is added. Look for it at the end of the track list.'],
        ['The voice is drowned in noise', 'Move closer to the microphone and record without the beat in the speakers.'],
      ),
    ],
  },
};
