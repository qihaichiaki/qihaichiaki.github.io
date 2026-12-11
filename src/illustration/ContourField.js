import { getField as getBaseField, smooth, clamp, sampleField } from "./ImageField.js";

export { smooth, clamp, sampleField };
const cache = new WeakMap();

// 归一化的短笔标明哪些内容应连在一起。笔宽以原图短边计，笔与笔之间的边界由像素决定。
const stationInk = [
  [.087, .115,.30, .152,.43, .12,.57, .105,.70],              // 左侧帽檐与和服
  [.050, .090,.68, .174,.78, .244,.86],
  [.065, .188,.17, .209,.26, .246,.35, .236,.55],            // 玩偶和乘务员
  [.060, .288,.146, .338,.18, .369,.217],
  [.071, .369,.236, .389,.35, .409,.455],                    // 中央人物的帽沿、脸和衣领
  [.092, .397,.448, .378,.628, .401,.764],
  [.045, .355,.49, .313,.619, .269,.766],
  [.043, .418,.45, .456,.407, .534,.337],
  [.044, .543,.425, .577,.51, .57,.584],                    // 举起的手与纸袋
  [.026, .367,.812, .39,.905],
  [.060, .618,.262, .618,.367, .624,.478, .601,.622],        // 两位绿发乘客
  [.040, .601,.575, .647,.706, .644,.75],
  [.056, .702,.275, .704,.374, .695,.494, .679,.61],
  [.026, .691,.354, .748,.212, .771,.152],
  [.060, .824,.325, .821,.442, .812,.56, .808,.666],         // 右侧人物与蝠翼
  [.041, .799,.599, .749,.737, .714,.846],
  [.025, .81,.697, .807,.86],
  [.023, .568,.282, .568,.182, .636,.181],                  // 车门和门上的小企鹅
  [.032, .616,.113, .618,.145]
];
const stationAir = [
  [.036, .022,.043, .122,.064], [.022, .164,.018, .233,.031],
  [.034, .261,.038, .324,.068], [.047, .390,.05, .509,.07],
  [.030, .546,.063, .573,.043], [.043, .654,.037, .732,.074],
  [.052, .795,.05, .97,.07],
  [.050, .034,.14, .05,.17], [.038, .431,.113, .51,.116, .551,.133],
  [.042, .479,.207, .505,.267], [.026, .653,.188, .686,.206],
  [.059, .847,.21, .943,.172, .958,.415],
  [.035, .896,.412, .909,.50], [.036, .462,.592, .523,.625],
  [.032, .635,.546, .648,.572], [.055, .520,.74, .514,.834, .52,.954],
  [.040, .623,.829, .669,.874], [.057, .896,.883, .964,.915]
];

// 这些是车厢反光、站台斜线和行李的投影，只留下源图中已有的环境色。
const stationWash = [
  [.038,.314,.172, .409,.126, .505,.115],
  [.026,.498,.165, .556,.148, .622,.173],
  [.052,.447,.575, .522,.628, .609,.683],
  [.041,.375,.724, .497,.694, .603,.737, .69,.753],
  [.055,.597,.832, .661,.786, .738,.810, .815,.886],
  [.038,.687,.681, .763,.688, .831,.731],
  [.034,.156,.826, .247,.853, .332,.798]
];

function stationEnvelope(_w, _h) {
  // 帽顶、伞和裙脚距画边不同。沿原画边的每一片都向内自然收尾，避免同高度截停。
  const bell = (_v, _centre, _width) => { const z = (_v - _centre) / _width; return Math.exp(-z * z); };
  const top = new Float32Array(_w), bottom = new Float32Array(_w);
  const left = new Float32Array(_h), right = new Float32Array(_h);
  for (let i = 0; i < _w; ++i) {
    const x = (i + .5) / _w;
    top[i] = .202 + .091 * bell(x,.204,.085) + .067 * bell(x,.487,.12) -
      .080 * bell(x,.615,.065) + .048 * bell(x,.781,.049);
    bottom[i] = .171 + .175 * bell(x,.126,.127) + .112 * bell(x,.318,.055) +
      .124 * bell(x,.727,.066) + .086 * bell(x,.89,.13);
  }
  for (let j = 0; j < _h; ++j) {
    const y = (j + .5) / _h;
    left[j] = .129 + .083 * bell(y,.295,.118) + .10 * bell(y,.692,.13);
    right[j] = .135 + .109 * bell(y,.577,.126) + .068 * bell(y,.865,.143);
  }
  return (_i, _j, _x, _y) => smooth(.012, top[_i], _y) * smooth(.012, bottom[_i], 1 - _y) *
    smooth(.010, left[_j], _x) * smooth(.010, right[_j], 1 - _x);
}

