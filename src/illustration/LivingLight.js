import { SurfaceLight } from "./SurfaceLight.js";
import { getField, smooth } from "./Field.js";
import { getFaceRegions, faceDistance } from "./FragmentField.js";
import { dominantHue, localHue, opticalPalette } from "./Colour.js";

export const livingPeriodMs = 7600;
const tau = Math.PI * 2, studies = new WeakMap(), tile = 72;
const fract = _n => _n - Math.floor(_n);
const cap = (_n, _min, _max) => Math.max(_min, Math.min(_max, _n));
const ambientColours = new WeakMap();

// 以肩部附近为支点，身体先舒展，重心稍后横移。所有绘画平面共用一次合成变换。
// 从连续闭合的曲线同时采样位置和斜率，经过周期接点时仍以原来的速度运动。
const poses = Array.from({ length: 65 }, (_, i) => {
  const t = i / 64 * tau, s = Math.sin(t), q = 1 - Math.cos(t);
  const x = 2.25 * s + .48 * Math.sin(2 * t), y = -4.35 * s - 1.55 * q + .68 * Math.sin(2 * t);
  const roll = .27 * s - .09 * q, shear = .13 * Math.sin(2 * t) - .05 * s;
  return { transform: `translate3d(${x}px,${y}px,0) rotate(${roll}deg) skewX(${shear}deg) scale(${1-.0012*s},${1+.004*s+.0008*q})` };
});

function canvas(_w, _h = _w) {
  const element = document.createElement("canvas");
  element.width = _w; element.height = _h;
  return element;
}

function tint(_rgb, _pigment, _mix) {
  return _rgb.map((_v, _i) => Math.round(_v + (_pigment[_i] - _v) * _mix));
}

// 染色来自一小块真实轮廓。法向渐变使发丝、花瓣和织物各自在原画中的缺口保留下来。
function bakeAir(_f, _p, _pal, _dark) {
  const { width:w, height:h, rgba, edge, light } = _f;
  const seed = canvas(tile), ctx = seed.getContext("2d"), dots = ctx.createImageData(tile,tile);
  const radius = _p.size * Math.min(w,h);
  for (let y=0; y<tile; ++y) for (let x=0; x<tile; ++x) {
    const dx=(x+.5)/tile-.5, dy=(y+.5)/tile-.5;
    const gx=Math.floor(_p.x+dx*radius), gy=Math.floor(_p.y+dy*radius);
    if (gx<1 || gx>=w-1 || gy<1 || gy>=h-1) continue;
    const i=gy*w+gx, off=4*(y*tile+x);
    const inward=cap(Math.round(gy-_p.ny*3),0,h-1)*w+cap(Math.round(gx-_p.nx*3),0,w-1);
    const outward=cap(Math.round(gy+_p.ny*3),0,h-1)*w+cap(Math.round(gx+_p.nx*3),0,w-1);
    const ridge=Math.max(0,edge[inward]-edge[outward]);
    const visibility=1-smooth(.22,.48,Math.hypot(dx,dy));
    const energy=visibility*(.20+.80*smooth(.10,.83,ridge))*(.48+.52*light[i])*
      smooth(.06,.52,edge[i])*(1-smooth(.78,1,edge[i]));
    if (energy<.001) continue;
    for (let c=0;c<3;++c) dots.data[off+c]=rgba[i*4+c]*(_dark?.34:.46)+_pal.body[c]*(_dark?.66:.54);
    dots.data[off+3]=energy*255;
  }
  ctx.putImageData(dots,0,0);
  const fog=canvas(tile), c=fog.getContext("2d");
  c.filter="blur(3px)"; c.drawImage(seed,0,0);
  c.filter="blur(1.1px)"; c.globalAlpha=.36; c.drawImage(seed,0,0);
  return fog;
}

function bakeDust(_palette, _dark) {
  const size=32, half=size*.5, sheet=canvas(size*2,size), c=sheet.getContext("2d");
  for (let j=0;j<2;++j) {
    c.save(); c.translate(half+size*j,half); c.scale(1,j?.76:.93);
    const tintBody=_dark?_palette.body:tint(_palette.body,[79,100,172],.27);
    const halo=c.createRadialGradient(0,0,0,0,0,half-1);
    halo.addColorStop(0,`rgba(${_palette.edge},.84)`);
    halo.addColorStop(.19,`rgba(${tintBody},.69)`);
    halo.addColorStop(.50,`rgba(${tintBody},.25)`);
    halo.addColorStop(1,`rgba(${tintBody},0)`);
    c.fillStyle=halo; c.fillRect(-half,-half,size,size);
    if (j) {
      // 水汽中偶尔有侧光穿过细屑，只在一侧显出很短的彩边。
      c.beginPath(); c.moveTo(-3.8,.3); c.quadraticCurveTo(-.8,-2.8,3.2,-1.1);
      c.quadraticCurveTo(.8,1.2,-3.8,.3); c.fillStyle=`rgb(${_palette.shine})`;c.fill();
    }
    c.restore();
  }
  return sheet;
}

