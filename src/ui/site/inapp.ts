/**
 * Browsers built into other apps: Instagram, Threads, Facebook, TikTok, Snapchat, and any Android WebView ("; wv").
 * Google refuses to sign anyone in there, so the site offers the code by email instead.
 */
const IN_APP = /Instagram|Barcelona|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|Snapchat|; wv\)/i;

export const isInApp = (ua: string) => IN_APP.test(ua);

/** This page is open inside another app. */
export const inApp = typeof navigator !== 'undefined' && isInApp(navigator.userAgent ?? '');
