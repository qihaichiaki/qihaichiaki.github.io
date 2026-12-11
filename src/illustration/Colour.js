const limit = (_v) => Math.max(0, Math.min(1, _v));

function hueOf(_r, _g, _b) {
  const high = Math.max(_r, _g, _b), delta = high - Math.min(_r, _g, _b);
  if (!delta) return 0;
  const sector = high === _r ? (_g - _b) / delta : high === _g ? 2 + (_b - _r) / delta : 4 + (_r - _g) / delta;
  return (sector * 60 + 360) % 360;
}

const hsl = (_hue, _s, _l) => [0, 8, 4].map((_n) => {
  const k = ((_n + _hue / 30) % 12 + 12) % 12;
  return Math.round(255 * (_l - _s * Math.min(_l, 1 - _l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
});

export function dominantHue(_rgba, _apartFrom = null) {
  const bins = new Float32Array(36);
  for (let i = 0; i < _rgba.length; i += 28) {
    const r = _rgba[i], g = _rgba[i + 1], b = _rgba[i + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const weight = chroma * chroma * (_rgba[i + 3] / 255);
    const bin = Math.floor(hueOf(r, g, b) / 10) % 36;
    bins[bin] += weight;
    bins[(bin + 1) % 36] += weight * .3;
    bins[(bin + 35) % 36] += weight * .3;
  }
  let best = -1, score = 0;
  for (let i = 0; i < bins.length; ++i) {
    const gap = _apartFrom === null ? 1 : limit((Math.abs((i*10+5-_apartFrom+540)%360-180)-25)/45);
    const s = bins[i]*gap;
    if (s > score) { best=i; score=s; }
  }
  return best >= 0 ? best * 10 + 5 : _apartFrom ?? 228;
}

// 从同一小片画面中找染色最清楚的笔触。白发的高光可以借到旁边花瓣的颜色。
export function localHue(_rgba, _w, _h, _u, _v, _fallback) {
  const base = Math.min(_w, _h), step = Math.max(1, base * .020);
  let score = -1, hue = _fallback;
  for (let j = -3; j <= 3; ++j) {
    for (let i = -3; i <= 3; ++i) {
      const x = Math.max(0, Math.min(_w - 1, Math.round(_u * _w + i * step)));
      const y = Math.max(0, Math.min(_h - 1, Math.round(_v * _h + j * step)));
      const at = (x + y * _w) * 4, r = _rgba[at], g = _rgba[at + 1], b = _rgba[at + 2];
      const high = Math.max(r,g,b), chroma = high - Math.min(r,g,b);
      const s = chroma * (1 - .058 * Math.hypot(i, j)) * (.62 + .38 * high / 255) * _rgba[at + 3] / 255;
      if (s > score) { score = s; hue = hueOf(r,g,b); }
    }
  }
  const d = (hue - _fallback + 540) % 360 - 180;
  return _fallback + d * limit((score - 9) / 26);
}

export function opticalPalette(_hue, _turn, _dark) {
  const shift = Math.sin(_turn) * 18;
  // 淡绿发丝受光后仍保留灰绿调。过饱和的黄绿反光在深蓝背景上会脱离原画。
  const angle = ((_hue % 360) + 360) % 360;
  const green = Math.max(0, 1 - Math.abs(angle - 125) / 68);
  return {
    body: hsl(_hue + shift, (_dark ? .77 : .72) - .31 * green, .67 + .055*green),
    edge: hsl(_hue - shift * 1.2, .83 - .19 * green, _dark ? .85 : .82),
    shine: hsl(_hue - shift * .7, .92, _dark ? .964 : .958)
  };
}
