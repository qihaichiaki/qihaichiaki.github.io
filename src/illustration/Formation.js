import { getField } from "./Field.js";
import { getFaceRegions } from "./FragmentField.js";
import { dominantHue, localHue, opticalPalette } from "./Colour.js";

const piecesByImage = new WeakMap();
const unit = (_v) => Math.max(0, Math.min(1, _v));
const smooth = (_a, _b, _x) => {
  const t = unit((_x - _a) / (_b - _a));
  return t * t * (3 - 2 * t);
};
const layer = (_w, _h) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(_w));
  canvas.height = Math.max(1, Math.round(_h));
  return canvas;
};
const rngFor = (_field) => {
  let s = (Math.round(_field.width*6431+_field.height*7829+_field.fx*28991+_field.fy*31291)) >>> 0;
  return () => { s = (Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; };
};
const indexAt = (_f,_x,_y) => Math.max(0,Math.min(_f.width-1,Math.round(_x))) +
  _f.width*Math.max(0,Math.min(_f.height-1,Math.round(_y)));

// 局部方向取自亮暗边界的结构张量。发丝、袖口和花瓣会发展出各自的长向。
function direction(_f,_i) {
  const x=_i % _f.width, y=Math.floor(_i/_f.width);
  let xx=0, xy=0, yy=0;
  for (let dy=-4;dy<=4;dy+=2) for (let dx=-4;dx<=4;dx+=2) {
    const ix=x+dx, iy=y+dy;
    const gx=_f.light[indexAt(_f,ix+1,iy)]-_f.light[indexAt(_f,ix-1,iy)];
    const gy=_f.light[indexAt(_f,ix,iy+1)]-_f.light[indexAt(_f,ix,iy-1)];
    xx+=gx*gx; xy+=gx*gy; yy+=gy*gy;
  }
  return { angle:.5*Math.atan2(2*xy,xx-yy)+Math.PI*.5,
    coherence:unit(Math.hypot(xx-yy,2*xy)/(xx+yy+.015)) };
}

function faceGuard(_asset,_u,_v,_sx,_sy) {
  const [fx,fy]=_asset.focus;
  let distance=Math.hypot((_u-fx)*_sx/.265,((_v-fy)*_sy-.053)/.235);
  for (const face of getFaceRegions(_asset)) {
    const [u,v,rx,ry]=Array.isArray(face) ? face : [face.u,face.v,face.rx,face.ry];
    distance=Math.min(distance, Math.hypot((_u-u)/Math.max(.025,rx),(_v-v)/Math.max(.025,ry)));
  }
  return 1-smooth(.63,1.32,distance);
}

function chooseSeeds(_field,_asset) {
  const {width:w,height:h,edge,rgba,flow}= _field;
  const base=Math.min(w,h), sx=w/base, sy=h/base, rand=rngFor(_field);
  const [fx,fy]=_asset.focus;
  const seeds=[], candidates=[];
  function add(u,v) {
    const x=unit(u)*(w-1), y=unit(v)*(h-1), i=indexAt(_field,x,y), k=4*i;
    const {angle,coherence}=direction(_field,i);
    const eye=faceGuard(_asset,u,v,sx,sy), phase=rand()*Math.PI*2;
    const rake=angle+(1-coherence)*.37*Math.sin(u*5-v*9);
    const tx=Math.cos(rake), ty=Math.sin(rake), side=u>fx?1:-1;
    const travel=(.12+.046*rand()+.056*flow[i])*(1-.95*eye);
    const driftX=(u-.46)*1.05+side*.32+.19*Math.sin(v*8+u*3);
    const driftY=(v-.44)*.91-.25+.19*Math.cos(u*7-v*4);
    const len=Math.hypot(driftX,driftY)||1, sign=tx*driftX+ty*driftY>=0?1:-1;
    const mapped=.445+.375*flow[i]+.025*(rand()-.5);
    const arrival=mapped*(1-.67*eye)+(.530+.035*flow[i])*.67*eye;
    const release=.068+.060*(1-flow[i])+.028*eye+.018*(rand()-.5);
    seeds.push({u:(x+.5)/w,v:(y+.5)/h, x:x+.5,y:y+.5, tx,ty,angle:rake,
      coherence, eye, phase, sinPhase:Math.sin(phase), cosPhase:Math.cos(phase), arrival, release, duration:.322+.09*flow[i]+.018*rand(),
      tail:arrival+.050, stretch:1.18+.75*coherence*(1-.58*eye), radius:.82+.34*rand(),
      r:rgba[k]/255,g:rgba[k+1]/255,b:rgba[k+2]/255, spin:(rand()-.5)*.60*(1-.91*eye),
      vx:driftX/len*travel,vy:driftY/len*travel, txFlight:tx*sign,tyFlight:ty*sign,
      depth:rand(), minX:w,minY:h,maxX:-1,maxY:-1 });
  }
  // 视焦、中间色和下颌分属几束；精确的眼线要到笔触靠拢后才拾回。
  for (const [dx,dy] of [[-.083,.0],[.082,.015],[-.095,.12],[.075,.155],[.005,-.105]]) {
    add(fx+dx/sx,fy+dy/sy);
  }
  for (let y=1;y<h-1;y+=2) for (let x=1;x<w-1;x+=2) {
    const i=y*w+x;
    if (edge[i]<.018 || rgba[i*4+3]<6) continue;
    const k=i*4, chroma=(Math.max(rgba[k],rgba[k+1],rgba[k+2])-Math.min(rgba[k],rgba[k+1],rgba[k+2]))/255;
    const l=Math.abs(_field.light[i+1]-_field.light[i-1])+Math.abs(_field.light[i+w]-_field.light[i-w]);
    candidates.push({u:(x+.5)/w,v:(y+.5)/h,merit:(.41+.45*edge[i]+.12*chroma+.30*unit(l))*(.72+.43*rand()),nearest:Infinity});
  }
  // 先覆盖各个主要色块，在缎带、碎发等纹理丰富处再加密。分块不沿横竖网格。
  const count=Math.round(46+Math.min(16,8*(Math.max(sx,sy)-1)));
  function distanceTo(candidate,seed) {
    return ((candidate.u-seed.u)*sx)**2+((candidate.v-seed.v)*sy)**2;
  }
  for (const p of candidates) for (const s of seeds) p.nearest=Math.min(p.nearest,distanceTo(p,s));
  while (seeds.length<count && candidates.length) {
    let best=null, max=-1;
    for (const p of candidates) {const score=p.nearest*p.merit; if (score>max){max=score;best=p;}}
    if (max<.0003) break;
    add(best.u,best.v); const last=seeds.at(-1);
    for (const p of candidates) p.nearest=Math.min(p.nearest,distanceTo(p,last));
  }
  const faces=getFaceRegions(_asset);
  const guides=[];
  for (const face of faces) {
    if (face.u+face.rx<0 || face.v+face.ry<0 || face.u-face.rx>1 || face.v-face.ry>1) continue;
    const i=indexAt(_field,face.u*w,face.v*h);
    const arrival=.527+.068*flow[i], release=.145-.028*flow[i];
    guides.push({u:face.u,v:face.v,rx:face.rx*1.19,ry:face.ry*1.12,x:face.u*w,y:face.v*h,
      angle:0,tx:1,ty:0,depth:-1,eye:1,guide:true,release,arrival,tail:arrival+.053,
      minX:w,minY:h,maxX:-1,maxY:-1});
  }
  return {seeds,guides};
}

function partition(_field,_seeds,_guides) {
  const {width:w,height:h,edge,rgba}= _field;
  const n=w*h, base=Math.min(w,h), owner=new Uint16Array(n), neighbour=new Uint16Array(n);
  const weight=new Float32Array(n), ownership=new Float32Array(n);
  const guide=new Int16Array(n).fill(-1), facePart=new Float32Array(n);
  const arrival=new Float32Array(n), release=new Float32Array(n);
  for (let y=0,k=0;y<h;y++) for (let x=0;x<w;x++,k++) {
    const p=4*k, u=(x+.5)/w, v=(y+.5)/h;
    const r=rgba[p]/255,g=rgba[p+1]/255,b=rgba[p+2]/255;
    const fibre=.017*Math.sin(11*v+4.3*u)+.012*Math.sin(17*u-8.5*v);
    const bias=.011*Math.sin(12*u+5*v);
    let first=0, second=0, d1=Infinity, d2=Infinity;
    for (let i=0;i<_seeds.length;i++) {
      const s=_seeds[i], dx=(x+.5-s.x)/base, dy=(y+.5-s.y)/base;
      const l=dx*s.tx+dy*s.ty, m=-dx*s.ty+dy*s.tx;
      const bend=(fibre*s.sinPhase+bias*s.cosPhase)*smooth(.012,.13,Math.abs(l));
      const delta=m+bend;
      const rgb=Math.abs(r-s.r)*.23+Math.abs(g-s.g)*.52+Math.abs(b-s.b)*.25;
      const d=(l*l/s.stretch+delta*delta*s.stretch)/s.radius + .0065*rgb*rgb;
      if (d<d1) {d2=d1;second=first;d1=d;first=i;}
      else if (d<d2) {d2=d;second=i;}
    }
    const mix=.5+.5*smooth(0,.51,(d2-d1)/(d2+d1+.00016));
    const subject=_field.subject?.[k] ?? edge[k];
    const chroma=Math.max(r,g,b)-Math.min(r,g,b);
    const strength=smooth(.006,.15,edge[k])*(.65+.20*subject+.14*Math.min(1,chroma*2.8+.36));
    owner[k]=first;neighbour[k]=second;weight[k]=mix;ownership[k]=unit(strength);
    const a=_seeds[first], c=_seeds[second];
    let face=null, matte=0;
    for (let g0=0;g0<_guides.length;++g0) {
      const s=_guides[g0], distance=Math.hypot((u-s.u)/s.rx,(v-s.v)/s.ry);
      const weight=.72*(1-smooth(.47,1.37,distance));
      if (weight>matte) {matte=weight;guide[k]=g0;face=s;}
    }
    facePart[k]=matte;
    // 重叠处以羽化权重归还原画。粒束只在最后一次交接完成后才退出。
    arrival[k]=(a.arrival*mix+c.arrival*(1-mix))*(1-matte)+(face?.arrival??0)*matte;
    release[k]=(a.release*mix+c.release*(1-mix))*(1-matte)+(face?.release??0)*matte;
    if (edge[k]*strength < .003) continue;
    for (const [s,coverage] of [[a,mix*(1-matte)],[c,(1-mix)*(1-matte)],[face,matte]]) {
      if (coverage < .006) continue;
      s.minX=Math.min(s.minX,x);s.minY=Math.min(s.minY,y);
      s.maxX=Math.max(s.maxX,x);s.maxY=Math.max(s.maxY,y);
      if (coverage>.10) s.tail=Math.max(s.tail,arrival[k]+.045);
    }
  }
  return {width:w,height:h,owner,neighbour,weight,ownership,arrival,release,guide,facePart};
}

function makeSource(_asset) {
  const image=_asset.image;
  const iw=image.naturalWidth||image.width, ih=image.naturalHeight||image.height;
  const factor=Math.min(1,840/Math.max(iw,ih));
  const sharp=layer(iw*factor,ih*factor);
  const c=sharp.getContext("2d");c.imageSmoothingQuality="high";c.drawImage(image,0,0,sharp.width,sharp.height);
  function soften(scale,amount) {
    const l=layer(sharp.width*scale,sharp.height*scale), ctx=l.getContext("2d");
    ctx.filter=`blur(${Math.max(.8,Math.min(l.width,l.height)*amount)}px) saturate(.92)`;
    ctx.drawImage(sharp,0,0,l.width,l.height); return l;
  }
  return { sharp,mid:soften(.77,.0049),soft:soften(.47,.021) };
}

function cutBundle(_seed,_id,_formation,_field,_source) {
  if (_seed.maxX<0) return null;
  const {width:w,height:h,owner,neighbour,weight,ownership,guide,facePart}= _formation;
  // 余出一圈透明采样，片束移位时也不会从纹理矩形的边界截断。
  const pad=Math.ceil(Math.min(w,h)*.062);
  const left=Math.max(0,_seed.minX-pad),top=Math.max(0,_seed.minY-pad);
  const right=Math.min(w,_seed.maxX+pad+1),bottom=Math.min(h,_seed.maxY+pad+1);
  const mw=right-left,mh=bottom-top, geom=[left/w,top/h,mw/w,mh/h], base=Math.min(w,h);
  const mask=layer(mw,mh), fiber=layer(mw,mh),glow=layer(mw,mh);
  const mc=mask.getContext("2d"),fc=fiber.getContext("2d");
  const gc=glow.getContext("2d"),ma=mc.createImageData(mw,mh),fa=fc.createImageData(mw,mh),ga=gc.createImageData(mw,mh);
  ma.data.fill(255);
  const hue=localHue(_field.rgba,w,h,_seed.u,_seed.v,_formation.hue);
  const palette=opticalPalette(hue,_seed.phase||0,false);
  for (let y=0,j=3;y<mh;y++) for (let x=0;x<mw;x++,j+=4) {
    const xx=left+x,yy=top+y,k=xx+yy*w;
    const part=_seed.guide ? (guide[k]===_id ? facePart[k] : 0)
      : (owner[k]===_id ? weight[k] : neighbour[k]===_id ? 1-weight[k] : 0)*(1-facePart[k]);
    const a=_field.edge[k]*ownership[k]*part;
    ma.data[j]=Math.round(255*a);
    if (a<.001 || _seed.guide) continue;
    const i=k*4, lum=_field.light[k];
    const pos=indexAt(_field,xx-_seed.ty*2.3,yy+_seed.tx*2.3), neg=indexAt(_field,xx+_seed.ty*2.3,yy-_seed.tx*2.3);
    const pos2=indexAt(_field,xx-_seed.ty*4.7,yy+_seed.tx*4.7), neg2=indexAt(_field,xx+_seed.ty*4.7,yy-_seed.tx*4.7);
    const slope=Math.abs(_field.light[pos]-_field.light[neg]);
    const ridge=Math.abs(lum-.5*(_field.light[pos2]+_field.light[neg2]));
    // 飞行中的丝只沿原作中实际存在的笔线生长。不同布纹、碎发都有各自的间距和断续。
    const thread=smooth(.012,.245,.67*slope+1.05*ridge);
    const highlight=smooth(.64,.98,lum)*(.30+.70*thread);
    for (let channel=0;channel<3;channel++) {
      const v=_field.rgba[i+channel], chroma=v-lum*255;
      const lit=palette.body[channel]+(palette.edge[channel]-palette.body[channel])*(.23+.67*lum);
      fa.data[j-3+channel]=.66*lit+.34*(167+48*lum+chroma*.89)+highlight*(palette.shine[channel]-lit)*.34;
      ga.data[j-3+channel]=.67*palette.edge[channel]+.33*(167+48*lum+.80*chroma);
    }
    fa.data[j]=Math.round(255*a*(.032+.91*thread+.055*highlight));
    ga.data[j]=Math.round(255*a*(.22+.44*thread));
  }
  mc.putImageData(ma,0,0);fc.putImageData(fa,0,0);gc.putImageData(ga,0,0);
  function diffuse(src,amount) {
    const l=layer(mw,mh),ctx=l.getContext("2d");
    ctx.filter=`blur(${Math.max(.6,Math.min(w,h)*amount)}px)`;ctx.drawImage(src,0,0);return l;
  }
  function plate(source,alpha,scale) {
    const l=layer(geom[2]*_source.sharp.width*scale,geom[3]*_source.sharp.height*scale);
    const ctx=l.getContext("2d");ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,geom[0]*source.width,geom[1]*source.height,geom[2]*source.width,geom[3]*source.height,0,0,l.width,l.height);
    ctx.globalCompositeOperation="destination-in";ctx.drawImage(alpha,0,0,l.width,l.height);
    return l;
  }
  return {..._seed,geom,
    ink:plate(_source.sharp,mask,1),
    tissue:plate(_source.mid,diffuse(mask,.012),.72),
    threads:fiber, mist:_seed.guide ? plate(_source.soft,diffuse(mask,.019),.51) : diffuse(glow,.019)};
}

