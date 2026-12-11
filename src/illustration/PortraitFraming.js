// 只在图像或构图档发生变化时裁一次。清晰画片、雾、纹理碎片、微光共用这个像素源。
const cache = new WeakMap();
const guesses = new WeakMap();
const clamp = (_x, _lo = 0, _hi = 1) => Math.max(_lo, Math.min(_hi, _x));
const point = (_p) => Array.isArray(_p) && Number.isFinite(_p[0]) && Number.isFinite(_p[1]);
const ramp = (_a, _b, _v) => {
  const t = clamp((_v - _a) / (_b - _a));
  return t * t * (3 - 2 * t);
};

// 新画没有焦点标注时，只估计上半幅的视觉重心。低对比、非人物风景会退回较宽松的构图。
function estimateFocus(_image) {
  if (guesses.has(_image)) return guesses.get(_image);
  const aspect = _image.naturalWidth / _image.naturalHeight;
  const fallback = [.5, aspect > 1.22 ? .46 : .38];
  const tiny = document.createElement("canvas");
  tiny.width = 66;
  tiny.height = Math.round(clamp(66 / aspect, 36, 106));
  let focus = fallback;
  try {
    const ctx = tiny.getContext("2d", { willReadFrequently: true });
    const w = tiny.width, h = tiny.height;
    ctx.drawImage(_image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const sum = new Float32Array((w + 1) * (h + 1));
    const luma = (_i) => .22 * pixels[_i] + .66 * pixels[_i + 1] + .12 * pixels[_i + 2];
    for (let j = 1; j < h - 1; ++j) {
      let row = 0;
      for (let i = 0; i < w; ++i) {
        const at = (j * w + i) * 4, r = pixels[at], g = pixels[at + 1], b = pixels[at + 2];
        const line = Math.min(1, (Math.abs(luma(at - 4 * w) - luma(at + 4 * w)) +
          Math.abs(luma(at - (i > 0 ? 4 : 0)) - luma(at + (i < w - 1 ? 4 : 0)))) / 85);
        const warmth = ramp(-11, 15, r - g) * (1 - ramp(46, 87, r - g)) *
          (1 - ramp(36, 75, Math.abs(g - b))) * ramp(85, 165, r);
        row += (.26 * line + warmth * (.68 + .45 * line)) * pixels[at + 3] / 255;
        sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + row;
      }
    }
    const dx = Math.max(3, Math.round(w * .075)), dy = Math.max(3, Math.round(Math.min(w, h) * .085));
    let best = 0, candidate = fallback;
    for (let j = Math.ceil(h * .18); j <= h * .58; j += 2) {
      for (let i = Math.ceil(w * .21); i <= w * .79; i += 2) {
        const x1 = i - dx, x2 = i + dx, y1 = j - dy, y2 = j + dy;
        const avg = (sum[y2 * (w + 1) + x2] - sum[y1 * (w + 1) + x2] -
          sum[y2 * (w + 1) + x1] + sum[y1 * (w + 1) + x1]) / (4 * dx * dy);
        const x = i / w, y = j / h;
        const prior = Math.exp(-2.5 * (x - .5) ** 2 - 4.8 * (y - fallback[1]) ** 2);
        const score = avg * prior;
        if (score > best) { best = score; candidate = [x, y - .018]; }
      }
    }
    const weight = .76 * ramp(.24, .65, best);
    focus = fallback.map((_v, _i) => _v + weight * (candidate[_i] - _v));
  } catch (_error) {
    if (_error.name !== "SecurityError") throw _error;
  }
  guesses.set(_image, focus);
  return focus;
}

function chooseRect(_asset, _stage, _focus) {
  const image = _asset.image, w = image.naturalWidth, h = image.naturalHeight, aspect = w / h;
  const group = (_asset.faces?.length || 0) > 1;
  // 横幅和多人构图保留所有源像素，横向气势由舞台宽度与自然渐隐负责。
  if (aspect >= 1.27 || group) return [0, 0, w, h];
  const portrait = 1 - ramp(.86, 1.22, aspect);
  // 窄长全身像选取头肩至上身，让它在正式首页的舞台上有接近初代的视觉分量。
  const target = clamp(.94 * _stage + .07, .77, 1.04);
  const requestedAspect = aspect + (Math.max(aspect, target) - aspect) * portrait;
  const cropW = clamp(.97 - .034 * portrait + .022 * ramp(.72, .94, aspect), .92, 1);
  // 人物已放大后，给发饰和手中物件留出第二层取景余量。
  const minimumHeight = .535 + .15 * ramp(.45, .74, aspect);
  const cropH = clamp(cropW * aspect / requestedAspect, minimumHeight, .98);
  const [fx, fy] = _focus;
  const anchorX = .5 + .18 * (fx - .5);
  const anchorY = .36 + .033 * portrait + .050 * clamp((fy - .34) * 2.5, -1, 1);
  const left = clamp(fx - anchorX * cropW, 0, 1 - cropW);
  const top = clamp(fy - anchorY * cropH, 0, 1 - cropH);
  const x0 = Math.round(left * w), y0 = Math.round(top * h);
  const x1 = Math.round((left + cropW) * w), y1 = Math.round((top + cropH) * h);
  return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)];
}

