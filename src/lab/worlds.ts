import { defaultProject, emptyPattern, type Key, type Project } from '../model';
import { Store } from '../store/store';
import { buildPart, repeatHits, sceneContext, type Role } from './build';
import type { DrumHits, GenHit } from './generate';
import { spreadBeat } from './kit';
import { removeTrack } from '../tracks';
import { keyFor, type MuseKind, type Phrase } from './muse';
import { applyGenre, type Genre } from './starter';

/**
 * A world: the same phrase in other surroundings. A genre gives the sounds, the effects, the tempo and a mood;
 * the beat and the accompaniment are written anew under the phrase, whose notes and key stay as they are.
 */

/** a phrase shorter than this is repeated, so the harmony under it has room to move */
const MIN_BARS = 4;
/** some styles keep the lead far back; here the phrase is what one listens for */
const HEARD_VOL = -12;

/** What plays under a phrase of each kind. */
const UNDER: Record<MuseKind, Role[]> = {
  lead: ['beat', 'chords', 'bass'],
  bell: ['beat', 'chords', 'bass'],
  bass: ['beat', 'chords'],
  chord: ['beat', 'bass'],
};

/** A project of one scene that plays the phrase in the genre's world. The same seed gives the same one. */
export function worldProject(genre: Genre, phrase: Phrase, key: Key, seed: number): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p, i) => (i === 0 ? emptyPattern(p.name, base.tracks.length) : p));
  const store = new Store(base);
  applyGenre(store, genre);
  const own = keyFor(phrase, key);
  store.setKey({ ...own });

  const bars = Math.max(MIN_BARS, phrase.bars);
  const track = base.tracks.findIndex((t) => t.kind === phrase.kind);
  store.setPhrase(0, bars, [{ track, hits: repeatHits(phrase.hits, phrase.bars, bars) }]);
  if (phrase.kind === 'lead' || phrase.kind === 'bell') store.setMix(track, 'vol', Math.max(store.get().tracks[track].vol, HEARD_VOL));

  for (const role of UNDER[phrase.kind]) {
    const p = store.get();
    const to = role === 'beat' ? -1 : p.tracks.findIndex((t) => t.kind === (role === 'chords' ? 'chord' : role));
    const style = genre.styles[role === 'beat' ? 'drums' : role === 'chords' ? 'chords' : 'bass'] ?? 'auto';
    const hits = buildPart(role, { key: own, mood: genre.mood, bars, density: genre.density, seed, style }, sceneContext(p, 0, bars, to < 0 ? [] : [to]));
    store.setPhrase(0, bars, role === 'beat' ? spreadBeat(p, hits as DrumHits) : [{ track: to, hits: hits as GenHit[] }]);
  }
  return store.get();
}

/** The world with only the tracks that play, to render: the fewer the voices and effects, the sooner it sounds. */
export function heardOnly(project: Project): Project {
  const p: Project = JSON.parse(JSON.stringify(project));
  for (let i = p.tracks.length - 1; i >= 0; i--) if (!p.patterns[p.current].steps[i].some((s) => s.on)) removeTrack(p, i);
  return p;
}

/**
 * One rendered pass made into a seamless loop: what rings on past its end (`samples` from the start) is added
 * over its beginning, as it would sound the second time round. The data is changed in place.
 */
export function foldTail(data: Float32Array, samples: number): Float32Array {
  for (let i = samples; i < data.length; i++) data[(i - samples) % samples] += data[i];
  return data.subarray(0, samples);
}