/** ownership 不含稳态边缘。arrival/release 与 getField 的每一个像素一一对应。 */
export function prepareFormation(_asset) {
  if (!_asset?.image) return null;
  if (piecesByImage.has(_asset.image)) return piecesByImage.get(_asset.image);
  const field=getField(_asset), {seeds,guides}=chooseSeeds(field,_asset);
  const formation=partition(field,seeds,guides), source=makeSource(_asset);
  formation.hue=dominantHue(field.rgba);
  formation.bundles=seeds.map((_s,_i)=>cutBundle(_s,_i,formation,field,source)).filter(Boolean)
    .concat(guides.map((_s,_i)=>cutBundle(_s,_i,formation,field,source)).filter(Boolean))
    .sort((_a,_b)=>_a.depth-_b.depth);
  // 运动只使用烘好的原画纹理，分块时的索引无需常驻。
  delete formation.owner;delete formation.neighbour;delete formation.weight;delete formation.guide;delete formation.facePart;
  piecesByImage.set(_asset.image,formation);
  return formation;
}

// 候选首页可在空闲帧中逐束准备；原有同步入口、绘制顺序和纹理保持一致。
export function* warmFormation(_asset) {
  const image = _asset.image;
  if (piecesByImage.has(image)) return;
  const field = getField(_asset), {seeds, guides} = chooseSeeds(field, _asset);
  yield;
  const formation = partition(field, seeds, guides);
  yield;
  const source = makeSource(_asset);
  formation.hue = dominantHue(field.rgba);
  formation.bundles = [];
  for (const list of [seeds, guides]) {
    for (const [id, seed] of list.entries()) {
      if (piecesByImage.has(image)) return;
      const bundle = cutBundle(seed, id, formation, field, source);
      if (bundle) formation.bundles.push(bundle);
      yield;
    }
  }
  formation.bundles.sort((a, b) => a.depth - b.depth);
  delete formation.owner; delete formation.neighbour; delete formation.weight;
  delete formation.guide; delete formation.facePart;
  piecesByImage.set(image, formation);
}

