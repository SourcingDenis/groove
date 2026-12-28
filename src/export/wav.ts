export type WavBits = 16 | 24;

/** 16- or 24-bit PCM WAV. `channels` are equal-length Float32 arrays in -1..1 (clipped if outside). */
export function wavBytes(channels: Float32Array[], sampleRate: number, bits: WavBits = 16): ArrayBuffer {
  const size = bits / 8;
  const numCh = channels.length;
  const frames = numCh ? channels[0].length : 0;
  const dataLen = frames * numCh * size;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };

  str(0, 'RIFF');
  v.setUint32(4, 36 + dataLen, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // PCM chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, numCh, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * numCh * size, true);
  v.setUint16(32, numCh * size, true);
  v.setUint16(34, bits, true);
  str(36, 'data');
  v.setUint32(40, dataLen, true);

  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]));
      if (bits === 16) v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      else {
        const n = Math.round(x < 0 ? x * 0x800000 : x * 0x7fffff);
        v.setUint16(o, n & 0xffff, true);
        v.setInt8(o + 2, n >> 16);
      }
      o += size;
    }
  }
  return buf;
}

export const encodeWav = (channels: Float32Array[], sampleRate: number) =>
  new Blob([wavBytes(channels, sampleRate)], { type: 'audio/wav' });

export function audioBufferToWav(buf: AudioBuffer): Blob {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  return encodeWav(chans, buf.sampleRate);
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