function study(_asset) {
  const f = getField(_asset);
  if (studies.has(f)) return studies.get(f);
  const { width:w,height:h,edge,light,rgba,fx,fy }=f, base=Math.min(w,h), probes=[];
  const faces=getFaceRegions(_asset), fallback=dominantHue(rgba);
  const stride=2, offset=Math.max(2,Math.round(base*.026));
  for (let y=offset+1;y<h-offset-1;y+=stride) for (let x=offset+1;x<w-offset-1;x+=stride) {
    const k=y*w+x, a=edge[k], u=(x+.5)/w, v=(y+.5)/h;
    if (a<.20 || a>.78 || faceDistance(faces,u,v)<1.28) continue;
    const dx=edge[k-offset]-edge[k+offset], dy=edge[k-offset*w]-edge[k+offset*w], grad=Math.hypot(dx,dy);
    if (grad<.078) continue;
    const chroma=Math.max(rgba[4*k],rgba[4*k+1],rgba[4*k+2])-Math.min(rgba[4*k],rgba[4*k+1],rgba[4*k+2]);
    const g=Math.hypot(light[k-2]-light[k+2],light[k-2*w]-light[k+2*w]);
    const nx=dx/grad, ny=dy/grad;
    const radial=((u-fx)*w*nx+(v-fy)*h*ny)/base;
    if (radial<-.045) continue;
    const s=grad*(.38+.54*light[k]+.19*g)*(.64+.36*smooth(5,94,chroma))*
      (.42+.58*smooth(-.045,.22,radial))*(.76+.24*Math.sin(Math.PI*a));
    probes.push({x,y,u,v,nx,ny,s});
  }
  probes.sort((a,b)=>b.s-a.s);
  const chosen=[];
  for (const p of probes) {
    if (chosen.length===5) break;
    if (chosen.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<base*.27)) continue;
    const n=chosen.length;
    p.phase=fract(p.x*.009+p.y*.0075+n*.177);
    p.size=.48+.12*Math.sin(n*1.5+p.phase*tau);
    const hue=localHue(rgba,w,h,p.u,p.v,fallback);
    p.material=[false,true].map(dark=>{
      const pal=opticalPalette(hue,p.phase*tau,dark);
      return { mist:bakeAir(f,p,pal,dark), dust:bakeDust(pal,dark) };
    });
    chosen.push(p);
  }
  studies.set(f,chosen);
  return chosen;
}

// 远景沿用原首页的散景和运动，只让它从当前插画借光。亮度以近景人物为上限。
function distantColour(_asset,_dark) {
  const f=getField(_asset); let both=ambientColours.get(f);
  if (!both) {
    const first=dominantHue(f.rgba), second=dominantHue(f.rgba,first);
    const hues=[first,second,...study(_asset).slice(0,2).map(s=>localHue(f.rgba,f.width,f.height,s.u,s.v,first))];
    while (hues.length<4) hues.push(second);
    both=[false,true].map(night=>hues.map((h,i)=>{
      const pal=opticalPalette(h,i*.8,night);
      return tint(pal.body,night?[160,171,211]:[137,149,192],night?.16:.19);
    }));
    ambientColours.set(f,both);
  }
  return both[+!!_dark];
}

export class LivingLight extends SurfaceLight {
  constructor(_canvas) {
    super(_canvas);
    this.m_group=_canvas.closest(".living-art");
    this.m_gallery=_canvas.closest("[data-character-gallery]");
    this.m_motion=this.m_group?.animate(poses,{duration:livingPeriodMs,iterations:Infinity,easing:"linear"});
    if (this.m_motion) { this.m_motion.id="qihai-living-pose"; this.m_motion.pause(); }
    this.m_isRunning=null;
  }

  schedule(_immediate) {
    clearTimeout(this.m_timer);this.m_timer=0;
    const visible=!this.m_dead && this.m_ctx && this.m_frame && this.m_visible && !document.hidden;
    const run=!!(visible && !this.m_frame.reduced);
    if (run!==this.m_isRunning) {
      this.m_isRunning=run;
      this.m_gallery?.toggleAttribute("data-living-paused",!run);
      if (run) this.m_motion?.play(); else this.m_motion?.pause();
    }
    if (!visible) return;
    // 稳态只更新这层局部光。人物起伏由浏览器合成线程采样，转场进度仍由首页统一驱动。
    if (_immediate) this.paint(this.m_motion?.currentTime??0);
    if (run && (!this.m_frame.to || this.m_frame.progress<=0 || this.m_frame.progress>=1)) {
      this.m_timer=setTimeout(()=>this.schedule(true),75);
    }
  }