function drawGuide(_ctx,_s,_p,_incoming,_box,_master) {
  const t=_incoming ? (_s.arrival-_p)/.35 : (_p-_s.release)/(.35-_s.release);
  const f=unit(t), [u,v,du,dv]=_s.geom;
  // 脸部色团来自同一张原画并承担真实的眼周像素。它先在原位附近显出连续肤色，
  // 笔触对齐前只透出失焦的眼眶明暗，不把鼻、嘴、瞳孔作为独立碎片抛出。
  const show=_incoming
    ? smooth(.16,_s.arrival-.075,_p)*(1-smooth(_s.tail,_s.tail+.061,_p))
    : smooth(_s.release-.068,_s.release-.029,_p)*(1-smooth(.20,.34,_p));
  if (show<.002) return;
  const alpha=_master*show, base=Math.min(_box.w,_box.h);
  const dx=_box.x+u*_box.w + f*f*base*.006*(.5-_s.u);
  const dy=_box.y+v*_box.h + f*f*base*.009, dw=du*_box.w, dh=dv*_box.h;
  const sharp=1-smooth(.021,.235,f), soft=smooth(.14,.58,f);
  _ctx.save();
  for (const [texture,mix] of [[_s.mist,soft],[_s.tissue,Math.max(0,1-soft-sharp)],[_s.ink,sharp]]) {
    if (mix<.003) continue;
    _ctx.globalAlpha=alpha*mix;_ctx.drawImage(texture,dx,dy,dw,dh);
  }
  _ctx.restore();
}

