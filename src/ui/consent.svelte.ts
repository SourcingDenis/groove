import { active, consent, setConsent, type Consent } from '../analytics';

/** `answer`: what the person said about statistics, null before they have. `ask`: the banner is wanted again. */
export const statistics = $state<{ answer: Consent | null; ask: boolean }>({ answer: consent(), ask: false });
export const measuring = () => active();
export function answer(c: Consent) {
  setConsent(c);
  statistics.answer = c;
  statistics.ask = false;
}