function paint(_distance, _w, _h, _strokes) {
  const shorter = Math.min(_w, _h);
  for (const stroke of _strokes) {
    const rad = stroke[0] * shorter;
    for (let p = 1; p + 3 < stroke.length; p += 2) {
      const ax = stroke[p] * _w, ay = stroke[p + 1] * _h;
      const bx = stroke[p + 2] * _w, by = stroke[p + 3] * _h;
      const dx = bx - ax, dy = by - ay, den = dx * dx + dy * dy || 1;
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - rad));
      const y1 = Math.min(_h, Math.ceil(Math.max(ay, by) + rad));
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - rad));
      const x1 = Math.min(_w, Math.ceil(Math.max(ax, bx) + rad));
      for (let j = y0; j < y1; ++j) for (let i = x0; i < x1; ++i) {
        const x = i + .5 - ax, y = j + .5 - ay;
        const t = clamp((x * dx + y * dy) / den);
        if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= rad * rad) _distance[j * _w + i] = 0;
      }
    }
  }
}

function portraitSeeds(_field) {
  const { fx, fy, width, height } = _field;
  const s = Math.min(width, height);
  const mk = (_radius, ..._xy) => [_radius, ..._xy.map((_d, _i) =>
    _i % 2 ? fy + _d * s / height : fx + _d * s / width)];
  // 从视线穿过发冠、脸颊和肩颈。只给核心下笔，让披发、衣袖和帽子的末梢沿实际色块保留。
  return {
    ink: [mk(.096,-.085,.013, .085,.004), mk(.105,0,-.18, .014,.19),
      mk(.071,-.074,.16, -.15,.32), mk(.069,.072,.15, .164,.32),
      mk(.067,-.13,.34, .005,.43, .125,.37)],
    air: [mk(.045,-.42,-.31, -.355,-.34), mk(.045,.335,-.35, .438,-.29),
      mk(.025,-.46,.04, -.47,.17), mk(.025,.48,.037, .46,.15)]
  };
}

function landscapeSeeds(_field) {
  const { width: w, height: h, light, rgba, fx, fy } = _field;
  const ink = [[.083, fx, fy - .045, fx, fy + .11]];
  // 未标注的横图也保留两侧内容：在画面的不同横向位置选取连续的中景色块。
  for (const u of [.17, .34, .52, .69, .83]) {
    let score = -1, bestX = u, bestY = .49;
    for (let y = Math.max(2, Math.floor(.24 * h)); y < Math.min(h - 2, .75 * h); y += 2) {
      for (let x = Math.max(2, Math.floor((u - .065) * w)); x < Math.min(w - 2, (u + .065) * w); x += 2) {
        const i = y * w + x, a = i * 4;
        const colour = Math.max(rgba[a], rgba[a + 1], rgba[a + 2]) - Math.min(rgba[a], rgba[a + 1], rgba[a + 2]);
        const structure = Math.abs(light[i - 2] - light[i + 2]) + Math.abs(light[i - w] - light[i + w]);
        const merit = (.25 + Math.min(.7, structure) + colour / 315) * (1 - Math.abs(y / h - .47));
        if (merit > score) { score = merit; bestX = x / w; bestY = y / h; }
      }
    }
    ink.push([.045, bestX, bestY - .024, bestX + .012, bestY + .043]);
  }
  return { ink, air: [[.036, .08,.08, .86,.075], [.035, .09,.93, .92,.94]] };
}

// 宽、窄两个半影尺度只在低分辨率轮廓上计算。脸上的线稿仍从原图取样。
function soften(_source, _w, _h, _step = 1) {
  const tmp = new Float32Array(_source.length), result = new Float32Array(_source.length);
  for (let y = 0, i = 0; y < _h; ++y) for (let x = 0; x < _w; ++x, ++i) {
    const row = y * _w;
    tmp[i] = (_source[row + Math.max(0, x - 2 * _step)] + 4 * _source[row + Math.max(0, x - _step)] +
      6 * _source[i] + 4 * _source[row + Math.min(_w - 1, x + _step)] + _source[row + Math.min(_w - 1, x + 2 * _step)]) / 16;
  }
  for (let y = 0, i = 0; y < _h; ++y) for (let x = 0; x < _w; ++x, ++i) {
    result[i] = (tmp[Math.max(0, y - 2 * _step) * _w + x] + 4 * tmp[Math.max(0, y - _step) * _w + x] +
      6 * tmp[i] + 4 * tmp[Math.min(_h - 1, y + _step) * _w + x] + tmp[Math.min(_h - 1, y + 2 * _step) * _w + x]) / 16;
  }
  return result;
}