function renderBundle(_ctx,_s,_p,_incoming,_box,_dark,_master) {
  if (_s.guide) {drawGuide(_ctx,_s,_p,_incoming,_box,_master);return;}
  const {x,y,w,h}=_box, base=Math.min(w,h);
  const t=_incoming ? (_s.arrival-_p)/_s.duration : (_p-_s.release)/(.352-_s.release);
  const fade=_incoming
    ? smooth(-.02,.30,1-t)*(1-smooth(_s.tail,_s.tail+.061,_p))
    : smooth(_s.release-.068,_s.release-.029,_p)*(1-smooth(.60,1,t));
  if (fade<.002) return;
  const f=unit(t), move=smooth(0,1,f), curl=Math.sin(move*Math.PI);
  const vx=_s.vx*move+_s.txFlight*curl*.021*(1-.95*_s.eye);
  const vy=_s.vy*move+_s.tyFlight*curl*.021*(1-.95*_s.eye);
  const px=x+w*_s.u+vx*base, py=y+h*_s.v+vy*base;
  const margin=Math.min(px,py,_ctx.canvas.width-px,_ctx.canvas.height-py);
  const alpha=_master*fade*smooth(0,base*.066,margin);
  if (alpha<.002) return;
  const z=smooth(.012,.84,f);
  const along=1+z*(.15+.24*_s.depth)*(1-.94*_s.eye);
  const across=1-z*(.20+.32*_s.coherence)*(1-.96*_s.eye);
  const sharp=1-smooth(.022,.18,f);
  const tissue=(1-sharp)*(1-smooth(.135,.35,f));
  const flight=Math.max(0,1-sharp-tissue);
  const thread=flight*(1-.55*smooth(.46,.95,f))*(1-.84*_s.eye);
  const fog=flight*(.53+.47*smooth(.29,.9,f));
  const [u,v,du,dv]=_s.geom, dx=(u-_s.u)*w,dy=(v-_s.v)*h,dw=du*w,dh=dv*h;
  // 所有坐标都绕原画同一处笔触变换，位移、剪切和转角在归位时严格为零。
  _ctx.save();
  _ctx.translate(px,py);
  _ctx.rotate(_s.angle+_s.spin*move);
  _ctx.transform(along,0,curl*.15*(1-.82*_s.eye),across,0,0);
  _ctx.rotate(-_s.angle);
  if (fog>.002) {
    _ctx.globalAlpha=alpha*fog*(_dark ? .64 : .73);
    _ctx.drawImage(_s.mist,dx,dy,dw,dh);
  }
  if (thread>.002) {
    _ctx.globalAlpha=alpha*thread*(_dark ? .94 : .98);
    _ctx.drawImage(_s.threads,dx,dy,dw,dh);
  }
  if (tissue>.002) {
    _ctx.globalAlpha=alpha*tissue;_ctx.drawImage(_s.tissue,dx,dy,dw,dh);
  }
  if (sharp>.002) {
    _ctx.globalAlpha=alpha*sharp;
    _ctx.drawImage(_s.ink,dx,dy,dw,dh);
  }
  _ctx.restore();
}

