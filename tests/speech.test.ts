import { describe, expect, it } from 'vitest';
import { yin } from '../src/lab/analysis';
import { cyrillicOf, isVowel, numberWords, speak } from '../src/lab/letters';
import { knobsOf, placeWords, rollVoice, say, SOUNDS, SPEECH_RATE, VOICES, wordSlices, type SpeechSettings } from '../src/lab/speech';
import { defaultProject } from '../src/model';
import { validCuts } from '../src/slices';
import { Store } from '../src/store/store';

const ids = (text: string, cyr: 'uk' | 'ru' = 'uk') => speak(text, cyr).map((w) => w.phones.map((p) => p.id).join(' '));
const stressed = (text: string, cyr: 'uk' | 'ru' = 'uk') => speak(text, cyr).map((w) => w.phones.filter((p) => isVowel(p.id)).findIndex((p) => p.stress));
const as = (voice: string, o: Partial<SpeechSettings> = {}): SpeechSettings => ({ voice, reverse: false, ...knobsOf(voice), ...o });
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe('letters to sounds', () => {
  it('reads English by rule and the words the rules get wrong by heart', () => {
    expect(ids('station making little jungle')).toEqual(['S T EY SH AX N', 'M EY K IH NG', 'L IH T AX L', 'JH AH NG G AX L']);
    expect(ids('groove bass')).toEqual(['G R UW V', 'B EY S']);
  });
  it('spells what has no vowels', () => expect(ids('DJ')).toEqual(['D IY JH EY']));
  it('reads Ukrainian and Russian each in its own way', () => {
    expect(ids('гриб', 'uk')).toEqual(['GH RR y B']);
    expect(ids('гриб', 'ru')).toEqual(['G RR i P']);
    expect(ids('п’ять їжак')).toEqual(['P Y a t', 'Y i ZH a K']);
  });
  it('puts the stress where a capital or an accent shows it', () => {
    expect(stressed('зАмок замОк за\u0301мок')).toEqual([0, 1, 0]);
  });
  it('tells the languages apart when the letters do', () => {
    expect(cyrillicOf('Це їжак')).toBe('uk');
    expect(cyrillicOf('Это ты')).toBe('ru');
    expect(cyrillicOf('привет')).toBeNull();
  });
  it('says numbers as words, in the language around them', () => {
    expect(numberWords('128', 'en')).toEqual(['one', 'hundred', 'twenty', 'eight']);
    expect(numberWords('2026', 'en')).toHaveLength(4);
    expect(numberWords('100', 'uk')).toEqual(['сто']);
    expect(speak('раз 5', 'uk')).toHaveLength(2);
  });
  it('passes over what can’t be said', () => {
    expect(speak('🎹 … !? 東京', 'uk')).toEqual([]);
    expect(speak('', 'uk')).toEqual([]);
  });
  it('gives only sounds the voice knows', () => {
    const text = 'The quick brown fox jumps over the lazy dog, vision thing choice cow boy. Щедрик ґудзик джміль дзвін фіґура хвиля царь подъезд ёлка мышь 0 11 25 999';
    for (const cyr of ['uk', 'ru'] as const) for (const w of speak(text, cyr)) for (const p of w.phones) expect(SOUNDS, p.id).toHaveProperty(p.id);
  });
});

