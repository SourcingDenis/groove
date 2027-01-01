/**
 * Every edit of a project goes through the Store, so this one table says which feature each of its methods belongs to,
 * and one wrapper counts them all. A method that is not here (opening a scene, loading a project) is not counted.
 */
import type { Store } from '../store/store';
import { used } from './index';

type Method = { [K in keyof Store]: Store[K] extends (...a: never[]) => unknown ? K : never }[keyof Store];

export const STORE_FEATURES: Record<string, readonly Method[]> = {
  generate: ['setPhrase', 'setPhraseAs', 'setPhrases', 'putPhrase'],
  develop: ['transformClip', 'variationsBelow', 'kickBass', 'linearDrums', 'splitLine', 'scatterClip', 'freezeClip'],
  notes: ['toggleStep', 'setStep', 'setStepNotes', 'editRow', 'setRow', 'moveStep', 'setLock', 'resetStep', 'recordHit', 'recordLen', 'addCapture', 'quantize'],
  clips: ['createClip', 'createClips', 'deleteClip', 'deleteClips', 'duplicateClip', 'duplicateClips', 'putClips', 'captureScene', 'clearPattern', 'pastePattern', 'setClipLen', 'setLength', 'setTrackLen', 'setFollow', 'saveMuteScene', 'applyMuteScene'],
  sound: ['setPreset', 'setPatch', 'turnPatch', 'applyKit', 'applySound', 'setArp', 'ownSoundAgain', 'setParam', 'setSample', 'useSample', 'setSampleRoot', 'setSampleLoop', 'setSlices', 'setSliceHits', 'setBank', 'moveCut', 'addCut', 'removeCut'],
  effects: ['addDevice', 'removeDevice', 'moveDevice', 'toggleDevice', 'setDeviceParam', 'addLfo', 'removeLfo', 'setLfo'],
  automation: ['setEnvPoint', 'moveEnvPoint', 'removeEnvPoint', 'clearEnv', 'recordMove'],
  mix: ['toggleMute', 'toggleSolo', 'setMix', 'setVols', 'mixdown', 'setDuck', 'setDuckRelease', 'setPump', 'setMaster', 'setGlue'],
  tracks: ['addTrack', 'addBeat', 'removeTrack', 'moveTrack', 'renameTrack', 'setTrackColor'],
  song: ['setMode', 'arrPlace', 'arrMove', 'arrResize', 'arrSplit', 'arrSetScene', 'arrRemove', 'arrAppendScene', 'arrFromScenes', 'arrSong', 'arrIdea', 'arrClear', 'arrRecord', 'arrFillAll', 'arrLayer', 'arrErase', 'arrSetMarks', 'arrSkeleton', 'arrEnding', 'arrOneOff'],
  map: ['setRoute', 'addPlaces', 'movePlace', 'pinTrack'],
  tempo: ['setBpm', 'setSwing', 'setKey', 'transpose'],
  history: ['undo', 'redo', 'restore'],
};

/** Counts the calls that changed the project. */
export function countStore(store: Store, count: (feature: string, action: string) => void = used) {
  for (const [feature, methods] of Object.entries(STORE_FEATURES)) {
    for (const name of methods) {
      const target = store as unknown as Record<string, (...a: unknown[]) => unknown>;
      const own = target[name];
      target[name] = function (...args: unknown[]) {
        const before = store.get();
        const out = own.apply(store, args);
        if (store.get() !== before) count(feature, name);
        return out;
      };
    }
  }
}
