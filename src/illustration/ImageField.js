// 雾层和纹理碎片共用这一份画片坐标、轮廓及复焦时刻。
const fields = new WeakMap();
export const clamp = (_t) => Math.max(0, Math.min(1, _t));
export const smooth = (_a, _b, _x) => {
  const t = clamp((_x - _a) / (_b - _a));
  return t * t * (3 - 2 * t);
};

const sampleImage = (_image, _width, _height, _blur = 0) => {
  const canvas = document.createElement("canvas");
  canvas.width = _width;
  canvas.height = _height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (_blur) ctx.filter = `blur(${_blur}px)`;
  ctx.drawImage(_image, 0, 0, _width, _height);
  return { canvas, rgba: ctx.getImageData(0, 0, _width, _height).data };
};

const luma = (_rgb, _i) => (_rgb[_i * 4] * .22 + _rgb[_i * 4 + 1] * .66 + _rgb[_i * 4 + 2] * .12) / 255;

// 在低分辨率网格上沿八方向松弛距离。与明亮衣纹相切的路径传播得更快。
const travelTime = (_width, _height, _fine, _coarse, _focus) => {
  const n = _width * _height;
  const axisX = new Float32Array(n), axisY = new Float32Array(n);
  const diagA = new Float32Array(n), diagB = new Float32Array(n);
  const travel = new Float32Array(n).fill(1000);
  const scaleX = 1.32 / _width, scaleY = 1.47 / _height;
  const diagonal = Math.hypot(scaleX, scaleY);
  for (let y = 0, i = 0; y < _height; ++y) {
    for (let x = 0; x < _width; ++x, ++i) {
      const gx = luma(_coarse, y * _width + Math.min(_width - 1, x + 2)) -
        luma(_coarse, y * _width + Math.max(0, x - 2));
      const gy = luma(_coarse, Math.min(_height - 1, y + 2) * _width + x) -
        luma(_coarse, Math.max(0, y - 2) * _width + x);
      const light = luma(_fine, i);
      const edge = Math.min(.85, Math.hypot(gx, gy) * 4);
      const delta = Math.hypot(gx, gy) || 1;
      const tx = -gy / delta, ty = gx / delta;
      const speed = .82 + .27 * light + .16 * clamp((light - luma(_coarse, i)) * 4);
      axisX[i] = scaleX / (speed + edge * Math.abs(tx));
      axisY[i] = scaleY / (speed + edge * Math.abs(ty));
      diagA[i] = diagonal / (speed + edge * Math.abs(tx + ty) * .7071);
      diagB[i] = diagonal / (speed + edge * Math.abs(tx - ty) * .7071);
    }
  }
  const fx = Math.min(_width - 1, Math.floor(clamp(_focus[0]) * _width));
  const fy = Math.min(_height - 1, Math.floor(clamp(_focus[1]) * _height));
  travel[fy * _width + fx] = 0;
  // 正反、左右对角交替，使横幅的光路也能绕过较暗的色块。
  for (const [sx, sy] of [[1, 1], [-1, -1], [-1, 1], [1, -1]]) {
    for (let y = sy > 0 ? 0 : _height - 1; y >= 0 && y < _height; y += sy) {
      for (let x = sx > 0 ? 0 : _width - 1; x >= 0 && x < _width; x += sx) {
        const i = y * _width + x;
        const h = x - sx >= 0 && x - sx < _width;
        const v = y - sy >= 0 && y - sy < _height;
        if (h) travel[i] = Math.min(travel[i], travel[i - sx] + axisX[i]);
        if (v) travel[i] = Math.min(travel[i], travel[i - sy * _width] + axisY[i]);
        if (h && v) travel[i] = Math.min(travel[i], travel[i - sx - sy * _width] + (sx === sy ? diagA[i] : diagB[i]));
      }
    }
  }
  return travel;
};

export function getField(_asset) {
  const cached = fields.get(_asset.image);
  const [fx, fy] = _asset.focus;
  if (cached && cached.fx === fx && cached.fy === fy) return cached;
  const scale = 132 / Math.max(_asset.image.naturalWidth, _asset.image.naturalHeight);
  const width = Math.max(8, Math.round(_asset.image.naturalWidth * scale));
  const height = Math.max(8, Math.round(_asset.image.naturalHeight * scale));
  const fine = sampleImage(_asset.image, width, height);
  const { rgba: coarse } = sampleImage(fine.canvas, width, height, 2.1);
  const result = { width, height, fx, fy, rgba: fine.rgba };
  for (const key of ["flow", "edge", "release", "settle", "light", "grain"]) result[key] = new Float32Array(width * height);
  const travel = travelTime(width, height, fine.rgba, coarse, _asset.focus);
  for (let j = 0, k = 0; j < height; ++j) {
    const y = (j + .5) / height;
    for (let i = 0; i < width; ++i, ++k) {
      const x = (i + .5) / width, dx = x - fx, dy = y - fy;
      const light = luma(fine.rgba, k), broad = luma(coarse, k);
      const grain = clamp(.50 + (light - broad) * 2.5);
      const bend = Math.sin(4.8 * x + 8.0 * y) + .58 * Math.sin(12 * x - 6.3 * y);
      const body = smooth(.02, .31, Math.hypot(dx, dy));
      const flow = clamp(travel[k] * 1.13 + body * (.044 * bend + .048 * Math.sin(5.4 * x - 13 * y) -
        .075 * (grain - .5) - .045 * (broad - .5)));
      const ex = (x - (.505 + (fx - .5) * .15)) / .504;
      const ey = (y - (.51 + (fy - .5) * .13)) / .516;
      const nearFace = 1 - smooth(.55, 1.35, Math.hypot(dx / .24, dy / .175));
      const contour = Math.hypot(ex + .09 * ey, ey) + .052 * bend +
        .038 * Math.sin(14 * x + 4.7 * y) - .11 * (grain - .5) - .09 * nearFace;
      // 先消融至近乎透明，再抵达源图边缘。连续的一阶导数使高明度横图也不会露出裁口。
      const border = Math.min(x / .18, (1 - x) / .185, y / .175, (1 - y) / .185);
      const margin = smooth(.035, 1, border);
      result.edge[k] = (1 - smooth(.42, 1.06, contour)) * margin;
      result.flow[k] = flow;
      result.release[k] = .266 - .112 * flow + .014 * (grain - .5);
      result.settle[k] = .255 + .58 * flow - .018 * nearFace;
      result.light[k] = light;
      result.grain[k] = grain;
    }
  }
  fields.set(_asset.image, result);
  return result;
}

export function sampleField(_field, _u, _v) {
  const x = Math.min(_field.width - 1, Math.floor(clamp(_u) * _field.width));
  const y = Math.min(_field.height - 1, Math.floor(clamp(_v) * _field.height));
  const i = y * _field.width + x;
  return { edge: _field.edge[i], flow: _field.flow[i], release: _field.release[i], settle: _field.settle[i] };
}
