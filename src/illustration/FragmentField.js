import { getField, sampleField } from "./Field.js";
import { dominantHue, localHue, opticalPalette } from "./Colour.js";

const cache = new WeakMap();
const faceCache = new WeakMap();
export const tileW = 52, tileH = 32, columns = 12;
export const clamp = (_v, _lo = 0, _hi = 1) => Math.max(_lo, Math.min(_hi, _v));
export const smooth = (_lo, _hi, _v) => {
  const t = clamp((_v - _lo) / (_hi - _lo));
  return t * t * (3 - 2 * t);
};

// 除焦点人物外也给群像中的侧脸留出位置。半轴尺寸以原画短边为单位。
export function getFaceRegions(_asset) {
  if (_asset.faces?.length) return _asset.faces;
  const image = _asset.image, [fx, fy] = _asset.focus;
  const known = faceCache.get(image);
  if (known && known.fx === fx && known.fy === fy) return known.regions;
  const w = image.naturalWidth, h = image.naturalHeight, base = Math.min(w, h);
  const isStation = _asset.file === "Station" || image.src?.endsWith("/Station.webp");
  const regions = isStation ? [
    [fx, fy + .014, .12, .14], [.15,.444,.070,.093], [.263,.266,.053,.069],
    [.623,.307,.055,.068], [.704,.306,.053,.069], [.822,.382,.055,.076]
  ] : [[fx, fy + base / h * .043, .215, .22]];
  const normalized = regions.map(([_u,_v,_rx,_ry]) => ({ u:_u, v:_v, rx:_rx*base/w, ry:_ry*base/h }));
  faceCache.set(image, { fx, fy, regions: normalized });
  return normalized;
}

export function faceDistance(_regions, _u, _v) {
  let distance = Infinity;
  for (const f of _regions) distance = Math.min(distance, Math.hypot((_u - f.u) / f.rx, (_v - f.v) / f.ry));
  return distance;
}

