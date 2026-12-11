import { LocalFocusReveal, incomingTime, handoffLead } from "./LocalFocus.js";
import { getField,smooth } from "./Field.js";
import { quickPlate } from "./QuickFormation.js";
import { drawPreparedFormation } from "./Formation.js";
import { EfficientShader } from "./EfficientShader.js";

const canvas=(_w,_h)=>{const c=document.createElement("canvas");c.width=Math.max(1,Math.round(_w));c.height=Math.max(1,Math.round(_h));return c;};
function contain(_asset,_w,_h){
  const im=_asset.image,k=Math.min(_w/im.naturalWidth,_h/im.naturalHeight);
  const w=im.naturalWidth*k,h=im.naturalHeight*k;
  return [(_w-w)*.5,(_h-h)*.5,w,h];
}
function scatter(_field){
  const {width:w,height:h,rgba}= _field;
  return [false,true].map(night=>{
    const sheet=canvas(94,94),c=sheet.getContext("2d");
    for(const [x,y,span] of [[.3,.39,.32],[.65,.30,.32],[.64,.64,.37],[.40,.71,.27]]){
      const k=4*(Math.floor(y*h)*w+Math.floor(x*w)),cover=rgba[k+3]/255;
      if(cover<=0)continue;
      const rgb=Array.from(rgba.slice(k,k+3));
      const g=c.createRadialGradient(x*94,y*94,0,x*94,y*94,span*94);
      g.addColorStop(0,`rgba(${rgb},${cover*(night?.16:.13)})`);g.addColorStop(1,`rgba(${rgb},0)`);
      c.fillStyle=g;c.fillRect(0,0,94,94);
    }return sheet;
  });
}
function makeStudy(_asset,_plate) {
  const p=_plate||{asset:_asset,field:getField(_asset)},q=p.quick||quickPlate(p),f=q.field;
  const {width:w,height:h,edge,flow}=f,{arrival,release,bundles}=q.formation;
  const m=new Uint8Array(w*h*4);
  for(let i=0,j=0;i<edge.length;++i,j+=4){
    m[j]=Math.round(255*edge[i]);m[j+1]=Math.round(255*flow[i]);m[j+2]=Math.round(255*arrival[i]);m[j+3]=Math.round(255*release[i]);
  }
  // 三种材质共享纹理坐标。透明留边隔开相邻的毛边，避免图集采样到另一束的颜色。
  let x=2,y=2,row=0;const loc=[],width=256;
  for(const s of bundles){if(x+s.w+2>width){x=2;y+=row+4;row=0;}loc.push([x,y]);row=Math.max(row,s.h);x+=s.w+4;}
  const height=y+row+2,ink=canvas(width,3*height),ctx=ink.getContext("2d");
  const instances=bundles.map((s,i)=>{
    const [x,y]=loc[i];
    [s.ink,s.threads,s.mist].forEach((tex,k)=>ctx.drawImage(tex,x,y+k*height));
    const row=[...s.geom,x/width,y/(3*height),s.w/width,s.h/(3*height),s.u,s.v,s.arrival,s.release,
      s.vx,s.vy,s.duration,s.spin,s.txFlight,s.tyFlight,s.eye,s.angle];
    row.depth=s.depth;row.tail=s.tail;return row;
  });
  const im=_asset.image,limit=Math.min(1,1120/Math.max(im.naturalWidth,im.naturalHeight));
  const photo=canvas(im.naturalWidth*limit,im.naturalHeight*limit),pc=photo.getContext("2d");
  pc.imageSmoothingQuality="high";pc.drawImage(im,0,0,photo.width,photo.height);
  return {asset:_asset,photo,map:{width:w,height:h,data:m},ink,instances,q,
    spill:p.spill?.map(s=>s.canvas)||scatter(f)};
}

function plane(_paint,_depth){
  const c=canvas(1,1);c.className="home-art-plane";c.dataset.depth=_depth;
  c.setAttribute("aria-hidden","true");c.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;display:none";
  _paint.after(c);return c;
}

