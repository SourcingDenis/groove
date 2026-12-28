# python3 promo/assets/voices/make.py (numpy, pyworld, soundfile, ffmpeg): the recordings (.mp3, two voices from vidIQ) into what beats/voice.js plays:
# trimmed .flac files, the same words held on one note, and words.json with the time of every word.
import json, os, subprocess
import numpy as np, pyworld as pw, soundfile as sf

D = os.path.dirname(os.path.abspath(__file__)); SR = 44100
# file: (from, to, [word, its start in the recording, its end where a pause or a tail follows])
CUTS = {
  'machine-plain': (0.03, 1.72, [('we', 0.03, 0.45), ('are', 0.56), ('the', 0.85), ('machine', 0.96)]),
  'machine-slow': (0.03, 3.45, [('we', 0.03), ('are', 0.94), ('the', 1.79), ('machine', 2.60)]),
  'basement-plain': (0.03, 1.38, [('down', 0.03), ('in', 0.45), ('the', 0.56), ('basement', 0.63, 1.22)]),
  'basement-whisper': (0.13, 1.60, [('down', 0.13), ('in', 0.49), ('the', 0.62), ('basement', 0.70)]),
  'party': (0.03, 3.52, [('welcome', 0.03), ('to', 0.43), ('the', 0.54), ('party', 0.62, 1.17), ('we', 1.52), ('hope', 1.66), ('you', 1.88), ('have', 1.98), ('a', 2.15), ('very', 2.21), ('nice', 2.69), ('time', 2.99, 3.42)]),
  'nobody-plain': (0.04, 1.44, [('nobody', 0.04), ('goes', 0.63), ('home', 0.92, 1.28)]),
  'tonight-plain': (0.07, 1.10, [('not', 0.07), ('tonight', 0.34)]),
  'turn-loud': (0.13, 1.06, [('turn', 0.13), ('it', 0.375), ('up', 0.49, 0.84)]),
  'louder-plain': (0.10, 0.98, [('louder', 0.10)]),
}
def read(n): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{D}/{n}.mp3', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, '<f4').astype(float)
def edges(x, a=0.004, z=0.03):
  x = x.copy(); p, q = int(a * SR), int(z * SR); x[:p] *= np.linspace(0, 1, p); x[-q:] *= np.linspace(1, 0, q); return x
def note(x, midi):
  """the same voice, held on one note"""
  f, t = pw.harvest(x, SR, f0_floor=60, f0_ceil=400); f = pw.stonemask(x, f, t, SR)
  return pw.synthesize(np.where(f > 0, 440 * 2 ** ((midi - 69) / 12), 0), pw.cheaptrick(x, f, t, SR), pw.d4c(x, f, t, SR), SR)[:len(x)]
words = {}
for n, (a, b, w) in CUTS.items():
  x = edges(read(n)[int(a * SR):int(b * SR)]); ends = [e[1] for e in w[1:]] + [b]
  words[n] = [{'text': t, 'from': round(s - a, 4), 'to': round((q[0] if q else e) - a, 4)} for (t, s, *q), e in zip(w, ends)]
  out = {n: x}
  if n == 'machine-plain': out['machine-note'] = note(x, 45); words['machine-note'] = words[n]
  if n == 'machine-slow':
    for k in (45, 41, 48, 43): out[f'machine-{k}'] = note(x, k); words[f'machine-{k}'] = words[n]
  for name, y in out.items(): sf.write(f'{D}/{name}.flac', y / abs(y).max() * 0.8, SR, subtype='PCM_16')
json.dump(words, open(f'{D}/words.json', 'w'), indent=1)