const surface = (_w, _h) => {
  const canvas = document.createElement("canvas");
  canvas.width = _w;
  canvas.height = _h;
  return canvas;
};
const randomFrom = (_image) => {
  let state = (_image.naturalWidth * 9973 + _image.naturalHeight * 2029) >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

function sourceSampler(_image) {
  const ratio = Math.min(1, 530 / Math.max(_image.naturalWidth, _image.naturalHeight));
  const w = Math.max(3, Math.round(_image.naturalWidth * ratio));
  const h = Math.max(3, Math.round(_image.naturalHeight * ratio));
  const ctx = surface(w, h).getContext("2d", { willReadFrequently: true });
  ctx.drawImage(_image, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data, lumas = new Float32Array(w * h);
  for (let i = 0; i < lumas.length; i++) {
    lumas[i] = .21 * rgba[i * 4] + .68 * rgba[i * 4 + 1] + .11 * rgba[i * 4 + 2];
  }
  const index = (_x, _y) => clamp(Math.round(_y), 1, h - 2) * w + clamp(Math.round(_x), 1, w - 2);
  const gradient = (_i) => ({
    x: (lumas[_i + 1] - lumas[_i - 1]) * .5,
    y: (lumas[_i + w] - lumas[_i - w]) * .5
  });
  return { w, h, base: Math.min(w, h), index, gradient, rgba, lumas };
}

function buildFragments(_asset, _sampler, _rng) {
  const { w, h, base, index, gradient, rgba } = _sampler;
  const field = getField(_asset);
  const [fx] = _asset.focus;
  const faces = getFaceRegions(_asset);
  const fragments = [];
  const peak = (_cx, _cy, _spreadX, _spreadY, _trials, _separation) => {
    let best = null;
    for (let n = 0; n < _trials; n++) {
      const u = clamp(_cx + (_rng() + _rng() - 1) * _spreadX, .065, .935);
      const v = clamp(_cy + (_rng() + _rng() - 1) * _spreadY, .055, .945);
      const i = index(u * w, v * h);
      const k = i * 4;
      const g = gradient(i);
      const { edge, release, settle } = sampleField(field, u, v);
      const focusDistance = faceDistance(faces, u, v);
      const rgb = [rgba[k], rgba[k + 1], rgba[k + 2]];
      const chroma = Math.max(...rgb) - Math.min(...rgb);
      let score = (.19 + Math.min(2.2, Math.hypot(g.x, g.y) / 31) + chroma / 160)
        * smooth(.10, .63, edge) * smooth(1.14, 1.55, focusDistance) * rgba[k + 3] / 255;
      for (const prev of fragments) {
        const s = Math.hypot((u - prev.u) * w / base, (v - prev.v) * h / base);
        if (s < _separation) score *= .05 + .95 * smooth(.0, _separation, s);
      }
      if (!best || score > best.score) {
        best = { u, v, score, edge, release, settle, rgb, angle: Math.atan2(g.y, g.x) + Math.PI / 2 };
      }
    }
    return best;
  };
  // 分别沿发梢、衣褶和周围景物找真正的明暗边界。各出发点附近的色片会一起转向。
  const anchors = [[.28,.27],[.63,.19],[.76,.43],[.32,.50],[.65,.62],[.43,.75],[.35,.35],[.62,.41]];
  for (const [cx, cy] of anchors) {
    const root = peak(cx, cy, .21, .19, 33, .12);
    if (!root || root.score < .055) continue;
    const side = root.u > fx ? 1 : -1;
    const groupPhase = _rng() * Math.PI * 2;
    for (let j = 0; j < 11; j++) {
      const wide = j === 0, medium = j > 0 && j < 4;
      const pos = peak(root.u, root.v, .15 * base / w, .15 * base / h,
        wide ? 20 : 9, wide ? .062 : .021);
      if (!pos || pos.score < .04) continue;
      const span = wide ? .078 + .043 * _rng() : medium ? .041 + .045 * _rng() : .015 + .038 * _rng();
      const width = span * (.20 + .33 * _rng());
      const path = .18 + _rng() * .25;
      const tangentX = Math.cos(pos.angle), tangentY = Math.sin(pos.angle);
      const polarity = tangentX * side - tangentY * .25 >= 0 ? 1 : -1;
      const jitter = (_rng() - .5) * .6;
      const dx = side * (.80 + .16 * Math.cos(groupPhase)) + jitter;
      const dy = -.47 + (root.v - .46) * .82 + .20 * Math.sin(groupPhase) + jitter * .4;
      fragments.push({
        ...pos, span, width, wide, side, path, groupPhase,
        vx: dx * path, vy: dy * path, tx: tangentX * polarity, ty: tangentY * polarity,
        phase: _rng() * Math.PI * 2, depth: _rng(), spin: (_rng() - .5) * 2.5,
        duration: .264 + _rng() * .12, linger: (_rng() - .5) * .046,
        // 一部分薄片翻到画面背后，雾中的遮挡由真实的图层顺序决定。
        back: !wide && _rng() < .43
      });
    }
  }
  for (const f of fragments) {
    const close = fragments.reduce((_n,_p) => _n + Number(
      Math.hypot((f.u-_p.u)*w,(f.v-_p.v)*h)<base*.072),0);
    f.density = smooth(4,11,close);
  }
  return fragments;
}

function buildAtlas(_sampler, _fragments, _faces) {
  const { w, h, base, rgba, index, lumas } = _sampler;
  const rows = Math.max(1, Math.ceil(_fragments.length / columns));
  const atlas = surface(columns * tileW, rows * tileH), ctx = atlas.getContext("2d");
  const image = ctx.createImageData(atlas.width, atlas.height);
  const sheen = [0, 1].map(() => surface(atlas.width, atlas.height));
  const sheens = sheen.map((_c) => _c.getContext("2d").createImageData(atlas.width, atlas.height));
  const hue = dominantHue(rgba), second = dominantHue(rgba, hue);

  _fragments.forEach((_f, _n) => {
    _f.sx = (_n % columns) * tileW;
    _f.sy = Math.floor(_n / columns) * tileH;
    const cos = Math.cos(_f.angle), sin = Math.sin(_f.angle);
    const cx = _f.u * w, cy = _f.v * h;
    const span = _f.span * base, wide = _f.width * base;
    const tint = localHue(rgba, w, h, _f.u, _f.v, hue);
    _f.optics = [opticalPalette(tint, _f.phase, false), opticalPalette(tint, _f.phase, true)];
    if (_f.wide) {
      const gap = Math.abs((tint-hue+540)%360-180);
      const bounced = gap>38 ? hue : second;
      _f.reflected = [opticalPalette(bounced,_f.phase,false), opticalPalette(bounced,_f.phase,true)];
    }
    const indexAt = (_x, _y) => index(cx + cos * _x - sin * _y, cy + sin * _x + cos * _y);
    const ridge = new Float32Array(tileW), raw = new Float32Array(tileW);
    // 逐列沿原作的亮暗交界寻找局部脊线，让轮廓跟随发束和缎带的实际弯折。
    for (let x = 0; x < tileW; x++) {
      const along = ((x + .5) / tileW - .5) * span;
      let score = -1, best = 0;
      for (let n = -4; n <= 4; n++) {
        const lateral = n * .047 * wide;
        const contrast = Math.abs(lumas[indexAt(along, lateral + 1.4)] - lumas[indexAt(along, lateral - 1.4)]);
        const weighted = (2 + contrast) * (1 - Math.abs(n) * .085);
        if (weighted > score) { score = weighted; best = n * .047; }
      }
      raw[x] = best;
    }
    for (let x = 0; x < tileW; x++) {
      for (let y = -3; y <= 3; y++) ridge[x] += raw[clamp(x + y, 0, tileW - 1)] / 7;
    }
    for (let y = 0; y < tileH; y++) {
      for (let x = 0; x < tileW; x++) {
        const u = (x + .5) / tileW, v = (y + .5) / tileH;
        const cutA = .05 + .115 * (1 + Math.sin(_f.phase)) * (v - .5);
        const cutB = .947 - .12 * (1 - Math.cos(_f.phase)) * (v - .5);
        const t = (u - cutA) / (cutB - cutA);
        if (t <= 0 || t >= 1) continue;
        const taper = Math.pow(smooth(0, .11 + .44 * _f.depth, t), .45 + .30 * _f.depth)
          * Math.pow(smooth(0, .11 + .37 * (1 - _f.depth), 1 - t), .5);
        const irregular = .70 + .17 * Math.sin(t * 7.8 + _f.phase) + .13 * Math.sin(t * 13.5 - _f.phase);
        const radius = taper * irregular * .35;
        const middle = .50 + ridge[x] * .72 + Math.sin(t * 5.6 + _f.phase) * .04;
        const cross = v - middle;
        const f = 1 - smooth(radius - .103, radius + .042, Math.abs(cross));
        if (f <= .001) continue;
        const i = indexAt((u - .5) * span, (v - .5) * wide) * 4;
        const k = ((_f.sy + y) * atlas.width + _f.sx + x) * 4;
        const ink = Math.abs(lumas[i / 4] - lumas[indexAt((u - .5) * span, (middle - .5) * wide)]);
        const at = i / 4;
        const reserve = smooth(.97, 1.22, faceDistance(_faces, (at % w) / w, Math.floor(at / w) / h));
        const a = f * (.64 + .36 * Math.min(1, ink / 47)) * reserve * rgba[i + 3] / 255;
        for (let c = 0; c < 3; c++) image.data[k + c] = rgba[i + c];
        image.data[k + 3] = Math.round(255 * a);
        const rim = .16 + .80 * smooth(.38, .88, -cross / Math.max(.035, radius));
        const tone = .19 + .43 * lumas[i / 4] / 255;
        for (let theme = 0; theme < 2; theme++) {
          const bytes = sheens[theme].data;
          const { body, edge, shine } = _f.optics[theme];
          const flare = smooth(.58, .96, rim);
          for (let c = 0; c < 3; c++) {
            const colour = body[c] + (edge[c] - body[c]) * tone;
            bytes[k + c] = colour + (shine[c] - colour) * flare;
          }
          bytes[k + 3] = Math.round(255 * a * (.80 + .20 * rim));
        }
      }
    }
  });
  ctx.putImageData(image, 0, 0);
  sheen.forEach((_s, _i) => _s.getContext("2d").putImageData(sheens[_i], 0, 0));
  return { atlas, sheen };
}

export function getFragmentField(_asset) {
  const image = _asset?.image;
  if (!image?.naturalWidth) return null;
  if (cache.has(image)) return cache.get(image);
  let result = null;
  try {
    const sampler = sourceSampler(image);
    const fragments = buildFragments(_asset, sampler, randomFrom(image));
    result = { fragments, ...buildAtlas(sampler, fragments, getFaceRegions(_asset)) };
  } catch (error) {
    if (error.name !== "SecurityError") throw error;
    // 无法取样的跨域插画仍然保留主显现。
  }
  cache.set(image, result);
  return result;
}

export const flightAt = (_f, _progress, _incoming) => _incoming
  ? (_f.settle + .084 + _f.linger - _progress) / _f.duration
  : (_progress - (_f.release - .123 + _f.linger)) / _f.duration;

// 仅在当前插画的中间层上挖空。缺口与飞行纹理来自完全相同的图集，回位时逐像素对应。
export function drawFragmentHoles(_ctx, _asset, _progress, _incoming, _x, _y, _w, _h) {
  if (!(_progress > 0 && _progress < 1)) return;
  const field = getFragmentField(_asset);
  if (!field) return;
  const base = Math.min(_w, _h);
  _ctx.save();
  _ctx.globalCompositeOperation = "destination-out";
  for (const f of field.fragments) {
    const t = flightAt(f, _progress, _incoming);
    if (t <= 0) continue;
    _ctx.globalAlpha = smooth(0, .14, t) * (.77 - .22 * smooth(.46, .97, t));
    const w = f.span * base, h = f.width * base;
    _ctx.save();
    _ctx.translate(_x + _w * f.u, _y + _h * f.v);
    _ctx.rotate(f.angle);
    _ctx.drawImage(field.atlas, f.sx, f.sy, tileW, tileH, -w / 2, -h / 2, w, h);
    _ctx.restore();
  }
  _ctx.restore();
}
