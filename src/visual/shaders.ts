export const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;

const HEAD = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uZoom, uWarp, uHue, uBloom, uSym, uGlitch, uBass, uMid, uHigh, uKick, uLevel, uPal;
uniform float uBins[16];
vec3 pal(float t) {
  // cosine palettes: 0 neon, 1 acid, 2 ember, 3 ice
  vec3 a = vec3(0.5), b = vec3(0.5), c = vec3(1.0), d = vec3(0.0, 0.33, 0.67);
  if (uPal > 2.5) { d = vec3(0.55, 0.65, 0.85); c = vec3(0.8, 1.0, 0.9); }
  else if (uPal > 1.5) { d = vec3(0.0, 0.1, 0.2); c = vec3(1.0, 0.7, 0.4); }
  else if (uPal > 0.5) { d = vec3(0.3, 0.2, 0.2); c = vec3(1.0, 1.0, 0.5); }
  return a + b * cos(6.28318 * (c * t + d));
}
float hash(float n) { return fract(sin(n) * 43758.5453); }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
`;

/** folded kaleidoscope over an iterated fractal fold, warped by the bass */
export const KALEIDO = HEAD + `
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  // glitch: shift whole rows sideways a little, only while the highs are loud
  float row = floor(gl_FragCoord.y / 14.0);
  float g = step(0.86, hash(row + floor(uTime * 6.0))) * uGlitch;
  uv.x += g * 0.06 * (hash(row) - 0.5);
  vec2 p = uv / uZoom;
  float r = length(p), a = atan(p.y, p.x) + uTime * 0.08;
  float seg = 6.28318 / uSym;
  a = abs(mod(a, seg) - 0.5 * seg);
  p = r * vec2(cos(a), sin(a));
  vec3 col = vec3(0.0);
  float d = 10.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    p += uWarp * 0.22 * vec2(sin(p.y * 3.0 + uTime * 0.6 + fi), cos(p.x * 3.0 - uTime * 0.45 + fi * 1.7));
    p = abs(p) - vec2(0.42 + 0.08 * sin(uTime * 0.17 + fi), 0.30 + 0.05 * cos(uTime * 0.13));
    p = rot(0.55 + 0.1 * uMid + fi * 0.2) * p;
    float l = length(p);
    d = min(d, l);
    col += pal(l * 1.6 + uHue + fi * 0.13 + uTime * 0.03) * (0.018 / (abs(l - 0.22 - 0.1 * uBass) + 0.018));
  }
  col *= 0.42 + uBloom * 0.9;
  col += pal(d + uHue) * exp(-d * 6.0) * (0.25 + uBloom);
  col *= 1.0 - 0.55 * smoothstep(0.35, 1.2, length(uv));
  gl_FragColor = vec4(1.0 - exp(-col * 1.15), 1.0);
}
`;

/** a polar spectrum: rings that breathe with each band, with glow */
export const BLOOM = HEAD + `
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  float row = floor(gl_FragCoord.y / 14.0);
  uv.x += step(0.88, hash(row + floor(uTime * 5.0))) * uGlitch * 0.04;
  vec2 p = uv / uZoom;
  float r = length(p);
  float a = atan(p.y, p.x) + uTime * 0.1;
  float k = abs(fract(a / 6.28318 * uSym * 0.5) * 2.0 - 1.0) * 15.0;
  int i0 = int(floor(k));
  float f = k - floor(k);
  float v0 = 0.0, v1 = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i == i0) v0 = uBins[i];
    if (i == i0 + 1) v1 = uBins[i];
  }
  float v = mix(v0, v1, f);
  vec3 col = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    float fj = float(j);
    float ring = 0.16 + fj * 0.11 + v * (0.1 + 0.05 * fj) + uWarp * 0.03 * sin(a * (3.0 + fj) + uTime + fj) + 0.04 * uKick;
    float w = 0.006 + 0.012 * uBloom;
    col += pal(fj * 0.2 + v * 0.8 + uHue + uTime * 0.04) * (w / (abs(r - ring) + w)) * (0.35 + v);
  }
  col += pal(uHue + 0.5) * exp(-r * 5.0) * (0.15 + 0.6 * uKick + 0.3 * uBass);
  col *= 1.0 - 0.5 * smoothstep(0.4, 1.2, length(uv));
  gl_FragColor = vec4(1.0 - exp(-col * (0.7 + uBloom)), 1.0);
}
`;

export const SCENES = [
  { id: 'kaleido', label: 'Kaleido', frag: KALEIDO },
  { id: 'bloom', label: 'Bloom', frag: BLOOM },
] as const;
export type SceneId = (typeof SCENES)[number]['id'];
export const PALETTES = ['Neon', 'Acid', 'Ember', 'Ice'] as const;