// 仅无 WebGL2 / 上下文丢失时使用：在紧凑网格上进行一次底色求值，保留同一份原画笔束。
function fallbackMaterials(_s){
  if(_s.flat)return;
  const {width:w,height:h}= _s.map;
  _s.flat=canvas(w,h);_s.fc=_s.flat.getContext("2d",{willReadFrequently:true});_s.pixels=_s.fc.createImageData(w,h);
  _s.fc.filter="blur(2.6px)";_s.fc.drawImage(_s.photo,-2,-2,w+4,h+4);_s.fc.filter="none";
  _s.fog=_s.fc.getImageData(0,0,w,h).data;
  _s.gate=canvas(w,h);_s.gc=_s.gate.getContext("2d");_s.cover=_s.gc.createImageData(w,h);_s.cover.data.fill(255);
  const ratio=Math.min(1,780/Math.max(_s.photo.width,_s.photo.height));
  _s.detail=canvas(_s.photo.width*ratio,_s.photo.height*ratio);_s.dc=_s.detail.getContext("2d");
  // 后备笔束同样分开飞行色雾、靠近画面的笔触和最后归位的细线。
  const diffuse=canvas(_s.photo.width*34/Math.max(_s.photo.width,_s.photo.height),_s.photo.height*34/Math.max(_s.photo.width,_s.photo.height));
  const dc=diffuse.getContext("2d");dc.imageSmoothingQuality="high";dc.drawImage(_s.photo,0,0,diffuse.width,diffuse.height);
  // 二维后备与 GPU 同样使用源图的笔线，网格色块的 alpha 只作归属遮罩。
  const bundles=_s.q.formation.bundles.map(s=>{
    const [u,v,du,dv]=s.geom,w=_s.photo.width,h=_s.photo.height;
    const ink=canvas(du*_s.detail.width,dv*_s.detail.height),c=ink.getContext("2d");
    c.drawImage(_s.photo,u*w,v*h,du*w,dv*h,0,0,ink.width,ink.height);
    c.globalCompositeOperation="destination-in";c.drawImage(s.ink,0,0,ink.width,ink.height);
    const tissue=canvas(ink.width,ink.height),tc=tissue.getContext("2d");
    tc.filter="blur(1px)";tc.drawImage(ink,0,0);tc.filter="none";
    const mist=canvas(s.mist.width,s.mist.height),mc=mist.getContext("2d");
    mc.drawImage(diffuse,u*diffuse.width,v*diffuse.height,du*diffuse.width,dv*diffuse.height,0,0,mist.width,mist.height);
    mc.globalCompositeOperation="destination-in";mc.drawImage(s.mist,0,0,mist.width,mist.height);
    return {...s,ink,tissue,mist};
  });
  _s.fallbackFormation={bundles};
}
function raster(_s,_t,_incoming){
  const {q,map}= _s,{width:w,height:h,rgba}=q.field;
  fallbackMaterials(_s);
  const d=_s.pixels.data,m=map.data,gate=_s.cover.data,fog=_s.fog;
  for(let k=0;k<d.length;k+=4){
    const flow=m[k+1]/255,arr=m[k+2]/255,rel=m[k+3]/255;
    let a,detail;
    if(_incoming){detail=.9*smooth(arr-handoffLead,arr-handoffLead+.045,_t)+.1*smooth(.47+.245*flow,.64+.255*flow,_t);
      a=smooth(.115+.17*flow,.34+.19*flow,_t)*(.30+.70*detail);}
    else {detail=.90*(1-smooth(rel-.045,rel,_t))+.10*(1-smooth(.052+.045*(1-flow),.185+.086*(1-flow),_t));
      a=.74*detail+.26*(1-smooth(.105+.053*(1-flow),.29+.051*(1-flow),_t));}
    const sharp=m[k]*a*detail;
    // RGB 在零 alpha 像素里没有颜色意义。按样本覆盖混合，避免透明处变成有色雾块。
    const mix=.49*detail,wa=(1-mix)*fog[k+3]/255,wb=mix*rgba[k+3]/255,cover=wa+wb;
    for(let j=0;j<3;++j)d[k+j]=cover?(wa*fog[k+j]+wb*rgba[k+j])/cover:0;
    gate[k+3]=sharp;
    d[k+3]=cover*(m[k]*a-sharp)/Math.max(.001,1-sharp*rgba[k+3]/65025);
  }
  _s.fc.putImageData(_s.pixels,0,0);_s.gc.putImageData(_s.cover,0,0);
  const c=_s.dc,dw=_s.detail.width,dh=_s.detail.height;
  c.globalCompositeOperation="copy";c.drawImage(_s.photo,0,0,dw,dh);
  c.globalCompositeOperation="destination-in";c.drawImage(_s.gate,0,0,dw,dh);
  c.globalCompositeOperation="destination-over";c.drawImage(_s.flat,0,0,dw,dh);
  return _s.detail;
}

