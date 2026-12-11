import { smooth } from "./Field.js";
import { drawPreparedFormation } from "./Formation.js";

// 过早点击时直接从已经采样的颜色场制版。每个像素交给相邻两束笔触，
// 片束和清晰图共用其归位时间；不必等待完整高清笔触及双主题晶片图集。
const cache = new WeakMap();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hash = n => { const r = Math.sin(n*91.731+17.4)*43758.54; return r-Math.floor(r); };

function piece(f, col, row, cols, rows) {
  const n = row*cols+col, cw=f.width/cols, ch=f.height/rows;
  const x=clamp((col+.5+(hash(n)-.5)*.72)*cw,1,f.width-2);
  const y=clamp((row+.5+(hash(n+31)-.5)*.68)*ch,1,f.height-2);
  const i=Math.round(y)*f.width+Math.round(x), u=x/f.width, v=y/f.height;
  const eye=1-smooth(.04,.26,Math.hypot(u-f.fx,v-f.fy)), flow=f.flow[i];
  const dx=f.light[i+1]-f.light[i-1], dy=f.light[i+f.width]-f.light[i-f.width];
  const angle=Math.atan2(dx,-dy), sign=u>f.fx?1:-1, amp=(.09+.04*hash(n+7))*(1-.96*eye);
  const left=Math.max(0,Math.floor(x-2*cw)), top=Math.max(0,Math.floor(y-2*ch));
  const w=Math.min(f.width-left,Math.ceil(x+2*cw)-left), h=Math.min(f.height-top,Math.ceil(y+2*ch)-top);
  const canvas=document.createElement("canvas"); canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d"), pixels=ctx.createImageData(w,h);
  const arrival=.48+.31*flow-.018*eye, release=.075+.051*(1-flow);
  return {x,y,u,v, left,top,w,h,pixels,ctx,ink:canvas,geom:[left/f.width,top/f.height,w/f.width,h/f.height],
    angle,eye,coherence:.62,phase:hash(n+117)*6.28,depth:hash(n+23),arrival,release,tail:arrival+.08,
    duration:.34+.04*flow,spin:(hash(n+83)-.5)*.47*(1-eye),vx:sign*amp,vy:(v-.60)*1.5*amp,
    txFlight:Math.cos(angle),tyFlight:Math.sin(angle)};
}

function build(f) {
  const w=f.width,h=f.height, short=Math.min(w,h);
  const cols=Math.max(2,Math.round(4.5*w/short)),rows=Math.max(2,Math.round(4.5*h/short));
  const bundles=Array.from({length:cols*rows},(_,i)=>piece(f,i%cols,Math.floor(i/cols),cols,rows));
  const count=w*h, ownership=new Float32Array(count), arrival=new Float32Array(count), release=new Float32Array(count);
  for (let y=0,k=0;y<h;y++) for(let x=0;x<w;x++,k++) {
    if (f.edge[k]<.001) continue;
    const col=Math.min(cols-1,Math.floor(x/w*cols)),row=Math.min(rows-1,Math.floor(y/h*rows));
    const xx=x+Math.sin(y*.21+x*.086)*1.48,yy=y+Math.sin(x*.16-y*.047)*1.33;
    let a,b,first=Infinity,second=Infinity;
    for(let j=Math.max(0,row-1);j<Math.min(rows,row+2);j++) for(let i=Math.max(0,col-1);i<Math.min(cols,col+2);i++){
      const s=bundles[j*cols+i], dx=s.x-xx,dy=s.y-yy,dist=dx*dx+dy*dy;
      if(dist<first){b=a;second=first;a=s;first=dist;}else if(dist<second){b=s;second=dist;}
    }
    const mix=.5+.5*smooth(0,.70,(second-first)/(second+first+.01)), weight=.90;
    ownership[k]=weight;arrival[k]=a.arrival*mix+b.arrival*(1-mix);release[k]=a.release*mix+b.release*(1-mix);
    for(const [s,share] of [[a,mix],[b,1-mix]]){
      if (share<.002 || x<s.left || x>=s.left+s.w || y<s.top || y>=s.top+s.h)continue;
      const d=s.pixels.data,off=4*((y-s.top)*s.w+x-s.left),at=4*k;
      d[off]=f.rgba[at];d[off+1]=f.rgba[at+1];d[off+2]=f.rgba[at+2];d[off+3]=Math.round(255*f.edge[k]*weight*share);
      s.tail=Math.max(s.tail,arrival[k]+.046);
    }
  }
  for(const s of bundles){
    s.ctx.putImageData(s.pixels,0,0);
    const mist=document.createElement("canvas");
    mist.width=s.w;mist.height=s.h;
    const c=mist.getContext("2d");
    c.filter="blur(1px) brightness(1.16) saturate(.83)";c.drawImage(s.ink,0,0);
    s.mist=mist;s.tissue=s.ink;
    // 飞行时只透出纹理中的明亮细线，回落时整束原画的色彩和明暗逐渐接回。
    const d=s.pixels.data;
    for(let y=0,k=0;y<s.h;y++)for(let x=0;x<s.w;x++,k+=4){
      if(!d[k+3])continue;
      const i=(s.top+y)*w+s.left+x,line=Math.abs(f.light[i]-(f.light[i-1]??f.light[i]))+Math.abs(f.light[i]-(f.light[i+w]??f.light[i]));
      for(let j=0;j<3;j++)d[k+j]=d[k+j]*.68+249*.32;
      d[k+3]*=.10+.76*smooth(.03,.31,line);
    }
    const threads=document.createElement("canvas");threads.width=s.w;threads.height=s.h;
    threads.getContext("2d").putImageData(s.pixels,0,0);s.threads=threads;
    delete s.ctx;delete s.pixels;
  }
  return {ownership,arrival,release,bundles:bundles.sort((a,b)=>a.depth-b.depth)};
}
export function quickPlate(plate) {
  const field = {...plate.field}, original = plate.field;
  const factor = Math.min(1, 76 / Math.max(original.width, original.height));
  const w = Math.max(4, Math.round(original.width*factor)), h = Math.max(4, Math.round(original.height*factor));
  field.width = w; field.height = h;
  for(const key of ["edge","flow","light"]) field[key] = new Float32Array(w*h);
  field.rgba = new Uint8ClampedArray(4*w*h);
  for(let y=0,k=0;y<h;y++) for(let x=0;x<w;x++,k++) {
    const ix=Math.min(original.width-1,Math.floor((x+.5)*original.width/w));
    const iy=Math.min(original.height-1,Math.floor((y+.5)*original.height/h));
    const i=iy*original.width+ix;
    for(const key of ["edge","flow","light"]) field[key][k]=original[key][i];
    for(let ch=0;ch<4;ch++)field.rgba[k*4+ch]=original.rgba[i*4+ch];
  }
  function mask() {
    const canvas = document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(w,h);
    pixels.data.fill(255);return {canvas,ctx,pixels};
  }
  if(!cache.has(plate.asset.image))cache.set(plate.asset.image,build(field));
  return {...plate,field,formation:cache.get(plate.asset.image),coverage:mask(),middleMask:mask(),focus:mask()};
}
export function drawQuick(ctx,asset,t,incoming,box,dark) {
  if (incoming ? (t<.055 || t>=1) : (t<=0 || t>=.353)) return;
  drawPreparedFormation(ctx,cache.get(asset.image),t,incoming,box,dark);
}
