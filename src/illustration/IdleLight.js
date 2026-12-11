import { getField } from "./Field.js";
import { clamp, smooth, getFaceRegions, faceDistance } from "./FragmentField.js";
import { dominantHue, localHue, opticalPalette } from "./Colour.js";

const cache = new WeakMap(), sw = 94, sh = 46;
const surface = (_w,_h) => {
  const c = document.createElement("canvas");
  c.width = _w; c.height = _h; return c;
};

function highlights(_asset) {
  const image = _asset.image;
  if (cache.has(image)) return cache.get(image);
  const field = getField(_asset), { width:w, height:h, light, rgba, edge } = field;
  const faces = getFaceRegions(_asset), base = Math.min(w,h), fallback = dominantHue(rgba);
  const at = (_x,_y) => clamp(Math.round(_y),0,h-1)*w + clamp(Math.round(_x),0,w-1);
  const candidates = [];
  // 只选本来就能被看见的明边。空白天空、平涂底色和五官都不作为闪点。
  for (let y=3; y<h-3; y+=2) for (let x=3; x<w-3; x+=2) {
    const k = at(x,y), value = light[k];
    if (value < .40 || edge[k] < .24 || rgba[4*k+3] < 128) continue;
    const distance = faceDistance(faces,x/w,y/h);
    if (distance < 1.21) continue;
    const left = light[k-2], right = light[k+2], up = light[k-2*w], down = light[k+2*w];
    const gx = right-left, gy = down-up, gradient = Math.hypot(gx,gy);
    const ridge = value - (left+right+up+down)*.25;
    if (gradient < .065 || ridge < .017) continue;
    const score = (Math.min(.54,gradient)*.72 + Math.min(.35,ridge)*1.25)
      * (.38 + .62*smooth(.44,.94,value)) * smooth(.18,.74,edge[k])
      * smooth(1.15,1.58,distance);
    candidates.push({u:(x+.5)/w,v:(y+.5)/h,x,y,score,angle:Math.atan2(gy,gx)+Math.PI/2});
  }
  candidates.sort((_a,_b)=>_b.score-_a.score);
  const chosen = [];
  for (const p of candidates) {
    if (p.score < .045 || chosen.length >= 9) break;
    if (chosen.some((_q)=>Math.hypot((p.u-_q.u)*w,(p.v-_q.v)*h) < base*.134)) continue;
    const n=chosen.length, cos=Math.cos(p.angle), sin=Math.sin(p.angle);
    p.span=(n<3?.086:.060) * (1+.14*Math.sin(p.x+p.y));
    p.phase=(p.x*.129+p.y*.31+n*1.91) % (2*Math.PI);
    p.period=4.8 + ((p.x*7+p.y*13)%35)*.11;
    const hue=localHue(rgba,w,h,p.u,p.v,fallback);
    p.palettes=[opticalPalette(hue,p.phase,false),opticalPalette(hue,p.phase,true)];
    // 沿亮部走五小步，法向上寻找原作已有的反光折线。
    p.line=[-1,-.48,0,.48,1].map((_s)=>{
      const d=_s*p.span*base*.36;
      let normal=0, best=-1;
      if (_s!==0) for (let k=-3;k<=3;k++) {
        const k0=k*.42, i=at(p.x+cos*d-sin*k0,p.y+sin*d+cos*k0);
        const brightness=light[i]-.045*Math.abs(k0);
        if (brightness>best) {normal=k0;best=brightness;}
      }
      return [sw*.5 + d/(p.span*base)*sw, sh*.5+normal/(p.span*base)*sw*.68];
    });
    chosen.push(p);
  }
  const baked=[false,true].map((_dark)=>{
    const film=surface(sw,Math.max(1,chosen.length)*sh);
    const c=film.getContext("2d");
    chosen.forEach((_p,_index)=>{
      const {body,edge:rim,shine}=_p.palettes[Number(_dark)];
      c.save(); c.translate(0,_index*sh);
      const glow=c.createRadialGradient(sw*.5,sh*.5,0,sw*.5,sh*.5,sh*.47);
      glow.addColorStop(0,`rgba(${rim},${_dark ? .48 : .30})`);
      glow.addColorStop(.38,`rgba(${body},${_dark ? .27 : .17})`);
      glow.addColorStop(1,`rgba(${body},0)`); c.fillStyle=glow; c.fillRect(0,0,sw,sh);
      const path = new Path2D(), points=_p.line;
      path.moveTo(...points[0]);
      for (let i=1;i<points.length-1;i++) path.quadraticCurveTo(...points[i],(points[i][0]+points[i+1][0])*.5,(points[i][1]+points[i+1][1])*.5);
      path.lineTo(...points.at(-1)); c.lineCap="round";
      const gradient=c.createLinearGradient(sw*.12,0,sw*.88,0);
      gradient.addColorStop(0,`rgba(${rim},0)`); gradient.addColorStop(.23,`rgba(${body},.41)`);
      gradient.addColorStop(.51,`rgba(${shine},.86)`); gradient.addColorStop(.79,`rgba(${rim},.37)`);
      gradient.addColorStop(1,`rgba(${body},0)`);
      c.strokeStyle=gradient; c.lineWidth=3.3;c.globalAlpha=.43;c.stroke(path);
      c.lineWidth=1.45;c.globalAlpha=1;c.stroke(path);c.restore();
    });
    return film;
  });
  const result={chosen,baked};
  cache.set(image,result);
  return result;
}

