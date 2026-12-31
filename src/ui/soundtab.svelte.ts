/** The tab of the sound page. It stays when another track is chosen, and the tour turns it to what it shows. */
export type SoundTab = 'sound' | 'effects' | 'create';
export const soundTab = $state<{ at: SoundTab }>({ at: 'sound' });