export const withEfficientReveal = Base => class extends Base {
  constructor(_body,_paint,_measure=false){
    super(_body,_paint);this.m_eCanvas=plane(_paint,"efficient");this.m_intro=plane(_paint,"efficient-intro");
    this.m_introCtx=this.m_intro.getContext("2d");this.m_studies=new WeakMap();this.m_engine=null;
    this.m_unavailable=false;this.m_session=null;this.m_destroyed=false;
    this.m_gallery=_body.closest("[data-character-gallery]");this.m_display="";this.m_fastSize=null;this.m_sizeDirty=false;
    this.m_measureSize=(_w,_h)=>{
      if(!(_w>0&&_h>0))return;
      const gpu=!this.m_unavailable;
      // 归属网格仍小，只有最终绘制的原画和输出画布保留足够的采样点。
      // 旧上限 486px 在桌面甚至不能覆盖一个 CSS 像素，在高密度手机上尤其明显。
      const k=Math.min(devicePixelRatio||1,gpu?1.45:1.1,(gpu?1040:760)/Math.max(_w,_h),
        Math.sqrt((gpu?680000:370000)/(_w*_h)));
      const w=Math.max(1,Math.round(_w*k)),h=Math.max(1,Math.round(_h*k));
      if(this.m_fastSize?.[0]!==w||this.m_fastSize?.[1]!==h){this.m_fastSize=[w,h];this.m_sizeDirty=true;}
    };
    this.m_fastResize=new ResizeObserver(([entry])=>this.m_measureSize(entry.contentRect.width,entry.contentRect.height));
    this.m_fastResize.observe(_body);
    this.m_inspect=_measure;
    this.m_lost=e=>{
      e.preventDefault();this.m_unavailable=true;this.m_engine=null;this.m_fastSize=null;
      if(this.m_session?.frame&&!this.m_destroyed)this.render(this.m_session.frame);
    };
    this.m_eCanvas.addEventListener("webglcontextlost",this.m_lost);
  }
  setCompact(_v){this.m_isCompact=!!_v;super.setCompact(_v);}
  initFast(){
    if(!this.m_engine&&!this.m_unavailable){
      try{this.m_engine=new EfficientShader(this.m_eCanvas);}
      catch(e){this.m_unavailable=true;this.m_fastSize=null;console.warn("以二维色稿绘制低开销转场",e);}
    }
    return this.m_engine;
  }
  prime(_asset){
    if(this.m_destroyed||!_asset?.image?.naturalWidth)return null;
    let s=this.m_studies.get(_asset.image);
    if(!s){s=makeStudy(_asset,this.m_plates.get(_asset.image));this.m_studies.set(_asset.image,s);}
    const engine=this.initFast();
    if(engine) {
      try { engine.data(s); }
      catch(error) {
        this.m_unavailable=true;this.m_engine=null;this.m_fastSize=null;engine.destroy();
        console.warn("紧凑纹理未能完整上传，使用二维笔束",error);
      }
    }
    if(!this.m_engine)fallbackMaterials(s);
    return s;
  }
  sizeFast(){
    // 动画采样只用 ResizeObserver 的布局结果，避免每帧为 clientWidth 强制计算整个首屏。
    if(!this.m_fastSize)this.m_measureSize(this.m_canvas.clientWidth||1,this.m_canvas.clientHeight||1);
    if(this.m_sizeDirty){
      const [w,h]=this.m_fastSize;
      for(const c of [this.m_intro,this.m_eCanvas]){c.width=w;c.height=h;}
      this.m_sizeDirty=false;
    }
    return this.m_fastSize;
  }
  display(_mode){
    if(this.m_display===_mode)return;
    this.m_display=_mode;this.m_eCanvas.style.display=(_mode==="webgl2")?"block":"none";
    this.m_intro.style.display=(_mode==="bitmap")?"block":"none";
  }
  start(_frame){
    // 两幅色稿都准备好之前不隐藏承载当前原画的图层。通常已在控制器的
    // beforeTransition 准备完毕；若画幅刚好变化，这里也不截取低清旧帧离焦。
    const a=this.prime(_frame.from),b=this.prime(_frame.to);
    if(!a||!b)return false;
    this.m_session={to:_frame.to,from:_frame.from,a,b};
    return true;
  }
  finish(){
    if(!this.m_session)return;
    this.m_canvas.style.removeProperty("visibility");this.m_pigment.style.removeProperty("visibility");
    this.display("");this.m_session=null;
  }
  emit(_c,_frame,_backend){
    if(this.m_inspect)_c.dispatchEvent(new CustomEvent("qihai:efficient-frame",{bubbles:true,detail:{progress:_frame.progress,backend:_backend}}));
  }
  render(_frame){
    if(_frame.to&&_frame.progress>=1){
      // CSS 时钟可能比轮播的定时器早一帧到终点。此时直接呈现同一张高清落定原画。
      this.finish();return super.render({from:_frame.to,to:null,progress:0,dark:_frame.dark});
    }
    if(!this.m_isCompact||!_frame.from||!_frame.to){
      this.finish();return super.render(_frame);
    }
    const {from,to,progress:t,dark}=_frame;
    if(!this.m_session||this.m_session.to!==to||this.m_session.from!==from){
      this.finish();if(!this.start(_frame))return;
    }
    const sess=this.m_session; sess.frame=_frame;
    const [w,h]=this.sizeFast(),{a,b}=sess,ba=contain(from,w,h),bb=contain(to,w,h),ink=incomingTime(t);
    const showPaint=!this.m_gallery?.hasAttribute("data-hide-paint");
    const engine=this.m_engine;
    if(engine){
      engine.draw(a,b,ba,bb,t,ink,dark,showPaint);this.display("webgl2");this.emit(this.m_eCanvas,_frame,"webgl2");
    }else{
      const c=this.m_introCtx;
      c.clearRect(0,0,w,h);
      for(const [s,inc,box] of [[a,false,ba],[b,true,bb]]){
        c.globalAlpha=inc?smooth(.06,.72,t):1-smooth(.075,.61,t);c.drawImage(s.spill[+!!dark],0,0,w,h);
        if(inc||t<.47){c.globalAlpha=dark?.935:.975;c.drawImage(raster(s,inc?ink:t,inc),...box);}
      }
      if(showPaint){
        // 笔束会用 destination-out 收掉画布最外圈，只能操作独立笔触面。
        if(sess.brush?.width!==w||sess.brush?.height!==h)sess.brush=canvas(w,h);
        const brush=sess.brush.getContext("2d");brush.clearRect(0,0,w,h);
        for(const [s,inc,[x,y,bw,bh]] of [[a,false,ba],[b,true,bb]]){
          fallbackMaterials(s);brush.save();brush.globalAlpha=dark?.935:.975;
          drawPreparedFormation(brush,s.fallbackFormation,inc?ink:t,inc,{x,y,w:bw,h:bh},dark);brush.restore();
        }
        c.globalAlpha=1;c.drawImage(sess.brush,0,0);
      }
      c.globalAlpha=1;this.display("bitmap");this.emit(this.m_intro,_frame,"2d");
    }
    if(!sess.presented){
      if(this.m_layer)this.m_layer.hidden=true;
      this.m_canvas.style.visibility="hidden";this.m_pigment.style.visibility="hidden";sess.presented=true;
    }
  }
  destroy(){this.m_destroyed=true;this.finish();this.m_fastResize.disconnect();this.m_engine?.destroy();this.m_eCanvas.removeEventListener("webglcontextlost",this.m_lost);
    this.m_eCanvas.remove();this.m_intro.remove();super.destroy?.();}
};

export const EfficientReveal=withEfficientReveal(LocalFocusReveal);
