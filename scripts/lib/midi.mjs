// The little of the MIDI file format the learn-*.mjs scripts need: notes and time signatures. No dependencies.

/** { ppq, sigs: [{ tick, num, den }], tracks: [{ notes: [{ tick, dur, pitch, vel, channel }] }] } */
export function readMidi(bytes) {
  let at = 0;
  const u8 = () => bytes[at++];
  const u16 = () => (u8() << 8) | u8();
  const u32 = () => u16() * 65536 + u16();
  const id = () => String.fromCharCode(u8(), u8(), u8(), u8());
  const varLen = () => { let v = 0, b; do { b = u8(); v = v * 128 + (b & 0x7f); } while (b & 0x80 && at < bytes.length); return v; };

  if (id() !== 'MThd') throw new Error('not a MIDI file');
  const head = u32();
  u16();
  const count = u16();
  const ppq = u16();
  if (ppq & 0x8000 || !ppq) throw new Error('timed in seconds, not beats');
  at = 8 + head;

  const tracks = [], sigs = [];
  for (let t = 0; t < count && at + 8 <= bytes.length; t++) {
    const kind = id(), size = u32(), end = at + size;
    if (kind !== 'MTrk') { at = end; continue; }
    const notes = [], open = new Map();
    let tick = 0, status = 0;
    while (at < end && at < bytes.length) {
      tick += varLen();
      if (bytes[at] & 0x80) status = u8();
      if (status === 0xff) {
        const type = u8(), len = varLen();
        if (type === 0x58) sigs.push({ tick, num: bytes[at], den: 2 ** bytes[at + 1] });
        at += len;
      } else if (status === 0xf0 || status === 0xf7) at += varLen();
      else {
        const kind4 = status >> 4, channel = status & 15;
        const a = u8(), b = kind4 === 0xc || kind4 === 0xd ? 0 : u8();
        const key = channel * 128 + a;
        const close = () => { const n = open.get(key); if (n) { n.dur = tick - n.tick; open.delete(key); } };
        if (kind4 === 9 && b) { close(); const n = { tick, dur: 0, pitch: a, vel: b, channel }; open.set(key, n); notes.push(n); }
        else if (kind4 === 8 || kind4 === 9) close();
      }
    }
    for (const n of open.values()) n.dur = tick - n.tick;
    if (notes.length) tracks.push({ notes: notes.sort((x, y) => x.tick - y.tick) });
    at = end;
  }
  return { ppq, sigs, tracks };
}