const guards=new WeakMap();
function fadeCanvasBoundary(_ctx) {
  const w=_ctx.canvas.width,h=_ctx.canvas.height;
  let g=guards.get(_ctx);
  if (!g || g.w!==w || g.h!==h) {
    const span=Math.min(w,h)*.050;
    const strips=[[0,0,span,h,0,0,span,0],[w-span,0,span,h,w,0,w-span,0],
      [0,0,w,span,0,0,0,span],[0,h-span,w,span,0,h,0,h-span]];
    g={w,h,strips:strips.map((_s)=>{
      const gradient=_ctx.createLinearGradient(..._s.slice(4));
      gradient.addColorStop(0,"#fff");gradient.addColorStop(Math.min(.44,1.75/span),"#fff");
      gradient.addColorStop(.40,"rgba(255,255,255,.57)");gradient.addColorStop(1,"rgba(255,255,255,0)");
      return {rect:_s.slice(0,4),gradient};
    })};
    guards.set(_ctx,g);
  }
  // 画片伸出画幅时整片都会被渐隐，包括已经转出中心的尖端和模糊半径。
  _ctx.save();_ctx.resetTransform();_ctx.globalAlpha=1;_ctx.globalCompositeOperation="destination-out";
  for (const s of g.strips) {_ctx.fillStyle=s.gradient;_ctx.fillRect(...s.rect);}
  _ctx.restore();
}

export function drawFormation(_ctx,_asset,_progress,_incoming,_box,_dark) {
  if (!_ctx||!_asset||!_box?.w||!_box?.h||(_incoming?(_progress<.055||_progress>=1):(_progress<=0||_progress>=.353))) return;
  const formation=prepareFormation(_asset);
  drawPreparedFormation(_ctx,formation,_progress,_incoming,_box,_dark);
}

export function drawPreparedFormation(_ctx,formation,_progress,_incoming,_box,_dark) {
  if (!formation) return;
  const master=_ctx.globalAlpha;
  for (const s of formation.bundles) renderBundle(_ctx,s,_progress,_incoming,_box,_dark,master);
  fadeCanvasBoundary(_ctx);
}
