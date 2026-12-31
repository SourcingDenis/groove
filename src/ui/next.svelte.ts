import { nextOn, pastSteps, setNextOn, setPastSteps, type StepId } from '../next';

/** The "What next?" bar: whether it is open, and what was done or turned down in the open project. */
const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };

let on = $state(nextOn(storage()));
let project = '';
let past = $state.raw<StepId[]>([]);
export const next = { get on() { return on; }, get past() { return past; } };

/** Another project is on the screen. */
export function nextProject(id: string) {
  if (id === project) return;
  project = id;
  past = pastSteps(storage(), id);
}
/** Done, or not wanted: this project is not asked about it again. */
export function answerNext(id: StepId) {
  past = [...past.filter((x) => x !== id), id];
  setPastSteps(storage(), project, past);
}
export function showNext(open: boolean) {
  on = open;
  setNextOn(storage(), open);
}
/** Asked for again when nothing was left: what was turned down comes back. */
export function forgetNext() {
  past = [];
  setPastSteps(storage(), project, []);
}
