import { clamp, smooth, getField } from "./Field.js";
import { prepareFormation, drawFormation } from "./Formation.js";
import { drawColourWash } from "./ColourWash.js";

const surface = (_w, _h) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(_w));
  canvas.height = Math.max(1, Math.round(_h));
  return { canvas, ctx: canvas.getContext("2d") };
};

const mask = (_field) => {
  const layer = surface(_field.width, _field.height);
  const pixels = layer.ctx.createImageData(_field.width, _field.height);
  pixels.data.fill(255);
  return { ...layer, pixels };
};

// 取外围数个小区域的加权平均色，并在源图之外计算散射，雾光不受图片矩形裁切。
const makeSpill = (_field, _w, _h, _stageW, _stageH) => {
  const sw = Math.max(8, Math.round(124 * _stageW / Math.max(_stageW, _stageH)));
  const sh = Math.max(8, Math.round(124 * _stageH / Math.max(_stageW, _stageH)));
  const output = [surface(sw, sh), surface(sw, sh)];
  const pixels = output.map(_layer => _layer.ctx.createImageData(sw, sh));
  const width = _field.width, height = _field.height, rgb = _field.rgba;
  const stops = [[.23,.26,.33,.24], [.46,.13,.32,.26], [.74,.27,.31,.25],
    [.84,.52,.29,.33], [.70,.76,.35,.26], [.41,.83,.40,.24], [.17,.62,.28,.31]];
  const samples = stops.map(([_u, _v, _rx, _ry]) => {
    const color = [0, 0, 0];
    let sum = 0;
    for (let j = -3; j <= 3; ++j) for (let i = -3; i <= 3; ++i) {
      const x = Math.round(width * (_u + i * .021)), y = Math.round(height * (_v + j * .022));
      const at = y * width + x;
      const weight = (.25 + _field.light[at] * .75) * (.10 + .90 * _field.edge[at]);
      for (let c = 0; c < 3; ++c) color[c] += rgb[at * 4 + c] * weight;
      sum += weight;
    }
    // 高斯权重可沿两个轴分离预计算，主题切换和每帧绘制都不重新取样。
    const wx = Float32Array.from({ length: sw }, (_unused, _i) => {
      const u = (((_i + .5) / sw - .5) * _stageW / _w + .5 - _u) / _rx;
      return Math.exp(-1.52 * u * u);
    });
    const wy = Float32Array.from({ length: sh }, (_unused, _i) => {
      const v = (((_i + .5) / sh - .5) * _stageH / _h + .5 - _v) / _ry;
      return Math.exp(-1.52 * v * v);
    });
    return { wx, wy, rgb: color.map(_v => _v / sum) };
  });
  for (let j = 0, k = 0; j < sh; ++j) {
    const sy = (j + .5) / sh;
    for (let i = 0; i < sw; ++i, ++k) {
      const sx = (i + .5) / sw;
      let weight = 0, r = 0, g = 0, b = 0;
      for (const sample of samples) {
        const w = sample.wx[i] * sample.wy[j];
        weight += w;
        r += w * sample.rgb[0]; g += w * sample.rgb[1]; b += w * sample.rgb[2];
      }
      // 舞台的最外圈也自然归零，横画上下留白和竖画左右留白都能承接原画色光。
      const border = Math.min(sx / .185, (1 - sx) / .185, sy / .18, (1 - sy) / .18);
      const round = 1 - smooth(.71, 1.1, Math.hypot((sx - .5) * 1.94, (sy - .5) * 1.98));
      const alpha = Math.min(1, weight * .70) * smooth(.03, 1, border) * round;
      if (alpha <= 1 / 255) continue;
      r /= weight; g /= weight; b /= weight;
      const luma = r * .22 + g * .66 + b * .12;
      for (let theme = 0; theme < 2; ++theme) {
        const data = pixels[theme].data, saturation = theme ? 1.31 : 1.2;
        data[k * 4] = luma + (r - luma) * saturation;
        data[k * 4 + 1] = luma + (g - luma) * saturation;
        data[k * 4 + 2] = luma + (b - luma) * saturation;
        data[k * 4 + 3] = Math.round(255 * alpha * (theme ? .26 : .23));
      }
    }
  }
  output.forEach((_layer, _i) => _layer.ctx.putImageData(pixels[_i], 0, 0));
  return output;
};