function projectFaces(_faces, _project, _sx, _sy) {
  return _faces.map(_f => {
    const [u, v, rx, ry] = Array.isArray(_f) ? _f : [_f.u, _f.v, _f.rx, _f.ry];
    const [x, y] = _project([u, v]);
    return { ...(Array.isArray(_f) ? {} : _f), u: x, v: y, rx: rx * _sx, ry: ry * _sy };
  }).filter(_f => _f.rx > 0 && _f.ry > 0 && _f.u + _f.rx > 0 && _f.u - _f.rx < 1 &&
    _f.v + _f.ry > 0 && _f.v - _f.ry < 1);
}

/** viewportAspect 是插画舞台的宽高比。可选 focus、lights 及 faces 均使用原图的归一坐标。 */
export function frameAsset(_rawAsset, _viewportAspect) {
  const raw = _rawAsset.image, w = raw.naturalWidth, h = raw.naturalHeight;
  if (!w || !h) throw new TypeError("frameAsset requires a decoded image");
  // 细小的 resize 不触发重采样；横竖屏变化仍会重新构图。每幅图最多保留两种裁切。
  const bucket = Math.round(clamp(Number.isFinite(_viewportAspect) ? _viewportAspect : .95, .52, 1.8) * 24);
  let entries = cache.get(_rawAsset);
  if (entries?.has(bucket)) return entries.get(bucket);
  if (!entries) { entries = new Map(); cache.set(_rawAsset, entries); }
  const sourceFocus = point(_rawAsset.focus) ? _rawAsset.focus.map(_v => clamp(_v)) : estimateFocus(raw);
  const [x, y, rw, rh] = chooseRect(_rawAsset, bucket / 24, sourceFocus);
  const scale = Math.min(1, 1480 / Math.max(rw, rh));
  let image = raw;
  if (x || y || rw !== w || rh !== h || scale < 1) {
    image = document.createElement("canvas");
    image.width = Math.max(1, Math.round(rw * scale));
    image.height = Math.max(1, Math.round(rh * scale));
    const ctx = image.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(raw, x, y, rw, rh, 0, 0, image.width, image.height);
    // V2 只要求可绘制像素、源尺寸和标识。直接共用画布可免去 JPEG 重编码、解码及失真。
    Object.defineProperties(image, {
      naturalWidth: { value: image.width }, naturalHeight: { value: image.height },
      src: { value: raw.currentSrc || raw.src || "" }
    });
  }
  const project = ([_u, _v]) => [(_u * w - x) / rw, (_v * h - y) / rh];
  const framed = { ..._rawAsset, image, focus: project(sourceFocus),
    framing: { sourceSize: [w, h], cropPixels: [x, y, rw, rh], focusInSource: sourceFocus } };
  if (_rawAsset.lights) framed.lights = _rawAsset.lights.filter(point).map(_p => [...project(_p), ..._p.slice(2)])
    .filter(_p => _p[0] >= 0 && _p[0] <= 1 && _p[1] >= 0 && _p[1] <= 1);
  if (_rawAsset.faces) framed.faces = projectFaces(_rawAsset.faces, project, w / rw, h / rh);
  entries.set(bucket, framed);
  if (entries.size > 2) entries.delete(entries.keys().next().value);
  return framed;
}
