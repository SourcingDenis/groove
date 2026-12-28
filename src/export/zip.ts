/**
 * A minimal ZIP writer: files are stored, not compressed (WAV barely shrinks, and this
 * keeps it dependency-free). Enough for a stems archive; no ZIP64, so under 4 GB in all.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; data: Uint8Array }

/** A file handed over to the browser, which may keep it on disk: many long WAVs do not fit in memory together. */
export interface PackedEntry { name: string; blob: Blob; size: number; crc: number }
export const pack = ({ name, data }: ZipEntry): PackedEntry => ({ name, blob: new Blob([data as BlobPart]), size: data.length, crc: crc32(data) });

/** DOS date/time of `d`, as ZIP headers want it. */
function dosTime(d: Date): [number, number] {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [time, date];
}

/** The archive in pieces: a header before each file, `null` where the file itself goes, the directory at the end. */
function layout(entries: { name: string; size: number; crc: number }[], now: Date): (Uint8Array | null)[] {
  const enc = new TextEncoder();
  const [time, date] = dosTime(now);
  const parts: (Uint8Array | null)[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const name = enc.encode(e.name);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // names are UTF-8
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, e.crc, true);
    lv.setUint32(18, e.size, true);
    lv.setUint32(22, e.size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // made by
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, e.crc, true);
    cv.setUint32(20, e.size, true);
    cv.setUint32(24, e.size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);

    parts.push(local, null);
    central.push(cd);
    offset += local.length + e.size;
  }

  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  return [...parts, ...central, end];
}

export function zip(entries: ZipEntry[], now = new Date()): Uint8Array {
  let k = 0;
  const all = layout(entries.map(({ name, data }) => ({ name, size: data.length, crc: crc32(data) })), now).map((x) => x ?? entries[k++].data);
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

export function zipBlob(entries: PackedEntry[], now = new Date()): Blob {
  let k = 0;
  return new Blob(layout(entries, now).map((x) => (x ?? entries[k++].blob) as BlobPart), { type: 'application/zip' });
}