const soften = (_image, _w, _h, _blur, _saturation) => {
  const factor = Math.min(1, 440 / Math.max(_w, _h));
  const layer = surface(_w * factor, _h * factor);
  const radius = Math.max(1, Math.max(layer.canvas.width, layer.canvas.height) * _blur);
  layer.ctx.filter = `blur(${radius}px) saturate(${_saturation})`;
  layer.ctx.drawImage(_image, 0, 0, layer.canvas.width, layer.canvas.height);
  return layer;
};

const createPlate = (_asset, _w, _h, _stageW, _stageH) => {
  const sharp = surface(_w, _h), stable = surface(_w, _h);
  sharp.ctx.imageSmoothingQuality = "high";
  sharp.ctx.drawImage(_asset.image, 0, 0, _w, _h);
  const field = getField(_asset);
  const coverage = mask(field);
  for (let i = 0; i < field.edge.length; ++i) coverage.pixels.data[i * 4 + 3] = Math.round(255 * field.edge[i]);
  coverage.ctx.putImageData(coverage.pixels, 0, 0);
  stable.ctx.drawImage(sharp.canvas, 0, 0);
  stable.ctx.globalCompositeOperation = "destination-in";
  stable.ctx.drawImage(coverage.canvas, 0, 0, _w, _h);
  return {
    asset: _asset, width: _w, height: _h, field, stable, sharp, coverage, formation: null,
    soft: soften(sharp.canvas, _w, _h, .041, .82),
    mid: soften(sharp.canvas, _w, _h, .009, .96),
    middleMask: mask(field), focus: mask(field), spill: makeSpill(field, _w, _h, _stageW, _stageH)
  };
};

const setMasks = (_plate, _t, _incoming) => {
  const { field, coverage, middleMask, focus } = _plate;
  const alpha = coverage.pixels.data, middle = middleMask.pixels.data, clear = focus.pixels.data;
  for (let k = 0; k < field.flow.length; ++k) {
    let opacity, grain, detail;
    const flow = field.flow[k], parcel = _plate.formation;
    const owned = parcel.ownership[k];
    if (_incoming) {
      // 未归位的笔触只在底纸上留下散射色。纹理片先到达，底图再在同坐标接住它。
      const hand = smooth(parcel.arrival[k], parcel.arrival[k] + .045, _t);
      const outside = smooth(.47 + .245 * flow, .64 + .255 * flow, _t);
      const recovered = owned * hand + (1 - owned) * outside;
      const vapor = smooth(.115 + .170 * flow, .34 + .19 * flow, _t);
      opacity = vapor * (.30 + .70 * recovered);
      grain = (.07 + .93 * recovered) * smooth(.25, .54, _t);
      detail = recovered;
    } else {
      const hand = 1 - smooth(parcel.release[k] - .045, parcel.release[k], _t);
      const centre = 1 - flow;
      const left = 1 - smooth(.052 + .045 * centre, .185 + .086 * centre, _t);
      const retained = (1-owned) * left + owned * hand;
      const mist = 1 - smooth(.105 + .053 * centre, .29 + .051 * centre, _t);
      opacity = .74 * retained + .26 * mist;
      grain = Math.max(retained, mist * .19);
      detail = retained;
    }
    const i = k * 4 + 3;
    alpha[i] = Math.round(255 * field.edge[k] * opacity);
    middle[i] = Math.round(255 * grain);
    clear[i] = Math.round(255 * detail);
  }
  for (const layer of [coverage, middleMask, focus]) layer.ctx.putImageData(layer.pixels, 0, 0);
};

export class Reveal {
  constructor(_canvas, _pigmentCanvas) {
    this.m_drawFormation = drawFormation;
    this.m_pigment = _pigmentCanvas;
    this.m_brush = _pigmentCanvas.getContext("2d");
    this.m_canvas = _canvas;
    this.m_ctx = _canvas.getContext("2d");
    this.m_plates = new Map();
    this.m_mix = surface(1, 1);
    this.m_detail = surface(1, 1);
  }