  paint(_now) {
    const {from,to,progress:p,dark,reduced}=this.m_frame;
    const clock=reduced?0:_now;
    super.paint(clock);
    if (!from || !this.m_canvas.clientWidth || !this.m_canvas.clientHeight) return;
    const mix=to?Math.round(smooth(.12,.86,p)*18)/18:0;
    if (!this.m_ambient || this.m_ambient.from!==from || this.m_ambient.to!==to ||
      this.m_ambient.dark!==dark || this.m_ambient.mix!==mix) {
      const first=distantColour(from,dark), second=to&&mix>0?distantColour(to,dark):first;
      const names=["--living-near-colour","--living-far-colour","--living-side-colour","--living-deep-colour"];
      first.forEach((rgb,i)=>this.m_gallery?.style.setProperty(names[i],`rgb(${tint(rgb,second[i],mix)} / ${dark?.73:.80})`.replaceAll(","," ")));
      this.m_ambient={from,to,dark,mix};
    }
    const c=this.m_ctx, w=c.canvas.width,h=c.canvas.height, time=fract(clock/livingPeriodMs);
    const draw=(_asset,_strength)=>{
      if (!_asset || _strength<.012) return;
      const im=_asset.image, scale=Math.min(w/im.naturalWidth,h/im.naturalHeight);
      const iw=im.naturalWidth*scale, ih=im.naturalHeight*scale, base=Math.min(iw,ih);
      const left=(w-iw)*.5,top=(h-ih)*.5;
      for (const [n,site] of study(_asset).entries()) {
        const x=left+site.u*iw, y=top+site.v*ih, {nx,ny}=site;
        const mat=site.material[+!!dark], t=(time+site.phase)*tau;
        const tangent=nx>.1?1:-1, tx=ny*tangent,ty=-nx*tangent;
        const breath=.5+.5*Math.sin(t), along=(.010+.009*breath)*base;
        const dirty=(_cx,_cy,_size)=>{
          if (_size<=0) return;
          this.m_dirty.push([Math.floor(_cx-_size*.5)-2,Math.floor(_cy-_size*.5)-2,Math.ceil(_size)+4,Math.ceil(_size)+4]);
        };
        for (let j=0;j<2;++j) {
          const depth=j?.021:.069, dx=(depth+(j?.008:.017)*breath)*base;
          const gx=x+dx*nx+along*tx, gy=y+dx*ny+along*ty;
          // 渲染矩形在画布内完整收光，薄雾碰到舞台边缘时不会形成截线。
          const dim=Math.min(site.size*base*(j?.92:1.37),Math.min(gx,w-gx,gy,h-gy)*2-4);
          if (dim<14) continue;
          c.globalAlpha=_strength*(dark?.55:.63)*(j?.75:1)*(.44+.56*breath);
          c.drawImage(mat.mist,gx-dim*.5,gy-dim*.5,dim,dim);dirty(gx,gy,dim);
        }
        // 一部分散射在原位附近，少量凝成浮尘，沿此处轮廓的外法向和切线离开。
        for (let j=0;j<(n<3?3:2);++j) {
          const q=fract(time+site.phase+j*.373), pulse=Math.sin(Math.PI*q)**1.65;
          const near=(n+j)%3===0, d=base*(.008+q*(near?.14:.096));
          const curve=base*(.015*(j-1)+q*q*(near?.059:.036)+Math.sin(q*Math.PI)*.013);
          const px=x+nx*d+tx*curve,py=y+ny*d+ty*curve-q*q*base*.028;
          const dia=base*(near?.021:.034)*(.74+.40*q)*(1-.2*n/5);
          const margin=Math.min(px,w-px,py,h-py)-dia*.5;
          if (margin<0) continue;
          c.globalAlpha=_strength*pulse*(near?(dark?.78:.71):(dark?.47:.53))*smooth(0,8,margin);
          c.save();c.translate(px,py);c.rotate(Math.atan2(ty,tx)+.5*q);
          c.drawImage(mat.dust,near?32:0,0,32,32,-dia*.5,-dia*.5,dia,dia);c.restore();
          dirty(px,py,dia*1.41);
        }
      }
    };
    c.save();
    draw(from,to?1-smooth(.025,.42,p):1);
    if (to) draw(to,smooth(.46,.96,p));
    c.restore();
  }

  destroy() {
    super.destroy();this.m_motion?.cancel();this.m_gallery?.removeAttribute("data-living-paused");
  }
}
