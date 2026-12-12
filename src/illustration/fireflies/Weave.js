import { gridWidth, gridHeight } from "../../sky/Flow.js";
import { starRGB } from "../../sky/Starlight.js";
import { smooth } from "../Field.js";
import * as Release from "./Release.js";
import * as Landing from "./Landing.js";
import * as Particles from "./Particles.js";
import { paint } from "./Paint.js";

const pad = .21;
const vertex = `#version 300 es
out vec2 uv;
uniform float margin;
void main(){
  vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position=vec4(q*2.-1.,0.,1.);
  uv=.5+(q-.5)*vec2(1.,-1.)*(1.+2.*margin);
}`;

// 多通道周期噪声。采样随空间连续移动，回拖到同一时间也会回到原来那一笔。
function noiseMap() {
  const data=new Uint8Array(256*256*4);
  let seed=401;
  for (let i=0;i<data.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  return data;
}

// 只在画幅、图对变化时上传。颜色、轮廓和聚焦点与静态插画共用同一个裁片。
function stagePlate(asset, reveal, w, h) {
  const {stable,field}=reveal.prepare(asset,false);
  const sw=reveal.m_canvas.width, sh=reveal.m_canvas.height;
  const dw=stable.canvas.width, dh=stable.canvas.height;
  const ox=Math.round((sw-dw)/2), oy=Math.round((sh-dh)/2);
  const canvas=document.createElement("canvas");
  canvas.width=w; canvas.height=h;
  const ctx=canvas.getContext("2d");
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(stable.canvas,ox*w/sw,oy*h/sh,dw*w/sw,dh*h/sh);
  return {canvas,focus:[(ox+dw*field.fx)/sw,(oy+dh*field.fy)/sh]};
}

export function createWeave(host,reveal,onLoss) {
  const light=reveal.m_canvas, original=reveal.m_layer;
  if (!reveal.m_ctxCrisp) return null;
  const canvas=document.createElement("canvas");
  const gl=canvas.getContext("webgl2",{alpha:true,depth:false,stencil:false,antialias:false,premultipliedAlpha:true});
  if (!gl) return null;
  canvas.className="firefly-plane";
  canvas.setAttribute("aria-hidden","true");
  canvas.style.cssText=`inset:${-100*pad}%;width:${100+200*pad}%;height:${100+200*pad}%`;

  canvas.hidden=true;
  const ink=document.createElement("span");
  ink.className="firefly-ink";
  let still=null, lastMix=-1, lastLight=-1;

  // 原画底光可透过半透明轮廓。趁新旧底光都退尽时换图，随后只调合成权重。
  function handoff(t,dark) {
    const incoming=t>=.40, asset=incoming?newArt:oldArt;
    if (still?.asset!==asset || still.dark!==dark) {
      reveal.render({from:asset,to:null,progress:0,dark});
      still={asset,dark,opacity:Number(original.style.opacity)};
      lastMix=-1;
    }
    const glow=incoming?smooth(.48,.86,t):1-smooth(.02,.36,t);
    if (glow!==lastLight) {
      light.style.opacity=glow;
      lastLight=glow;
    }
    // 最后一批粒子在 .913 前落定。高清细节接手时，底光和上层浮尘始终各画一次。
    const mix=incoming?smooth(.915,.985,t):1-smooth(0,.04,t);
    if (mix!==lastMix) {
      original.style.opacity=still.opacity*mix;
      canvas.style.opacity=1-mix;
      canvas.classList.toggle("is-blending",mix>0 && mix<1);
      lastMix=mix;
    }
    return mix;
  }
  function rest() {
    canvas.hidden=true;
    if (still) original.style.opacity=still.opacity;
    light.style.removeProperty("opacity");
    still=null;
    lastMix=lastLight=-1;
  }
  const resources=[];
  function own(handle,free) {
    if (!handle) throw new Error("流萤无法分配 WebGL 资源");
    resources.push(()=>free.call(gl,handle));
    return handle;
  }
  function dispose() {
    canvas.removeEventListener("webglcontextlost",onLoss);
    rest();
    if (ink.parentNode) ink.replaceWith(original);
    gl.useProgram(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    while(resources.length) resources.pop()();
    canvas.remove();
  }
  // 各通道固定共用六个纹理单元，逐帧只更新风场和落点。
  function texture(unit,filter=gl.LINEAR,wrap=gl.CLAMP_TO_EDGE) {
    const tex=own(gl.createTexture(),gl.deleteTexture);
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST?gl.NEAREST:gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
    return tex;
  }
  function target(tex) {
    const fbo=own(gl.createFramebuffer(),gl.deleteFramebuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    return fbo;
  }
  function allocate(fbo,unit,width,height) {
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("流萤纹理不可用");
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  function layer(vs,fs,samplers,uniforms) {
    const program=own(gl.createProgram(),gl.deleteProgram);
    for (const [type,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
      const shader=gl.createShader(type);
      if (!shader) throw new Error("流萤无法创建着色器");
      gl.shaderSource(shader,code);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      const log=gl.getAttachedShaders(program)?.map(s=>gl.getShaderInfoLog(s)).join("");
      throw new Error(log || gl.getProgramInfoLog(program) || "流萤着色器链接失败");
    }
    gl.useProgram(program);
    for (const [key,unit] of Object.entries(samplers)) {
      gl.uniform1i(gl.getUniformLocation(program,key),unit);
    }
    const result={program};
    for (const name of uniforms) result[name]=gl.getUniformLocation(program,name);
    return result;
  }
  function particles(incoming) {
    const code=shader=>incoming?shader.replace("#version 300 es","#version 300 es\n#define GATHER"):shader;
    const samplers={oldArt:0,newArt:1,wind:3};
    if (!incoming) samplers.releaseMap=5;
    const pass=layer(code(Particles.vertex),code(Particles.fragment),samplers,
      ["pad","eyes","frame","stage","pixel","night","t","small","stir","azure","rose"]);
    gl.uniform1f(pass.pad,pad);
    gl.uniform3fv(pass.azure,starRGB(0));
    gl.uniform3fv(pass.rose,starRGB(3));
    return pass;
  }

  const eyes=new Float32Array(4);
  const size=112;
  let release,landing,painting,scatter,gather,deposits,releaseMap;
  let oldArt,newArt,width=0,height=0;
  try {
    canvas.addEventListener("webglcontextlost",onLoss,{once:true});
    release=layer(Release.vertex,Release.fragment,{art:0,grain:2},["focus"]);
    landing=layer(Landing.vertex,Landing.fragment,{},["focal","t"]);
    painting=layer(vertex,paint,{paintA:0,paintB:1,grain:2,deposits:4,releaseMap:5},
      ["margin","ratio","night","clock","gaze"]);
    gl.uniform1f(painting.margin,pad);
    scatter=particles(false);
    gather=particles(true);

    texture(0,gl.LINEAR_MIPMAP_LINEAR);
    texture(1,gl.LINEAR_MIPMAP_LINEAR);
    texture(2,gl.LINEAR,gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,noiseMap());
    texture(3,gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGB32F,gridWidth,gridHeight);
    deposits=target(texture(4));
    allocate(deposits,4,size,size);
    releaseMap=target(texture(5));
    original.before(ink);
    ink.append(original,canvas);
  } catch (error) {
    dispose();
    throw error;
  }

  function prepare(from,to) {
    if (oldArt===from && newArt===to) return;
    const w=host.clientWidth,h=host.clientHeight;
    if (!w || !h) throw new Error("插画暂不可见");
    const resolution=Math.min(devicePixelRatio,1.75,992/Math.max(w,h));
    const nextW=Math.max(1,Math.round(w*resolution)),nextH=Math.max(1,Math.round(h*resolution));
    if (width!==nextW || height!==nextH) {
      width=nextW;
      height=nextH;
      canvas.width=Math.round(width*(1+pad*2));
      canvas.height=Math.round(height*(1+pad*2));
      allocate(releaseMap,5,width,height);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    for (let i=0;i<2;i++) {
      const plate=stagePlate(i?to:from,reveal,width,height);
      eyes.set(plate.focus,i*2);
      gl.activeTexture(gl.TEXTURE0+i);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,plate.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);

    // 旧画和粒子依据同一个离画时间场，换图时只算一次。
    gl.bindFramebuffer(gl.FRAMEBUFFER,releaseMap);
    gl.viewport(0,0,width,height);
    gl.disable(gl.BLEND);
    gl.useProgram(release.program);
    gl.uniform2f(release.focus,eyes[0],eyes[1]);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    oldArt=from;
    newArt=to;
  }

  function draw(t,dark,gaze,sky) {
    if (handoff(t,dark)===1) return;
    // 在成像前按实际到达的粒子累积覆盖率。
    if (t>=.474 && t<=.915) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,deposits);
      gl.viewport(0,0,size,size);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE,gl.ONE);
      gl.useProgram(landing.program);
      gl.uniform1f(landing.t,t);
      gl.uniform2f(landing.focal,eyes[2],eyes[3]);
      gl.drawArrays(gl.POINTS,0,Landing.count);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(painting.program);
    gl.uniform1f(painting.ratio,width/height);
    gl.uniform1f(painting.night,dark?1:0);
    gl.uniform1f(painting.clock,t);
    gl.uniform2fv(painting.gaze,gaze);
    gl.drawArrays(gl.TRIANGLES,0,3);

    if (t<=0 || t>=.947) return;
    const r=host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const flow=sky?.flow;
    const fw=flow?.width||innerWidth,fh=flow?.height||innerHeight;
    const pass=t>=.368?gather:scatter;
    gl.useProgram(pass.program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(pass.frame,(r.left+scrollX-(flow?.originX??0))/fw,(r.top+scrollY-(flow?.originY??0))/fh,
      r.width/fw,r.height/fh);
    gl.uniform2f(pass.pixel,1/r.width,1/r.height);
    gl.uniform1f(pass.small,fw<=900 && fw<=fh?1:0);
    gl.uniform1f(pass.stir,flow?.active>0?1:0);
    if (flow?.active>0) {
      gl.activeTexture(gl.TEXTURE3);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gridWidth,gridHeight,gl.RGB,gl.FLOAT,flow.field);
    }
    gl.uniform1f(pass.t,t);
    gl.uniform1f(pass.night,dark?1:0);
    gl.uniform4fv(pass.eyes,eyes);
    gl.uniform4f(pass.stage,width,height,gaze[0],gaze[1]);
    gl.drawArrays(gl.POINTS,0,Landing.count);
  }
  return {prepare,draw,dispose,canvas,rest,resize(){oldArt=null;still=null;}};
}