export class IdleLight {
  constructor(_canvas) {
    this.m_canvas=_canvas;
    this.m_ctx=_canvas.getContext("2d"); this.m_frame=null; this.m_timer=0;
    this.m_visible=true; this.m_dirty=[]; this.m_dead=false;
    this.m_wake=()=>{this.schedule(true);};
    this.m_observer=new IntersectionObserver(([_entry])=>{
      this.m_visible=!!_entry?.isIntersecting; this.schedule(true);
    });
    this.m_observer.observe(_canvas);
    document.addEventListener("visibilitychange",this.m_wake);
    this.m_resize=new ResizeObserver(this.m_wake);
    this.m_resize.observe(_canvas);
  }

  set(_frame) {
    this.m_frame=_frame;
    this.schedule(true);
  }

  schedule(_immediate) {
    clearTimeout(this.m_timer);
    this.m_timer=0;
    if (this.m_dead || !this.m_ctx || !this.m_frame || !this.m_visible || document.hidden) return;
    if (_immediate) this.paint(performance.now());
    const f=this.m_frame;
    if (!f.reduced && (!f.to || f.progress<=0 || f.progress>=1)) {
      // 稳态只更新这一小层；图片本身和所有转场粒子均保持静止。
      this.m_timer=setTimeout(()=>{this.schedule(true);},83);
    }
  }

  paint(_now) {
    const c=this.m_ctx, canvas=this.m_canvas;
    const w=canvas.clientWidth, h=canvas.clientHeight, dpr=Math.min(window.devicePixelRatio||1,1.5);
    const pw=Math.max(1,Math.round(w*dpr)), ph=Math.max(1,Math.round(h*dpr));
    c.resetTransform();
    if (canvas.width!==pw || canvas.height!==ph) {canvas.width=pw;canvas.height=ph;}
    else for (const box of this.m_dirty) c.clearRect(...box);
    this.m_dirty=[];
    const {from,to,progress:p,dark,reduced}=this.m_frame;
    const arrival=smooth(.70,.978,p), leave=1-smooth(.008,.145,p);
    const asset=to&&arrival>0?to:from, strength=to?Math.max(arrival,leave):1;
    if (!asset?.image?.naturalWidth || strength<.007 || !w || !h) return;
    const {chosen,baked}=highlights(asset);
    const image=asset.image;
    const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
    const iw=scale*image.naturalWidth, ih=scale*image.naturalHeight, base=Math.min(iw,ih);
    chosen.forEach((_p,_i)=>{
      const phase=_now*(2*Math.PI/(_p.period*1000))+_p.phase;
      const breath=reduced?.39:.5+.5*Math.sin(phase);
      const intensity=(.13+.87*Math.pow(breath,1.8)) * (dark?.91:.77) * strength;
      const x=(w-iw)*.5+_p.u*iw,y=(h-ih)*.5+_p.v*ih;
      const wide=_p.span*base, high=wide*sh/sw;
      const cs=Math.cos(_p.angle),sn=Math.sin(_p.angle);
      const rx=(Math.abs(cs)*wide+Math.abs(sn)*high)*.5+2, ry=(Math.abs(sn)*wide+Math.abs(cs)*high)*.5+2;
      const margin=Math.min(x-rx,y-ry,w-x-rx,h-y-ry);
      if (margin<=1) return;
      const a=intensity*smooth(1,12,margin);
      this.m_dirty.push([Math.floor((x-rx)*dpr)-1,Math.floor((y-ry)*dpr)-1,Math.ceil(rx*2*dpr)+4,Math.ceil(ry*2*dpr)+4]);
      c.setTransform(cs*dpr,sn*dpr,-sn*dpr,cs*dpr,x*dpr,y*dpr);
      c.globalAlpha=a;
      c.drawImage(baked[Number(!!dark)],0,_i*sh,sw,sh,-wide*.5,-high*.5,wide,high);
      // 局部光泽在同一根亮边上行走，尖峰错开。其余区域持续保留原来的笔触。
      if (_i<5 && a>.36) {
        const drift=reduced?0:Math.sin(phase*.76)*.63;
        const i=drift>=0?2:1, n=drift>=0?drift:1+drift;
        const p0=_p.line[i],p1=_p.line[i+1];
        const px=((p0[0]+(p1[0]-p0[0])*n)/sw-.5)*wide;
        const py=((p0[1]+(p1[1]-p0[1])*n)/sh-.5)*high;
        const palette=_p.palettes[Number(!!dark)], half=Math.max(1.4,wide*.094);
        c.save();c.translate(px,py);c.globalAlpha=a*.84;
        c.strokeStyle=`rgb(${palette.shine})`;c.lineWidth=Math.min(1.05,Math.max(.55,wide*.024));
        c.beginPath();c.moveTo(-half,0);c.lineTo(half,0);c.stroke();
        if (dark && _i<2 && breath>.78) {
          c.globalAlpha=(breath-.78)/.22*a*.66;
          c.beginPath();c.moveTo(0,-half*.46);c.lineTo(0,half*.46);c.stroke();
        }
        c.restore();
      }
    });
    c.globalAlpha=1; c.resetTransform();
  }

  destroy() {
    this.m_dead=true;
    clearTimeout(this.m_timer); this.m_observer.disconnect(); this.m_resize.disconnect();
    document.removeEventListener("visibilitychange",this.m_wake);
    this.m_frame=null;this.m_dirty=[];
    if (this.m_ctx) {this.m_ctx.resetTransform();this.m_ctx.clearRect(0,0,this.m_canvas.width,this.m_canvas.height);}
  }
}
