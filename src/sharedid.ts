/** The id of a shared beat (store/shared.ts), or null for anything that can't be one. */
export const sharedId = (s: string | null | undefined) => (s && /^[a-z0-9]{8,64}$/.test(s) ? s : null);
