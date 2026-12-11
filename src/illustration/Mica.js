// 较宽的纹理离开画像后翻向光源。每片的外形、折线位置、正反面色泽都来自自己的采样点。
export const facetWidth = 68, facetHeight = 48;
const mix = (_a, _b, _t) => _a.map((_v, _i) => Math.round(_v+(_b[_i]-_v)*_t));
const css = (_color, _alpha) => `rgba(${_color},${_alpha})`;
const sheet = (_width, _height) => {
  const c = document.createElement("canvas"); c.width = _width; c.height = _height; return c;
};

function polygon(_points) {
  const path = new Path2D();
  path.moveTo(..._points[0]);
  for (const p of _points.slice(1)) path.lineTo(...p);
  path.closePath();
  return path;
}

function flakeOutline(_points) {
  const path=new Path2D(), n=_points.length;
  for (let i=0;i<n;i++) {
    const p=_points[i], last=_points[(i+n-1)%n], next=_points[(i+1)%n];
    const left=[p[0]+(last[0]-p[0])*.13,p[1]+(last[1]-p[1])*.13];
    const right=[p[0]+(next[0]-p[0])*.12,p[1]+(next[1]-p[1])*.12];
    if (i===0) path.moveTo(...left); else path.lineTo(...left);
    path.quadraticCurveTo(...p,...right);
  }
  path.closePath();return path;
}

export function prepareFacets(_field, _asset, _dark) {
  const wide = _field.fragments.filter((_f) => _f.wide);
  const faces=sheet(facetWidth * Math.max(1,wide.length),facetHeight);
  const glints=sheet(faces.width,faces.height);
  const ctx=faces.getContext("2d"), shine=glints.getContext("2d");
  wide.forEach((_f,_i)=>{
    _f.facetIndex=_i;
    const p=_f.optics[Number(_dark)], reflected=_f.reflected[Number(_dark)];
    const turn=Math.sin(_f.phase), bend=Math.cos(_f.phase*1.8);
    const a=[4,30+turn*4], b=[13+turn*4,10+bend*3], c=[38+turn*7,4],
      d=[62,9+bend*5], e=[53+turn*5,31+bend*4], f=[25+bend*8,44], join=[33+turn*5,25+bend*3];
    if (_f.depth<.37) {b[1]+=9;e[0]+=6;e[1]-=9;f[0]-=9;}
    else if (_f.depth>.68) {b[0]+=3;c[1]+=4;d[1]+=9;e[0]-=9;f[1]-=6;}
    const outline=flakeOutline([a,b,c,d,e,f]), side=mix(p.body,reflected.body,.46),
      bright=mix(p.edge,reflected.shine,.42), shadow=mix(p.body,side,.27);
    ctx.save();ctx.translate(_i*facetWidth,0);ctx.clip(outline);
    const base=ctx.createLinearGradient(7,40,60,5);
    base.addColorStop(0,css(side,.52));base.addColorStop(.48,css(p.body,.85));base.addColorStop(1,css(p.edge,.44));
    ctx.fillStyle=base;ctx.fillRect(0,0,facetWidth,facetHeight);
    // 薄晶面内仍看得出原来的纤维走向；透出去的底色不被一块不透明色纸盖住。
    ctx.save();ctx.globalAlpha=.09;ctx.translate(33,24);ctx.rotate(-_f.angle);
    const image=_asset.image, iw=image.naturalWidth, ih=image.naturalHeight;
    const patch=Math.min(iw,ih)*_f.span;
    ctx.drawImage(image,_f.u*iw-patch*.5,_f.v*ih-patch*.5,patch,patch,-40,-40,80,80);
    ctx.restore();
    const planeA=ctx.createLinearGradient(b[0],b[1],join[0],join[1]);
    planeA.addColorStop(0,css(bright,.73));planeA.addColorStop(1,css(reflected.edge,.23));
    ctx.fillStyle=planeA;ctx.fill(polygon([a,b,c,join]));
    const planeB=ctx.createLinearGradient(join[0],join[1],d[0],d[1]);
    planeB.addColorStop(0,css(p.shine,.83));planeB.addColorStop(.42,css(bright,.62));planeB.addColorStop(1,css(p.edge,.17));
    ctx.fillStyle=planeB;ctx.fill(polygon([join,c,d,e]));
    const planeC=ctx.createLinearGradient(f[0],f[1],join[0],join[1]);
    planeC.addColorStop(0,css(side,.19));planeC.addColorStop(1,css(shadow,.65));
    ctx.fillStyle=planeC;ctx.fill(polygon([a,join,e,f]));ctx.restore();
    // 只在转到特定角度时有一道短反光跨过斜切面。
    shine.save();shine.translate(_i*facetWidth,0);shine.clip(outline);
    const sweep=shine.createLinearGradient(26,11,40,37);
    sweep.addColorStop(0,css(p.shine,0));sweep.addColorStop(.45,css(bright,.1));
    sweep.addColorStop(.58,css(p.shine,.87));sweep.addColorStop(.71,css(reflected.edge,.43));sweep.addColorStop(1,css(side,0));
    shine.fillStyle=sweep;shine.fill(polygon([join,c,d,e]));
    const seam=shine.createLinearGradient(c[0],c[1],join[0],join[1]);
    seam.addColorStop(0,css(p.shine,.04));seam.addColorStop(.68,css(p.shine,.82));seam.addColorStop(1,css(reflected.edge,.21));
    shine.beginPath();shine.moveTo(...c);shine.lineTo(...join);
    shine.strokeStyle=seam;shine.lineWidth=1.15;shine.stroke();shine.restore();
  });
  return { faces, glints };
}