describe('the voice', () => {
  it('says a phrase with every voice, at every end of every knob', () => {
    for (const v of VOICES) for (const o of [{}, { speed: 0.4, pitch: -12, throat: 0.6, mouth: 0.5, grit: 1, inflect: 2 }, { speed: 2.2, pitch: 12, throat: 1.6, mouth: 2, grit: 0, inflect: 0 }]) {
      const { x, words } = say('Hello, robot. Привіт!', 'uk', as(v.id, o));
      expect(words).toHaveLength(3);
      expect(x.every(Number.isFinite), v.id).toBe(true);
      expect(x.reduce((a, b) => Math.max(a, Math.abs(b)), 0), v.id).toBeCloseTo(0.89, 1);
      expect(rms(x), v.id).toBeGreaterThan(0.02);
    }
  });
  it('holds the note when the melody is off', () => {
    const { x } = say('aaa', 'uk', as('oles', { inflect: 0, pitch: 3, speed: 0.4 }));
    const mid = Math.floor(x.length * 0.4);
    const hz = yin(x.subarray(mid, mid + 2048), SPEECH_RATE, 60, 500)!;
    expect(69 + 12 * Math.log2(hz / 440)).toBeCloseTo(48, 0);
  });
  it('is the same every time, and faster is shorter', () => {
    expect(say('one two', 'uk', as('chip')).x).toEqual(say('one two', 'uk', as('chip')).x);
    expect(say('one two', 'uk', as('chip', { speed: 2 })).x.length).toBeLessThan(say('one two', 'uk', as('chip')).x.length * 0.75);
  });
  it('knows where its words are, forwards and backwards', () => {
    const there = say('one two three', 'uk', as('chip')), back = say('one two three', 'uk', as('chip', { reverse: true }));
    expect(there.words[0].from).toBe(0);
    for (const s of [there, back]) s.words.forEach((w, i) => { expect(w.to).toBeGreaterThan(w.from); if (i) expect(w.from).toBeGreaterThanOrEqual(s.words[i - 1].to - 1e-6); });
    expect(back.words.map((w) => w.text)).toEqual(['three', 'two', 'one']);
  });
  it('is silent when there is nothing to say', () => expect(say(' … ', 'uk', as('chip'))).toEqual({ x: new Float32Array(0), words: [] }));
  it('rolls a voice other than the one it is', () => {
    for (let seed = 1; seed < 40; seed++) expect(rollVoice(seed, 'chip').voice).not.toBe('chip');
  });
});

describe('a phrase in the beat', () => {
  const phrase = say('one two three four', 'uk', as('chip'));
  const seconds = phrase.x.length / SPEECH_RATE;
  it('gives every word a step of its own and a slice', () => {
    const p = placeWords(phrase.words, seconds, 120, 64);
    expect(p.hits.map((h) => h.slice)).toEqual([0, 1, 2, 3]);
    expect(p.hits[0].step).toBe(0);
    p.hits.forEach((h, i) => { if (i) expect(h.step).toBeGreaterThan(p.hits[i - 1].step); });
    expect(validCuts(p.cuts, 4)).toBe(true);
    expect(p).toMatchObject({ length: 16, left: 0 });
  });
  it('says how many words a short clip had no room for', () => {
    const long = say('one two three four five six seven eight nine ten', 'uk', as('chip', { speed: 0.5 }));
    const p = placeWords(long.words, long.x.length / SPEECH_RATE, 120, 16);
    expect(p.left).toBeGreaterThan(0);
    expect(p.hits.every((h) => h.step < 16)).toBe(true);
  });
  it('fits many words into sixteen slices without losing one', () => {
    const many = say('a b c d e f g h i j k l m n o p q r s t', 'uk', as('chip')).words;
    const s = wordSlices(many);
    expect(s).toHaveLength(16);
    expect(s.map((w) => w.text).join(' ')).toBe(many.map((w) => w.text).join(' '));
  });
  it('goes onto a new track in one undo step, and a new voice leaves the steps alone', () => {
    const store = new Store(defaultProject());
    const before = store.get().tracks.length;
    const placed = placeWords(phrase.words, seconds, 120, store.get().patterns[0].length);
    const t = store.putPhrase(-1, { id: 'a', name: 'one two' }, placed, { name: 'Speech', scene: 0, keep: false });
    expect(t).toBe(before);
    expect(store.get().patterns[0].steps[t].filter((s) => s.on).map((s) => s.notes[0])).toEqual([0, 1, 2, 3]);
    expect(store.get().patterns[0].has[t]).toBe(true);
    const steps = structuredClone(store.get().patterns[0].steps[t]);
    expect(store.putPhrase(t, { id: 'b', name: 'one two' }, { ...placed, hits: [] }, { name: 'Speech', scene: 0, keep: true })).toBe(t);
    expect(store.get().tracks[t].sample).toBe('b');
    expect(store.get().patterns[0].steps[t]).toEqual(steps);
    store.undo(); store.undo();
    expect(store.get().tracks).toHaveLength(before);
  });
});
