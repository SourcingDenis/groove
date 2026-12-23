import { describe, expect, it } from 'vitest';
import { isInApp } from '../src/ui/site/inapp';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9';

describe('browsers inside other apps', () => {
  it('knows Instagram, Facebook, Threads, TikTok and an Android WebView', () => {
    for (const ua of [
      `${IOS} Mobile/22B83 Instagram 360.0.0.30.109 (iPhone16,1; iOS 18_1; en_US)`,
      `${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 360.0`,
      `${IOS} Mobile/22B83 [FBAN/FBIOS;FBAV/490.0;FBDV/iPhone16,1]`,
      `${IOS} Mobile/22B83 Barcelona 360.0`,
      `${IOS} Mobile/22B83 musical_ly_37.0 BytedanceWebview/d8a21c6`,
      `${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36`,
    ]) expect(isInApp(ua), ua).toBe(true);
  });
  it('leaves real browsers to Google', () => {
    for (const ua of [
      '',
      `${IOS} Version/18.1 Mobile/15E148 Safari/604.1`,
      `${IOS} CriOS/131.0 Mobile/15E148 Safari/604.1`,
      `${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36`,
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    ]) expect(isInApp(ua), ua).toBe(false);
  });
});
