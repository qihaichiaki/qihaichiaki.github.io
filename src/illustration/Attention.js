// 陌生画作只由像素产生焦点和笔触的保护范围，不使用作品名、横竖幅标签或人工轮廓。
const cache = new WeakMap();
const clamp = (_n, _lo = 0, _hi = 1) => Math.max(_lo, Math.min(_hi, _n));
const smooth = (_a, _b, _n) => { const t = clamp((_n - _a) / (_b - _a)); return t * t * (3 - 2 * t); };
const distance = (_r, _g, _b) => Math.sqrt(.26 * _r * _r + .53 * _g * _g + .21 * _b * _b);

function average(_data, _w, _h, _radius) {
  const s = _w + 1, table = new Float32Array(s * (_h + 1)), out = new Float32Array(_w * _h);
  const radius = Math.max(1, Math.round(_radius));
  for (let y = 0, i = 0; y < _h; y++) {
    let row = 0;
    for (let x = 0; x < _w; x++, i++) {
      row += _data[i]; table[(y + 1) * s + x + 1] = table[y * s + x + 1] + row;
    }
  }
  for (let y = 0, i = 0; y < _h; y++) {
    const t = Math.max(0, y - radius), b = Math.min(_h, y + radius + 1);
    for (let x = 0; x < _w; x++, i++) {
      const l = Math.max(0, x - radius), r = Math.min(_w, x + radius + 1);
      out[i] = (table[b * s + r] - table[t * s + r] - table[b * s + l] + table[t * s + l]) / ((b - t) * (r - l));
    }
  }
  return out;
}

export function inspectImage(_image) {
  if (cache.has(_image)) return cache.get(_image);
  const ratio = _image.naturalWidth / _image.naturalHeight, shortScale = 96 / Math.max(1, ratio);
  const w = Math.max(10, Math.round(shortScale * ratio)), h = Math.max(10, Math.round(shortScale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", {willReadFrequently: true});
  ctx.drawImage(_image, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data, n = w * h, short = Math.min(w, h);
  const channels = [0,1,2].map(ch => Float32Array.from({length:n}, (_, i) => px[i * 4 + ch]));
  const nearby = channels.map(v => average(v, w, h, .035 * short));
  const distant = channels.map(v => average(v, w, h, .17 * short));
  const bins = Array.from({length:125}, () => [0,0,0,0]), ids = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const id = Math.floor(px[k] / 52) * 25 + Math.floor(px[k + 1] / 52) * 5 + Math.floor(px[k + 2] / 52);
    ids[i] = id; const a = bins[id]; a[0]++; a[1] += px[k]; a[2] += px[k + 1]; a[3] += px[k + 2];
  }
  for (const v of bins) if (v[0]) for (let ch = 1; ch < 4; ch++) v[ch] /= v[0];
  const rarity = bins.map(v => !v[0] ? 0 : bins.reduce((sum, u) => !u[0] ? sum :
    sum + u[0] / n * Math.min(135, distance(v[1]-u[1],v[2]-u[2],v[3]-u[3])), 0));
  const sal = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const gap = distance(nearby[0][i]-distant[0][i],nearby[1][i]-distant[1][i],nearby[2][i]-distant[2][i]);
    const line = distance(channels[0][i]-nearby[0][i],channels[1][i]-nearby[1][i],channels[2][i]-nearby[2][i]);
    sal[i] = (.58 * gap + .29 * line + .31 * rarity[ids[i]]) * px[i * 4 + 3] / 255;
  }
  // 结构张量的小特征值响应眉眼、指节与枝岔，避免把一条很长的扫描件边线当作主体。
  const xx=new Float32Array(n), yy=new Float32Array(n), xy=new Float32Array(n);
  const luma = i => .25*channels[0][i]+.60*channels[1][i]+.15*channels[2][i];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x, dx=.5*(luma(i+1)-luma(i-1)), dy=.5*(luma(i+w)-luma(i-w));
    xx[i]=dx*dx;yy[i]=dy*dy;xy[i]=dx*dy;
  }
  const A=average(xx,w,h,.055*short),B=average(yy,w,h,.055*short),C=average(xy,w,h,.055*short);
  const junction=Float32Array.from(A,(a,i)=>smooth(3.8,14,Math.sqrt(Math.max(0,(a+B[i]-Math.hypot(a-B[i],2*C[i]))*.5))));
  const broad = average(average(sal, w, h, .065 * short), w, h, .05 * short);
  // 排除扫描件最外沿，页边与相框的反差不应被识别为发光主体。
  const samples = [];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (x > .07*w && x < .93*w && y > .09*h && y < .91*h) samples.push(broad[i]);
  }
  samples.sort((a,b) => a-b);
  const low = samples[Math.floor(.16 * (samples.length-1))] || 0;
  const high = Math.max(low + 5, samples[Math.floor(.93 * (samples.length-1))] || 0);
  const saliency = Float32Array.from(broad, v => smooth(low, high, v));
  const portrait = 1 - smooth(.84,1.14,ratio), main = new Float32Array(n);
  let best = -1, peak = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const u=(x+.5)/w, v=(y+.5)/h, margin = smooth(.028,.12,Math.min(u,1-u)) * smooth(.047,.17,Math.min(v,1-v));
    const upper = Math.exp(-2.6*((u-.50)/.50)**2 - 2.2*((v-.31)/.36)**2);
    const prior = .86 + .14*Math.exp(-1*((u-.50)/.48)**2-((v-.45)/.49)**2);
    main[i] = broad[i] * prior * margin * (1 + portrait*(.72*upper-.29));
    if (main[i]>best) {best=main[i];peak=i;}
  }
  const ax=(peak%w+.5)/w, ay=(Math.floor(peak/w)+.5)/h; let sx=0, sy=0, mass=0;
  for (let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i++) {
    const u=(x+.5)/w,v=(y+.5)/h;
    const weight=Math.exp(-.5*((u-ax)/.12)**2-.5*((v-ay)/.15)**2) *
      smooth(.47*best,best,main[i])**2;
    sx+=u*weight;sy+=v*weight;mass+=weight;
  }
  const confidence = smooth(3,15,high - low);
  const focus = [.5 + confidence*(sx/Math.max(.001,mass)-.5),
    .45 + confidence*(sy/Math.max(.001,mass)-.45)];
  let remote = 0, all = 0;
  for (let y=0,i=0;y<h;y++) for (let x=0;x<w;x++,i++) {
    const u=(x+.5)/w,v=(y+.5)/h, a=saliency[i];
    if (Math.min(u,1-u,v,1-v)<.12 || a<.78) continue;
    all+=a;
    if ((u-focus[0])**2+(v-focus[1])**2>.28**2) remote+=a;
  }
  const ambiguity = (1-portrait)*smooth(.37,.55,remote/Math.max(.001,all));
  const result = {w,h,saliency,junction,focus,ambiguity};cache.set(_image,result);return result;
}

export function interestAt(_info, _u, _v, _field = _info.saliency) {
  const {w,h}=_info,saliency=_field, x=clamp(_u*w-.5,0,w-1), y=clamp(_v*h-.5,0,h-1);
  const i=Math.floor(y)*w+Math.floor(x), dx=x%1,dy=y%1, j=Math.min(i+w,w*h-1), r=Math.floor(x)<w-1?1:0;
  return (1-dy)*(saliency[i]*(1-dx)+saliency[i+r]*dx) +
    dy*(saliency[j]*(1-dx)+saliency[Math.min(w*h-1,j+r)]*dx);
}
