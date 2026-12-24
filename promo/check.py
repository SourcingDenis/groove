#!/usr/bin/env python3
"""python3 promo/check.py <file.wav …>: loudness, peaks, the balance of the bands, silence and clicks; eight bars at a time when the BPM is given as file@bpm."""
import re, subprocess, sys, wave
import numpy as np
BANDS = [(20, 60), (60, 120), (120, 300), (300, 1000), (1000, 4000), (4000, 18000)]
for arg in sys.argv[1:]:
    path, _, bpm = arg.partition('@')
    with wave.open(path) as w:
        sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, 2) / 32768
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    log = log[log.rindex('Summary:'):]
    lufs, lra, tp = (re.search(k, log)[1] for k in (r'I:\s+(-?[\d.]+) LUFS', r'LRA:\s+([\d.]+)', r'Peak:\s+(-?[\d.]+)'))
    m, s = x.mean(1), (x[:, 0] - x[:, 1]) / 2
    jump = np.abs(np.diff(m)); clip = int((np.abs(x) > 0.999).sum())
    print(f'{path.split("/")[-1]}: {len(m) / sr:.1f} s, {lufs} LUFS, range {lra}, true peak {tp}, at full scale {clip}, side/mid {10 * np.log10((s ** 2).mean() / (m ** 2).mean()):.0f} dB, largest step {jump.max():.2f}')
    n = int(8 * 240 / float(bpm) * sr) if bpm else len(m)
    for i in range(0, len(m) - n // 2, n):
        y = m[i:i + n]; p = np.abs(np.fft.rfft(y)) ** 2; f = np.fft.rfftfreq(len(y), 1 / sr); t = p.sum() + 1e-12
        print('   ', f'{10 * np.log10((y ** 2).mean() + 1e-12):6.1f} dB ', ' '.join(f'{10 * np.log10(p[(f >= a) & (f < b)].sum() / t + 1e-9):5.0f}' for a, b in BANDS))
