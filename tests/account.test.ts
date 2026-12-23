import { describe, expect, it } from 'vitest';
import { parseReturn, reason, storedEmail } from '../src/connect/account.svelte';

describe('coming back from a sign-in', () => {
  it('takes the code Google or the letter brought', () => {
    expect(parseReturn('?code=abc', '')).toEqual({ code: 'abc' });
  });
  it('takes a refusal from the query or the hash', () => {
    const error = { code: 'otp_expired', message: 'Email link is invalid' };
    const s = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid';
    expect(parseReturn(`?${s}`, '')).toEqual({ error });
    expect(parseReturn('', `#${s}`)).toEqual({ error });
  });
  it('leaves every other address alone', () => {
    for (const h of ['', '#/app', '#/how/keys', '#/f/clips', '#beat=zabc_-']) expect(parseReturn('', h), h).toBeNull();
    expect(parseReturn('?utm_source=x', '#/app')).toBeNull();
  });
});

describe('the stored session', () => {
  it('gives the email, or null for anything else', () => {
    expect(storedEmail(JSON.stringify({ user: { email: 'a@b.c' } }))).toBe('a@b.c');
    for (const raw of [null, '', 'oops', 'null', '{}', '{"user":{}}']) expect(storedEmail(raw), String(raw)).toBeNull();
  });
});

describe('errors in words', () => {
  it('names the usual ones and passes the rest on', () => {
    expect(reason({ code: 'otp_expired' })).toMatch(/expired/);
    expect(reason({ name: 'AuthRetryableFetchError' })).toMatch(/No connection/);
    expect(reason(new TypeError('Failed to fetch'))).toMatch(/No connection/);
    expect(reason({ message: 'Signups not allowed' })).toBe('Sign-in failed: Signups not allowed');
  });
});
