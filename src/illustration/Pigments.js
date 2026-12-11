import { getFragmentField, getFaceRegions, faceDistance, flightAt, columns, tileW, tileH, clamp, smooth } from "./FragmentField.js";
import { prepareFacets, facetWidth, facetHeight } from "./Mica.js";

const glowSize = 30;
function prepareGlows(_field, _dark) {
  const atlas = document.createElement("canvas");
  atlas.width = columns * glowSize;
  atlas.height = Math.max(1, Math.ceil(_field.fragments.length / columns)) * glowSize;
  const ctx = atlas.getContext("2d");
  const sparks = document.createElement("canvas");
  sparks.width = atlas.width;
  sparks.height = atlas.height;
  const light = sparks.getContext("2d");
  _field.fragments.forEach((_p, _n) => {
    const palette = _p.optics[_dark ? 1 : 0];
    const color = palette.body.join(","), core = palette.shine.join(",");
    const x = (_n % columns + .5) * glowSize, y = (Math.floor(_n / columns) + .5) * glowSize;
    const glow = ctx.createRadialGradient(x + .2, y - .4, 0, x, y, glowSize * .47);
    glow.addColorStop(0, `rgba(${core},.99)`);
    glow.addColorStop(.16, `rgba(${palette.edge},.91)`);
    glow.addColorStop(.35, `rgba(${color},${_dark ? .74 : .70})`);
    glow.addColorStop(.59, `rgba(${color},${_dark ? .27 : .24})`);
    glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(x - glowSize / 2, y - glowSize / 2, glowSize, glowSize);
    for (const [sx,sy,a] of [[.95,.073,.97],[.082,.47,.73],[.26,.26,.75]]) {
      light.save(); light.translate(x,y); light.scale(sx,sy);
      const ray = light.createRadialGradient(0,0,0,0,0,14);
      ray.addColorStop(0,`rgba(${core},${a})`);
      ray.addColorStop(.18,`rgba(${palette.edge},${a*.80})`);
      ray.addColorStop(1,`rgba(${color},0)`);
      light.fillStyle = ray; light.fillRect(-14,-14,28,28); light.restore();
    }
  });
  return { glow: atlas, sparks };
}

function layer(_canvas) {
  if (!_canvas) return null;
  const ctx = _canvas.getContext("2d");
  return ctx ? { canvas: _canvas, ctx } : null;
}

function clearLayer(_layer, _w, _h, _dpr) {
  const { canvas, ctx } = _layer;
  const w = Math.max(1, Math.round(_w * _dpr)), h = Math.max(1, Math.round(_h * _dpr));
  if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; }
  ctx.resetTransform();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, w, h);
}

function place(_asset, _w, _h) {
  const iw = _asset.image.naturalWidth, ih = _asset.image.naturalHeight;
  const scale = Math.min(_w / iw, _h / ih);
  const w = iw * scale, h = ih * scale, x = (_w - w) / 2, y = (_h - h) / 2;
  return { x, y, w, h, base: Math.min(w, h), faces: getFaceRegions(_asset) };
}

function stamp(_ctx, _image, _sx, _sy, _sw, _sh, _x, _y, _w, _h, _angle, _dpr, _alpha) {
  if (_alpha < .009 || _w < .22 || _h < .2) return;
  const cos = Math.cos(_angle), sin = Math.sin(_angle);
  // 边缘保护按整片旋转后的范围计算。细尘与后景光晕有额外位移，不能只检查母粒的中心。
  const rx = (Math.abs(cos) * _w + Math.abs(sin) * _h) * .5;
  const ry = (Math.abs(sin) * _w + Math.abs(cos) * _h) * .5;
  const space = Math.min(_x - rx, _y - ry, _ctx.canvas.width / _dpr - _x - rx, _ctx.canvas.height / _dpr - _y - ry);
  if (space <= 1.5) return;
  const c = cos * _dpr, s = sin * _dpr;
  _ctx.setTransform(c, s, -s, c, _x * _dpr, _y * _dpr);
  _ctx.globalAlpha = clamp(_alpha) * smooth(1.5, 13, space);
  _ctx.drawImage(_image, _sx, _sy, _sw, _sh, -_w / 2, -_h / 2, _w, _h);
}

