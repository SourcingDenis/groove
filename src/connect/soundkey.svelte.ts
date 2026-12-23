import { loadSoundKey, saveSoundKey } from './soundgen';

/** The key as every part of the screen sees it. */
export const soundKey = $state({ value: loadSoundKey() });
export function setSoundKey(key: string) {
  soundKey.value = key.trim();
  saveSoundKey(key);
}
