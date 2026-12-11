import { IdleLight } from "./IdleLight.js";
import { getField, smooth } from "./Field.js";

const studies = new WeakMap();

// 从轮廓附近挑选有层次的笔触。烘焙的是局部色彩与明暗的起伏，亮起来仍能看到原画线条。
function reflectedLight(_asset) {
  const f = getField(_asset);
  if (studies.has(f)) return studies.get(f);
  const { width: w, height: h, edge, light, rgba, fx, fy } = f;
  const base = Math.min(w, h), sites = [], chosen = [];
  for (let y = 3; y < h-3; y+=2) for (let x=3; x<w-3; x+=2) {
    const i = y*w+x, a=edge[i], z=light[i];
    if (a < .24 || a > .91 || z < .44 || Math.hypot((x/w-fx)*w/base, (y/h-fy)*h/base) < .20) continue;
    const dx = light[i+2]-light[i-2], dy = light[i+2*w]-light[i-2*w];
    const chroma = Math.max(rgba[4*i],rgba[4*i+1],rgba[4*i+2])-Math.min(rgba[4*i],rgba[4*i+1],rgba[4*i+2]);
    sites.push({x,y,score:(.36+chroma/250)*(.08+Math.hypot(dx,dy))*(.5+.5*z)*Math.sin(a*Math.PI)});
  }
  sites.sort((a,b)=>b.score-a.score);
  for (const site of sites) {
    if (chosen.length===5) break;
    if (chosen.some(p=>Math.hypot(p.x-site.x,p.y-site.y)<base*.23)) continue;
    const r = Math.max(4,Math.round(base*.145)), x0=Math.max(0,site.x-r), y0=Math.max(0,site.y-r);
    const cw=Math.min(w,x0+2*r+1)-x0, ch=Math.min(h,y0+2*r+1)-y0;
    const textures = [false,true].map(night=>{
      const c=document.createElement("canvas"); c.width=cw; c.height=ch;
      const ctx=c.getContext("2d"), pixels=ctx.createImageData(cw,ch);
      for(let y=0;y<ch;y++) for(let x=0;x<cw;x++) {
        const u=x+x0, v=y+y0, i=v*w+u, k=(y*cw+x)*4;
        if (u<2 || v<2 || u>=w-2 || v>=h-2) continue;
        const a=edge[i], z=light[i];
        const contrast = z-.25*(light[i-2]+light[i+2]+light[i-w*2]+light[i+w*2]);
        const dist=Math.hypot(u-site.x,v-site.y)/r;
        const strength=(1-smooth(.11,1,dist)) * smooth(.065,.5,a) * (.23+.77*smooth(-.015,.14,contrast)) * smooth(.32,.93,z);
        for(let chn=0;chn<3;chn++) pixels.data[k+chn]=night
          ? rgba[4*i+chn]*.50+[247,243,255][chn]*.50
          : z*255+(rgba[4*i+chn]-z*255)*1.42+12;
        pixels.data[k+3]=Math.round(strength*(night?128:107));
      }
      ctx.putImageData(pixels,0,0);
      return c;
    });
    chosen.push({...site,u:x0/w,v:y0/h,uw:cw/w,vh:ch/h,textures});
  }
  studies.set(f,chosen);
  return chosen;
}

export class SurfaceLight extends IdleLight {
  paint(_now) {
    super.paint(_now);
    const { from,to,progress:p,dark,reduced } = this.m_frame;
    const asset=to && p>.80 ? to : from;
    const strength=to ? Math.max(1-smooth(.015,.13,p),smooth(.80,.98,p)) : 1;
    if (!asset || strength<.015) return;
    const image=asset.image, c=this.m_ctx, w=c.canvas.width,h=c.canvas.height;
    const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
    const iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
    c.save();
    for (const spot of reflectedLight(asset)) {
      const x=(w-iw)*.5+spot.u*iw,y=(h-ih)*.5+spot.v*ih,sw=spot.uw*iw,sh=spot.vh*ih;
      const breath=reduced ? .48 : .5+.5*Math.sin(_now/(1300+spot.x*11)+spot.y*.24);
      c.globalAlpha=strength*(.10+.78*breath*breath);
      c.drawImage(spot.textures[+!!dark],x,y,sw,sh);
      this.m_dirty.push([Math.floor(x)-2,Math.floor(y)-2,Math.ceil(sw)+4,Math.ceil(sh)+4]);
    }
    c.restore();
  }
}
