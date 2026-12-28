import type { Project } from '../model';
import { pitchClassName, SCALES } from '../notes';
import { midiFile, songBars } from './midi';
import { renderStems } from './render';
import { stemTracks } from './stems';
import { zip, type ZipEntry } from './zip';

/**
 * The song for a DAW that is not Live (Live gets a real set, see `als/`): a MIDI file, a WAV per track and a note on
 * how to open them there.
 */

/** what a tile of the Export menu can ask for besides these and Live */
export type AnyDaw = DawId | 'dawproject';
export type DawId = 'fl' | 'cubase' | 'logic' | 'protools';
type Lang = 'en' | 'uk';

export const DAW_NAMES: Record<DawId, string> = { fl: 'FL Studio', cubase: 'Cubase', logic: 'Logic Pro', protools: 'Pro Tools' };

const STEPS: Record<DawId, Record<Lang, string[]>> = {
  fl: {
    en: ['Set the project tempo to {bpm}.', 'Notes: File → Import → MIDI file, and choose the file in the MIDI folder.', 'Sound: drag the WAVs from Stems into the Playlist, each to bar 1.'],
    uk: ['Виставте темп проєкту {bpm}.', 'Ноти: File → Import → MIDI file, оберіть файл із теки MIDI.', 'Звук: перетягніть WAV із теки Stems у Playlist, кожен на перший такт.'],
  },
  cubase: {
    en: ['Make an empty project and set its tempo to {bpm}.', 'Notes: File → Import → MIDI File, and choose the file in the MIDI folder.', 'Sound: File → Import → Audio File, choose the WAVs in Stems, and place each on a track of its own at bar 1.'],
    uk: ['Створіть порожній проєкт і виставте темп {bpm}.', 'Ноти: File → Import → MIDI File, оберіть файл із теки MIDI.', 'Звук: File → Import → Audio File, оберіть WAV із теки Stems і поставте кожен на окрему доріжку з першого такту.'],
  },
  logic: {
    en: ['Make an empty project at {bpm} BPM.', 'Notes: drag the file from the MIDI folder to bar 1 of the Tracks area.', 'Sound: drag the WAVs from Stems to bar 1, as new tracks.'],
    uk: ['Створіть порожній проєкт із темпом {bpm} BPM.', 'Ноти: перетягніть файл із теки MIDI на перший такт області Tracks.', 'Звук: перетягніть WAV із теки Stems на перший такт як нові доріжки.'],
  },
  protools: {
    en: ['Make a session at 44.1 kHz and set its tempo to {bpm}.', 'Notes: File → Import → MIDI, and choose the file in the MIDI folder.', 'Sound: File → Import → Audio, add the WAVs in Stems to new tracks at the session start.'],
    uk: ['Створіть сесію 44,1 кГц і виставте темп {bpm}.', 'Ноти: File → Import → MIDI, оберіть файл із теки MIDI.', 'Звук: File → Import → Audio, додайте WAV із теки Stems на нові доріжки з початку сесії.'],
  },
};

const WORDS: Record<Lang, { tempo: string; key: string; bars: string; keep: string }> = {
  en: { tempo: 'Tempo', key: 'Key', bars: 'Length in bars', keep: 'The WAVs sound as in Groove, with its effects and levels. The MIDI tracks carry the notes: put your own instruments on them. Synths and effects do not travel as settings.' },
  uk: { tempo: 'Темп', key: 'Тональність', bars: 'Довжина в тактах', keep: 'WAV звучать як у Groove, з його ефектами й гучністю. MIDI-доріжки несуть ноти: поставте на них свої інструменти. Синтезатори й ефекти як налаштування не переносяться.' },
};

export function readme(p: Project, name: string, daw: DawId, lang: Lang): string {
  const w = WORDS[lang];
  const key = p.key.scale === 'chromatic' ? SCALES[p.key.scale].label : `${pitchClassName(p.key.root)} ${SCALES[p.key.scale].label}`;
  return [
    `${name} — Groove → ${DAW_NAMES[daw]}`, '',
    `${w.tempo}: ${p.bpm} BPM`, `${w.key}: ${key}`, `${w.bars}: ${songBars(p)}`, '',
    ...STEPS[daw][lang].map((s, i) => `${i + 1}. ${s.replace('{bpm}', String(p.bpm))}`), '',
    w.keep, '',
  ].join('\r\n');
}

/** The package: `<name>/MIDI`, `<name>/Stems` and a README, as ZIP entries. */
export function dawEntries(p: Project, name: string, daw: DawId, lang: Lang, stems: ZipEntry[]): ZipEntry[] {
  return [
    { name: `${name}/README.txt`, data: new TextEncoder().encode(readme(p, name, daw, lang)) },
    { name: `${name}/MIDI/${name}.mid`, data: midiFile(p, name, stemTracks(p)) },
    ...stems.map((s) => ({ name: `${name}/Stems/${s.name}`, data: s.data })),
  ];
}

/** Null when no audible track has anything to export. */
export async function exportDaw(source: Project, name: string, daw: DawId, lang: Lang, onProgress?: (done: number, total: number) => void): Promise<Uint8Array | null> {
  const p: Project = JSON.parse(JSON.stringify(source));
  if (!stemTracks(p).length) return null;
  return zip(dawEntries(p, name, daw, lang, await renderStems(p, onProgress)));
}
