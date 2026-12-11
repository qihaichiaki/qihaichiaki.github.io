import { getField as getOriginal, smooth, clamp, sampleField } from "./ContourField.js";
import { interestAt } from "./Attention.js";
export { smooth, clamp, sampleField };
const cache = new WeakMap();

export function getField(_asset) {
  const old=getOriginal(_asset), info=_asset.attention;
  if (!info) return old;
  if(cache.has(_asset)) return cache.get(_asset);
  const {width:w,height:h,rgba}=old, edge=new Float32Array(w*h), subject=new Float32Array(w*h), boundary=new Float32Array(w*h);
  const [sw,sh]=_asset.framing.sourceSize,[left,top,rw,rh]=_asset.framing.cropPixels;
  for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i++) {
    const u=(x+.5)/w,v=(y+.5)/h,sx=(left+u*rw)/sw,sy=(top+v*rh)/sh;
    const s=interestAt(info,sx,sy), junction=interestAt(info,sx,sy,info.junction);
    const f=Math.exp(-.5*((u-old.fx)/.135)**2-.5*((v-old.fy)/.15)**2);
    const d=Math.min(x,y,w-1-x,h-1-y)/Math.min(w,h);
    const contour=Math.hypot((u-.50)/.55,(v-.51)/.55) + .029*Math.sin(11*u-4*v);
    // 限制新增的不透明度。只有与旧轮廓相连的像素才向外延展；相框和屏风长边不会整条印在页面上。
    const guard=smooth(.032,.245,d)*(1-smooth(.78,1.23,contour))*
      smooth(.018,.40,old.edge[i]+.13*f*smooth(.055,.21,d));
    const clarity=clamp(.81*s+.44*f), alpha=smooth(0,8,rgba[i*4+3]);
    // 有结构的局部向原有柔边外延伸；反光、领口、枝梢和倒影允许断开再连接。
    const k=i*4, high=Math.max(rgba[k],rgba[k+1],rgba[k+2]), low=Math.min(rgba[k],rgba[k+1],rgba[k+2]);
    // 霞云和墨色山体的明度变化小；连贯的深色彩层和有方向交叉的刀痕也属于画作主体。
    const pigment=smooth(.26,.65,(high-low)/Math.max(28,high)) * (1-smooth(.35,.66,old.light[i]));
    const retain=Math.max(s,.95*f,.93*junction,.96*pigment);
    edge[i]=clamp((old.edge[i]*(.53+.47*retain) + (1-old.edge[i])*guard*Math.max(clarity,.72*pigment))*alpha);
    const detail=.75*junction*s*smooth(.067,.17,d)*(1-smooth(.75,1.19,contour))*
      Math.max(f, .42*smooth(.035,.40,old.edge[i]));
    edge[i]+=alpha*(1-edge[i])*detail;
    subject[i]=clamp(Math.max(old.subject[i]*(.57+.43*s),guard*clarity,detail) * rgba[i*4+3]/255);
  }
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++) {
    const dx=edge[i+(x+1<w?1:0)]-edge[i-(x>0?1:0)],dy=edge[i+(y+1<h?w:0)]-edge[i-(y>0?w:0)];
    boundary[i]=clamp(Math.hypot(dx,dy)*1.6+2*edge[i]*(1-edge[i]));
  }
  const field={...old,edge,subject,boundary};cache.set(_asset,field);return field;
}