export class Pigments {
  constructor(_front, _back = null) {
    this.m_front = layer(_front);
    this.m_back = layer(_back);
    this.m_glows = new WeakMap();
  }

  prepare(_asset) {
    const field = getFragmentField(_asset);
    if (field && !this.m_glows.has(field)) {
      this.m_glows.set(field, [false,true].map((_dark)=>({
        ...prepareGlows(field,_dark), ...prepareFacets(field,_asset,_dark)
      })));
    }
    return field;
  }

  drawFlight(_asset, _incoming, _params) {
    const { w, h, dpr, dark, progress, inBox, outBox } = _params;
    const field = this.prepare(_asset);
    if (!field) return;
    const { x, y, w: iw, h: ih, base } = place(_asset, w, h);
    const front = this.m_front.ctx, back = this.m_back?.ctx || front;
    const { glow, sparks, faces, glints } = this.m_glows.get(field)[dark ? 1 : 0];
    field.fragments.forEach((_f, _i) => {
      const t = flightAt(_f, progress, _incoming);
      if (t <= 0 || t >= 1) return;
      const lift = smooth(0, .12, t);
      const opacity = lift * (1 - smooth(.48, 1, t));
      const motion = t * (.68 + .32 * t);
      const curl = Math.sin(motion * Math.PI);
      const peel = smooth(.04, .83, t);
      const wave = (.04 + .035 * _f.depth) * curl;
      // 从原有线条的切线起步，随后随所在束的气流弯转。不同深度产生轻微视差。
      const driftX = _f.vx * motion + _f.tx * wave + _f.side * .032 * curl;
      const driftY = _f.vy * motion + _f.ty * wave + (_incoming ? .032 : -.045) * curl;
      const px = x + iw * _f.u + driftX * base, py = y + ih * _f.v + driftY * base;
      const margin = smooth(1, base * .055, Math.min(px, py, w - px, h - py));
      const guard = (_box) => smooth(.98, 1.32, faceDistance(_box.faces, (px - _box.x) / _box.w, (py - _box.y) / _box.h));
      const incomingGuard = 1 - (1 - guard(inBox)) * smooth(.115, .32, progress);
      const outgoingGuard = 1 - (1 - guard(outBox)) * (1 - smooth(.18, .40, progress));
      const face = Math.min(incomingGuard, outgoingGuard);
      const fiber = _f.wide ? 1 : 1 - smooth(.07,.32,t) * (.30*_f.density + (_f.back ? .17 : 0));
      const alpha = opacity * margin * face * (.23 + .77 * _f.edge) * fiber;
      const plane = _f.back ? back : front;
      const angle = _f.angle + _f.spin * motion + .14 * curl * _f.side;
      // 薄片在贴合处保留完整的原图纹理，离开后翻侧、变窄，渐次化作有颜色的光粉。
      const twist = Math.cos(t * (2.4 + _f.depth * 1.5) + _f.phase) * .5 + .5;
      const shrink = 1 - peel * (.27 + .33 * _f.depth);
      const width = base * _f.span * shrink;
      const height = base * _f.width * shrink * (1 - peel * (.17 + .54 * twist));
      const gsx = _i % columns * glowSize, gsy = Math.floor(_i / columns) * glowSize;
      const refract = smooth(.019, .21, t);
      const scale = _f.wide && _f.facetIndex % 3 === 1 ? .53 : 1;
      const open = _f.wide ? smooth(.055,.265,t)*scale : 0;
      if (_f.wide) {
        const ghost = peel * alpha;
        // 后方保留散焦色晕，清晰的薄片从它前面穿过。浅色下以染色、暗色下以透光呈现。
        stamp(back, glow, gsx, gsy, glowSize, glowSize, px - driftX * base * .10,
          py - driftY * base * .10, width * 1.38, height * 4.1, angle, dpr, ghost * (dark ? .64 : .45));
      }
      stamp(plane, field.atlas, _f.sx, _f.sy, tileW, tileH, px, py, width, height, angle, dpr,
        alpha * (1 - .98 * refract));
      stamp(plane, field.sheen[dark ? 1 : 0], _f.sx, _f.sy, tileW, tileH,
        px, py, width, height, angle, dpr, alpha * refract * (1-open));
      if (open>.004) {
        const faceWidth=width*(1-.25*open)*(.89+.11*_f.depth);
        const breadth=faceWidth*(.51+.18*twist);
        const faceHeight=height+(breadth-height)*open;
        const tilt=angle+.17*open*Math.sin(_f.phase+motion*3.5);
        const root=iw*_f.u+x, centreDistance=Math.min(1,Math.abs(px-root)/(.040*base));
        const catchLight=Math.pow(.5+.5*Math.sin(_f.phase+t*9.4),3);
        const outside=Math.hypot((px-x-iw*.5)/(iw*.52),(py-y-ih*.5)/(ih*.55));
        const far=dark ? smooth(.65,1.10,outside)*smooth(.16,.52,t) : 0;
        const a=opacity*margin*face*(.50+.50*_f.edge)*open*(.71+.18*_f.depth)*(1-.32*far);
        stamp(plane,faces,_f.facetIndex*facetWidth,0,facetWidth,facetHeight,px,py,
          faceWidth,faceHeight,tilt,dpr,a);
        stamp(plane,glints,_f.facetIndex*facetWidth,0,facetWidth,facetHeight,px,py,
          faceWidth,faceHeight,tilt,dpr,a*catchLight*centreDistance);
      }
      if (_f.wide || (_f.depth > .83 && !_f.back)) {
        const turn = Math.pow(.5 + .5 * Math.sin(_f.phase + t * 7), 4);
        const length = Math.min(base * .050, width * .59);
        stamp(plane, sparks, gsx, gsy, glowSize, glowSize,
          px + Math.cos(angle) * width * .15, py + Math.sin(angle) * width * .15,
          length, length, angle + .23, dpr, alpha * refract * turn * (dark ? .96 : .78));
      }
      // 几粒细尘从同一处断面分离。用局部色粉与细反光维持脱落过程的连续性。
      const dust = alpha * smooth(.12, .45, t) * (1-.23*_f.density);
      if (dust < .02) return;
      for (let k = 0; k < (_f.wide ? 4 : 2); k++) {
        const phase = _f.phase + k * 2.39;
        const lag = (.018 + k * .014) * peel;
        const sx = px + base * (Math.cos(phase) * peel * .038 - _f.tx * lag);
        const sy = py + base * (Math.sin(phase) * peel * .033 - _f.ty * lag);
        const size = base * (_f.wide && k === 0 ? .027 : .006 + .008 * _f.depth);
        const isMist = k === 0 || _f.back;
        stamp(isMist ? back : front, glow, gsx, gsy, glowSize, glowSize, sx, sy,
          size * (isMist ? 1.16 : 1.6), size * (isMist ? .94 : .62), angle + .3, dpr,
          dust * (isMist ? (dark ? .77 : .58) : .94));
      }
    });
  }

  render({ from: _from, to: _to, progress: _progress, dark: _dark }) {
    if (!this.m_front) return;
    const canvas = this.m_front.canvas;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5, 1400 / Math.max(w, h, 1));
    clearLayer(this.m_front, w, h, dpr);
    if (this.m_back) clearLayer(this.m_back, w, h, dpr);
    if (!(_progress > 0 && _progress < 1) || !w || !h || !_from || !_to) return;
    const params = { w, h, dpr, dark: _dark, progress: _progress, inBox: place(_to, w, h), outBox: place(_from, w, h) };
    if (_progress < .59) this.drawFlight(_from, false, params);
    if (_progress > .06) this.drawFlight(_to, true, params);
  }
}
