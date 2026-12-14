import { describe, expect, it } from 'vitest';
import { crc32, zip } from '../src/export/zip';

const enc = (s: string) => new TextEncoder().encode(s);

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(enc('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('writes stored entries a reader can walk', () => {
    const files = [{ name: '01-Kick.wav', data: enc('kick data') }, { name: '02-Бас.wav', data: enc('bass!') }];
    const z = zip(files, new Date(2026, 0, 2, 3, 4, 6));
    const v = new DataView(z.buffer);
    // end of central directory
    const eocd = z.length - 22;
    expect(v.getUint32(eocd, true)).toBe(0x06054b50);
    expect(v.getUint16(eocd + 10, true)).toBe(2);
    let cd = v.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    for (const f of files) {
      expect(v.getUint32(cd, true)).toBe(0x02014b50);
      const nameLen = v.getUint16(cd + 28, true);
      expect(dec.decode(z.subarray(cd + 46, cd + 46 + nameLen))).toBe(f.name);
      expect(v.getUint32(cd + 16, true)).toBe(crc32(f.data));
      const at = v.getUint32(cd + 42, true);
      expect(v.getUint32(at, true)).toBe(0x04034b50);
      const size = v.getUint32(at + 18, true);
      const start = at + 30 + v.getUint16(at + 26, true);
      expect([...z.subarray(start, start + size)]).toEqual([...f.data]);
      cd += 46 + nameLen;
    }
  });
});