  syncSize() {
    const canvas = this.m_canvas, cssW = canvas.clientWidth || 1, cssH = canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75, 1350 / Math.max(cssW, cssH));
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w; canvas.height = h;
    this.m_pigment.width = w; this.m_pigment.height = h;
    this.m_plates.clear();
  }

  prepare(_asset, _moving = true) {
    this.syncSize();
    const image = _asset?.image;
    if (!image?.naturalWidth || !image.naturalHeight) return null;
    let plate = this.m_plates.get(image);
    if (!plate || plate.field.fx !== _asset.focus[0] || plate.field.fy !== _asset.focus[1]) {
      const w = this.m_canvas.width, h = this.m_canvas.height;
      const fit = Math.min(w / image.naturalWidth, h / image.naturalHeight);
      plate = createPlate(_asset, Math.max(1, Math.round(image.naturalWidth * fit)), Math.max(1, Math.round(image.naturalHeight * fit)), w, h);
    }
    if (_moving && !plate.formation) plate.formation = prepareFormation(_asset);
    this.m_plates.delete(image);
    this.m_plates.set(image, plate);
    if (this.m_plates.size > 3) this.m_plates.delete(this.m_plates.keys().next().value);
    return plate;
  }

  drawPlate(_plate, _t, _incoming, _dark) {
    const { width: w, height: h, stable, soft, mid, sharp, coverage, middleMask, focus } = _plate;
    const ctx = this.m_ctx;
    const x = Math.round((this.m_canvas.width - w) * .5), y = Math.round((this.m_canvas.height - h) * .5);
    ctx.globalAlpha = _dark ? .935 : .975;
    if ((_incoming && _t >= .98) || (!_incoming && _t === 0)) {
      ctx.drawImage(stable.canvas, x, y);
      return;
    }
    if ((!_incoming && _t >= .47) || (_incoming && _t === 0)) return;
    setMasks(_plate, _t, _incoming);
    const mix = this.m_mix, detail = this.m_detail;
    for (const layer of [mix, detail]) {
      if (w > layer.canvas.width) layer.canvas.width = w;
      if (h > layer.canvas.height) layer.canvas.height = h;
      layer.ctx.globalCompositeOperation = "source-over";
      layer.ctx.clearRect(0, 0, w, h);
    }
    for (const [texture, gate] of [[mid, middleMask], [sharp, focus]]) {
      detail.ctx.globalCompositeOperation = "source-over";
      detail.ctx.clearRect(0, 0, w, h);
      detail.ctx.drawImage(texture.canvas, 0, 0, w, h);
      detail.ctx.globalCompositeOperation = "destination-in";
      detail.ctx.drawImage(gate.canvas, 0, 0, w, h);
      mix.ctx.drawImage(detail.canvas, 0, 0, w, h, 0, 0, w, h);
    }
    // 雾底、半清晰的颜料和局部原图按同一处笔触的归位时刻交接。

    mix.ctx.globalCompositeOperation = "destination-over";
    mix.ctx.drawImage(soft.canvas, 0, 0, w, h);
    mix.ctx.globalCompositeOperation = "destination-in";
    mix.ctx.drawImage(coverage.canvas, 0, 0, w, h);
    ctx.drawImage(mix.canvas, 0, 0, w, h, x, y, w, h);
  }

  render({ from: _from, to: _to, progress: _progress, dark: _dark }) {
    this.syncSize();
    const w = this.m_canvas.width, h = this.m_canvas.height, t = clamp(_progress);
    const ctx = this.m_ctx;
    ctx.clearRect(0, 0, w, h);
    this.m_brush.clearRect(0, 0, w, h);
    const moving = !!_to && t > 0 && t < 1;
    const from = _from && t < .61 ? this.prepare(_from, moving) : null;
    const to = _to && t > 0 ? this.prepare(_to, moving) : null;
    if (from) {
      ctx.globalAlpha = 1 - smooth(.075, .61, t);
      ctx.drawImage(from.spill[Number(!!_dark)].canvas, 0, 0, w, h);
    }
    if (to) {
      ctx.globalAlpha = smooth(.06, .72, t);
      ctx.drawImage(to.spill[Number(!!_dark)].canvas, 0, 0, w, h);
    }
    drawColourWash(ctx, from, to, t, _dark);
    if (from) this.drawPlate(from, t, false, _dark);
    if (to) this.drawPlate(to, t, true, _dark);
    if (_to && t > 0 && t < 1) {
      for (const [plate, incoming] of [[from, false], [to, true]]) {
        if (!plate) continue;
        const box = { x: Math.round((w - plate.width) / 2), y: Math.round((h - plate.height) / 2), w: plate.width, h: plate.height };
        this.m_brush.save();
        this.m_brush.globalAlpha = _dark ? .935 : .975;
        this.m_drawFormation(this.m_brush, plate.asset, t, incoming, box, _dark);
        this.m_brush.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
}
