/** The text of the page about the Max for Live devices (DevicesPage.svelte). Call inside a component so the language switch re-renders it. */
import { tl } from '../../i18n.svelte';

export interface LiveDevice { id: string; name: string; kind: string; title: string; lead: string; points: string[] }

export function liveDevices(): LiveDevice[] {
  return [
    {
      id: 'breakback', name: 'Breakback', kind: tl('Instrument'), title: tl('A break slicer that keeps the groove'),
      lead: tl('Drop a drum loop: it is cut at the hits and plays in the tempo of your set. Under the waveform is a tracker grid with a row for everything a step can do.'),
      points: [
        tl('Slice, level, pitch, pitch drop, roll, reverse and chance on every step'),
        tl('Random makes a new variation: the one stays, a snare is only swapped for a snare'),
        tl('The drummer’s own timing stays on the steps when the slices move'),
        tl('Eight patterns of 8 to 32 steps, slices on the keys, the pattern as a MIDI clip'),
      ],
    },
    {
      id: 'catchback', name: 'Catchback', kind: tl('Audio effect'), title: tl('Samples what you have just heard'),
      lead: tl('It always remembers the last two minutes, from the track or from a web page opened inside the device. Heard something good? Press Capture.'),
      points: [
        tl('Cuts vocals into phrases at the pauses, and music at the hits'),
        tl('Finds the tempo and suggests a loop of whole bars'),
        tl('Sends the piece to an audio clip or to Simpler, sliced'),
      ],
    },
    {
      id: 'gross-warp', name: 'Gross Warp', kind: tl('Audio effect'), title: tl('Time and volume drawn as curves'),
      lead: tl('Draw how time runs inside a bar: half speed, tape stops, stutters, jumps back. A second curve chops the volume, both in the tempo of the set.'),
      points: [
        tl('Eight slots for time and eight for volume, switched by automation'),
        tl('Every curve can be redrawn and is saved with the set'),
        tl('Smooth hides the joins with a crossfade'),
      ],
    },
    {
      id: 'jamback', name: 'Jamback', kind: tl('Audio effect'), title: tl('The jam you forgot to record'),
      lead: tl('Put it on the master or a group and play. It keeps the last five minutes, and Print puts the best bars into a clip while the music goes on.'),
      points: [
        tl('Takes whole bars on the grid of Live, or any stretch you drag over'),
        tl('Clips land on a track of their own'),
        tl('Normalize and an offset for exact cuts'),
      ],
    },
    {
      id: 'noteback', name: 'Noteback', kind: tl('MIDI effect'), title: tl('What your MIDI devices played, as a clip'),
      lead: tl('Arpeggiators and random sequencers never play the same thing twice. Noteback remembers the last sixteen bars of notes and writes the ones you liked into a clip.'),
      points: [
        tl('Prints into the first free slot of the track without stopping'),
        tl('Quantizes note starts, or leaves them as played'),
        tl('One button turns off the devices before it, so the clip does not go through them twice'),
      ],
    },
  ];
}
