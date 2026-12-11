import { frameAsset as frameOriginal } from "./PortraitFraming.js";
import { inspectImage } from "./Attention.js";

const cache = new WeakMap();
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi, v));

// 显式标过眼位的旧画仍取原先的裁片。新画保留空白、双手和画面内的远景。
export function frameAsset(_raw, _stage) {
  const marked = Array.isArray(_raw.focus) && _raw.focus.length >= 2 &&
    Number.isFinite(_raw.focus[0]) && Number.isFinite(_raw.focus[1]);
  if (_raw.legacyFraming && marked) return frameOriginal(_raw, _stage);
  const bucket = Math.round(clamp(Number(_stage)||1,.52,1.8)*24);
  let entries=cache.get(_raw);
  if (!entries) { entries=new Map();cache.set(_raw,entries); }
  if (entries.has(bucket)) return entries.get(bucket);
  const raw=_raw.image,w=raw.naturalWidth,h=raw.naturalHeight;
  if (!w || !h) throw new TypeError("frameAsset requires a decoded image");
  let info;
  try { info=inspectImage(raw); } catch(e) {
    if (e.name!=="SecurityError") throw e;
    return frameOriginal(_raw,_stage);
  }
  let [fx,fy]=info.focus;
  // 许多远隔的刻线都有相似对比时，不把最亮的一小片强定为视觉中心。
  if (!marked && info.ambiguity>.015) {
    const previous=frameOriginal(_raw,_stage).framing.focusInSource;
    fx+=(previous[0]-fx)*info.ambiguity;fy+=(previous[1]-fy)*info.ambiguity;
  }
  if (marked) {fx=clamp(_raw.focus[0],0,1); fy=clamp(_raw.focus[1],0,1);}
  const ratio=w/h;
  let rw=w,rh=h,x=0,y=0;
  if (ratio<1.04 && !(_raw.faces?.length>1)) {
    // 局部对比在下半幅仍有分量时，同时保住人物手势和手持物。
    let bottom=0, total=0;
    for(let yy=0,i=0;yy<info.h;yy++) for(let xx=0;xx<info.w;xx++,i++) {
      const energy=info.saliency[i];total+=energy;if(yy/info.h>.67)bottom+=energy;
    }
    const tail=clamp((bottom/Math.max(.001,total)-.12)/.26,0,1);
    const tight=clamp(ratio / clamp(.91*(bucket/24)+.07,.80,1.06),.63,.97);
    const height=clamp(tight+.22*tail+.055,.67,.985);
    rw=Math.round(w*(.965+.025*tail)); rh=Math.round(h*height);
    x=clamp(Math.round(w*fx-rw*.48),0,w-rw);
    y=clamp(Math.round(h*fy-rh*.355),0,h-rh);
  }
  let image=raw;const k=Math.min(1,1480/Math.max(rw,rh));
  if (x||y||rw!==w||rh!==h||k<1) {
    image=document.createElement("canvas");image.width=Math.max(1,Math.round(rw*k));image.height=Math.max(1,Math.round(rh*k));
    const ctx=image.getContext("2d");ctx.imageSmoothingQuality="high";ctx.drawImage(raw,x,y,rw,rh,0,0,image.width,image.height);
    Object.defineProperties(image,{naturalWidth:{value:image.width},naturalHeight:{value:image.height},src:{value:raw.currentSrc||raw.src||""}});
  }
  const project=([u,v])=>[(u*w-x)/rw,(v*h-y)/rh];
  const result={..._raw,image,focus:project([fx,fy]),attention:info,
    framing:{sourceSize:[w,h],cropPixels:[x,y,rw,rh],focusInSource:[fx,fy]}};
  if (_raw.lights) result.lights=_raw.lights.map(p=>[...project(p),...p.slice(2)]).filter(p=>p[0]>=0&&p[0]<=1&&p[1]>=0&&p[1]<=1);
  if (_raw.faces) result.faces=_raw.faces.map(f=>{
    const [u,v,rx,ry]=Array.isArray(f)?f:[f.u,f.v,f.rx,f.ry], [px,py]=project([u,v]);
    return {...(Array.isArray(f)?{}:f),u:px,v:py,rx:rx*w/rw,ry:ry*h/rh};
  });
  entries.set(bucket,result);if(entries.size>2)entries.delete(entries.keys().next().value);
  return result;
}
