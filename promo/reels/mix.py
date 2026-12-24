#!/usr/bin/env python3
"""python3 promo/reels/mix.py <score.json> <out.wav>: the sound of a reel, laid from the stems the way its score says, at -14 LUFS."""
import json, re, subprocess, sys, wave
from pathlib import Path
import numpy as np

SR, TARGET = 44100, -14.0
OUT = Path(__file__).resolve().parent.parent / 'out'
score, dest = json.load(open(sys.argv[1])), sys.argv[2]
total = np.zeros((int(score['seconds'] * SR), 2))
bar = score.get('bar', 1)


def stem(src):
    if src.startswith('wav:'):
        with wave.open(str(OUT / 'beats' / f'{src[4:]}.wav')) as w:
            assert w.getframerate() == SR and w.getsampwidth() == 2, src
            return np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, 2) / 32768
    return np.fromfile(OUT / 'stems' / f'{src}.s16', '<i2').reshape(-1, 2) / 32768


cache = {}
def lay(src, at, start, length, gain=1.0, fall=None, loop=True):
    """`length` seconds of a sound from `start`, put at `at`; edges of 4 ms so that nothing clicks"""
    x = cache.setdefault(src, None)
    if x is None:
        x = cache[src] = stem(src)
    n, a, i = int(length * SR), int(round(at * SR)), int(round(start * SR))
    n = min(n, len(total) - a)
    y = x[(np.arange(n) + i) % len(x)] if loop else x[i:i + n]
    n = len(y)
    edge = min(176, n // 2)
    env = np.ones(n) if fall is None else np.exp(-np.arange(n) / SR / fall)
    env[n - edge:] *= np.linspace(1, 0, edge)
    if at > 0:
        env[:edge] *= np.linspace(0, 1, edge)
    total[a:a + n] += y * env[:, None] * gain


for p in score['parts']:
    b = p.get('bar', bar)
    at = p['sec'] if 'sec' in p else p['at'] * bar
    lay(p['src'], at, p['from'] * b, p['bars'] * b, p.get('gain', 1), loop=not p['src'].startswith('wav:'))
rng = np.random.default_rng(7)
for a, z in score.get('rise', []):  # noise that opens up to the drop
    n = int((z - a) * bar * SR)
    k = np.linspace(0, 1, n)
    x = rng.standard_normal((n, 2))
    x = x - np.vstack([np.zeros((1, 2)), x[:-1]]) * 0.9
    s = int(a * bar * SR)
    total[s:s + n] += x * (k ** 3 * 0.045)[:, None]
for h in np.atleast_1d(score.get('hit', [])):  # a low hit under a cut
    t = np.arange(int(1.1 * SR)) / SR
    y = np.sin(2 * np.pi * (38 * t + 9 * (1 - np.exp(-t * 14)))) * np.exp(-t * 4.2) * 0.34
    s = int(h * bar * SR); m = min(len(y), len(total) - s)
    total[s:s + m] += y[:m, None]
if 'end' in score:  # the full stop: the first beat of the loop, left to ring
    e = score['end']
    at = e['sec'] if 'sec' in e else e['at'] * bar
    for src in e['src']:
        lay(src, at, e.get('start', 0), len(total) / SR - at, 1, fall=0.16 if re.search('Kick', src) else 0.6)
    fade = int(0.35 * SR)
    total[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2


def write(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def measure(path):
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = log[log.rindex('Summary:'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', tail)[1]), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', tail)[1])


raw = dest + '.raw.wav'
peak = np.abs(total).max()
write(raw, total / peak * 0.9)
loud, _ = measure(raw)
gain = TARGET - loud
# a phone plays little under 200 Hz: less of what only eats the level, a little more air
for _ in range(4):  # a little glue and a limiter move the loudness, so it is measured again
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'highpass=f=32,bass=g=-4:f=105:w=0.8,treble=g=2.5:f=3500,volume={gain}dB,acompressor=threshold=-14dB:ratio=1.8:attack=25:release=180,aresample=176400,alimiter=limit=0.84:attack=3:release=60:level=false,aresample={SR}', '-c:a', 'pcm_s16le', dest], check=True)
    loud, tp = measure(dest)
    if abs(loud - TARGET) < 0.3:
        break
    gain += TARGET - loud
Path(raw).unlink()
print(f'{dest}: {loud} LUFS, true peak {tp} dBFS, {len(total) / SR:.2f} s, sum peaked at {peak:.2f}')