function segment(_base, _station) {
  const { width: w, height: h, rgba, edge: previous } = _base, n = w * h;
  const short = Math.min(w, h), fg = new Float32Array(n).fill(1e5), bg = new Float32Array(n).fill(1e5);
  const guide = _station ? {ink: stationInk, air: stationAir} : w / h > 1.27 ? landscapeSeeds(_base) : portraitSeeds(_base);
  paint(fg, w, h, guide.ink); paint(bg, w, h, guide.air);
  for (let x = 0; x < w; ++x) { bg[x] = 0; bg[(h - 1) * w + x] = 0; }
  for (let y = 0; y < h; ++y) { bg[y * w] = 0; bg[(y + 1) * w - 1] = 0; }

  // 相邻像素的亮度与色相落差共同决定穿越代价，相近色的发丝和衣片因此能越出原来的椭圆。
  const right = new Float32Array(n), down = new Float32Array(n);
  const cost = (_i, _j) => {
    const a = _i * 4, b = _j * 4;
    const dr = rgba[a] - rgba[b], dg = rgba[a + 1] - rgba[b + 1], db = rgba[a + 2] - rgba[b + 2];
    const jump = Math.sqrt(.24 * dr * dr + .57 * dg * dg + .19 * db * db);
    return .74 + 9.4 * smooth(3, 65, jump) + .036 * jump;
  };
  for (let y = 0, k = 0; y < h; ++y) for (let x = 0; x < w; ++x, ++k) {
    if (x + 1 < w) right[k] = cost(k, k + 1);
    if (y + 1 < h) down[k] = cost(k, k + w);
  }
  for (const d of [fg, bg]) {
    for (const [sx, sy] of [[1,1],[-1,-1],[-1,1],[1,-1],[1,1],[-1,-1]]) {
      for (let y = sy > 0 ? 0 : h - 1; y >= 0 && y < h; y += sy) {
        const vert = y - sy >= 0 && y - sy < h;
        for (let x = sx > 0 ? 0 : w - 1; x >= 0 && x < w; x += sx) {
          const i = y * w + x;
          if (x - sx >= 0 && x - sx < w) d[i] = Math.min(d[i], d[i - sx] + right[sx > 0 ? i - 1 : i]);
          if (vert) d[i] = Math.min(d[i], d[i - sy * w] + down[sy > 0 ? i - w : i]);
        }
      }
    }
  }
  const subject = new Float32Array(n), edge = new Float32Array(n), boundary = new Float32Array(n);
  for (let i = 0; i < n; ++i) {
    subject[i] = smooth(_station ? -.10 : -.17, _station ? .20 : .31, (bg[i] - fg[i]) / short);
  }
  const soft = soften(subject, w, h), veil = soften(soft, w, h, 2);
  let wash;
  const margin = _station ? stationEnvelope(w, h) : null;
  if (_station) {
    const strokes = new Float32Array(n).fill(1);
    paint(strokes, w, h, stationWash);
    for (let i = 0; i < n; ++i) strokes[i] = 1 - strokes[i];
    wash = soften(soften(strokes, w, h, 2), w, h, 2);
  }
  for (let y = 0, i = 0; y < h; ++y) for (let x = 0; x < w; ++x, ++i) {
    const px = (x + .5) / w, py = (y + .5) / h;
    const safe = Math.min(px, 1 - px, py, 1 - py);
    const guard = smooth(0, 1.3, Math.min(x, y, w - 1 - x, h - 1 - y));
    const envelope = guard * (_station ? margin(x, y, px, py) : smooth(.012, .14, safe));
    const peripheral = _station ? 1 - smooth(.10, .32, safe) : 0;
    const ownership = (.32 * subject[i] + .49 * soft[i] + .19 * veil[i]) * (1 - .16 * peripheral);
    subject[i] *= rgba[i * 4 + 3] / 255;
    // 背景仍留下少量上下文。场景中衣摆下的地面、帽顶间的天空能独立透气。
    const air = _station ? .19 * previous[i] + .38 * wash[i] * (.77 + .23 * _base.grain[i]) : .35 * previous[i];
    // 原画本身的半透明像素已由 drawImage 合成，不在遮罩上重复乘一遍 alpha。
    edge[i] = clamp((air + (1 - air) * ownership) * envelope) * smooth(0, 8, rgba[i * 4 + 3]);
  }
  for (let y = 0, i = 0; y < h; ++y) for (let x = 0; x < w; ++x, ++i) {
    const dx = edge[i + Math.min(1, w - 1 - x)] - edge[i - Math.min(1, x)];
    const dy = edge[i + w * Math.min(1, h - 1 - y)] - edge[i - w * Math.min(1, y)];
    boundary[i] = clamp(Math.hypot(dx, dy) * 1.6 + 2 * edge[i] * (1 - edge[i]));
  }
  return { edge, subject, boundary };
}

export function getField(_asset) {
  const base = getBaseField(_asset);
  const field = cache.get(base);
  if (field) return field;
  const station = _asset.file === "Station" || (_asset.image.src || "").endsWith("/1783535286062.png");
  const result = { ...base, ...segment(base, station) };
  cache.set(base, result);
  return result;
}
