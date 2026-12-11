import { handoffLead } from "./LocalFocus.js";

// 笔束的释放/归位时刻来自原版色稿。两幅雾底与全部前景笔束共享一次实例化绘制。
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 region;
layout(location=1) in vec4 atlas;
layout(location=2) in vec4 site;
layout(location=3) in vec4 curve;
layout(location=4) in vec4 motion;
layout(location=5) in vec4 meta;
uniform vec4 boxA,boxB;uniform vec2 size;uniform float time,inkTime, showPaint;
out vec2 uv;out vec2 tile;out vec2 stageUv;flat out vec4 material;flat out float side;flat out float kind;
flat out float inFocus;
void main(){
 vec2 corner=vec2(float(gl_VertexID%2),float(gl_VertexID/2));
 side=meta.x;kind=meta.y;vec4 box=mix(boxA,boxB,side);uv=region.xy+region.zw*corner;
 tile=atlas.xy+atlas.zw*corner;vec2 q=uv;material=vec4(1,0,0,0);inFocus=1.;
 if(kind>.5){
   float f=side>.5?(site.z-inkTime)/curve.z:(time-site.w)/(.352-site.w);
   float fade=side>.5?smoothstep(-.02,.30,1.-f)*(1.-smoothstep(meta.w,meta.w+.061,inkTime)):
       smoothstep(site.w-.068,site.w-.029,time)*(1.-smoothstep(.60,1.,f));
   f=clamp(f,0.,1.);float move=smoothstep(0.,1.,f),bend=sin(move*3.141593),eye=motion.z;
   float sharp=1.-smoothstep(.022,.18,f), tissue=(1.-sharp)*(1.-smoothstep(.135,.35,f)),flight=1.-sharp-tissue;
   inFocus=sharp/max(.0001,sharp+tissue);
   material=vec4((sharp+tissue),flight*(1.-.55*smoothstep(.46,.95,f))*(1.-.84*eye),
     flight*(.53+.47*smoothstep(.29,.9,f)),fade*showPaint);
   vec2 d=(uv-site.xy)*box.zw;float c=cos(motion.w),s=sin(motion.w);
   vec2 axes=vec2(c*d.x+s*d.y,-s*d.x+c*d.y);
   float z=smoothstep(.012,.84,f);
   axes=vec2(axes.x*(1.+z*(.15+.24*meta.z)*(1.-.94*eye))+bend*.15*(1.-.82*eye)*axes.y,
       axes.y*(1.-z*.5224*(1.-.96*eye)));
   c=cos(motion.w+curve.w*move);s=sin(motion.w+curve.w*move);
   vec2 delta=vec2(c*axes.x-s*axes.y,s*axes.x+c*axes.y);
   q=site.xy+(delta+min(box.z,box.w)*(curve.xy*move+motion.xy*bend*.021*(1.-.95*eye)))/box.zw;
   if(fade*showPaint<.001) q=vec2(-5.);
 }
 vec2 pt=kind<-.5 ? corner*size : box.xy+q*box.zw;
 stageUv=pt/size;
 gl_Position=vec4(stageUv*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;

const fragment=`#version 300 es
precision highp float;
uniform sampler2D srcA,srcB,mapA,mapB,inkA,inkB,spillA,spillB;
uniform float time,inkTime,night;uniform vec2 size;
in vec2 uv;in vec2 tile;in vec2 stageUv;flat in vec4 material;flat in float side;flat in float kind;
flat in float inFocus;
out vec4 rgba;
vec4 source(float lod){return side<.5?textureLod(srcA,uv,lod):textureLod(srcB,uv,lod);}
vec4 paint(vec2 xy){return side<.5?texture(inkA,xy):texture(inkB,xy);}
vec4 over(vec4 a,vec4 b){return a+b*(1.-a.a);}
void main(){
 float master=mix(.975,.935,night);bool incoming=side>.5;
 if(kind<-.5){
   vec4 a=texture(spillA,stageUv)*(1.-smoothstep(.075,.61,time));
   vec4 b=texture(spillB,stageUv)*smoothstep(.06,.72,time);
   rgba=over(b,a);return;
 }
 vec2 nativeSize=vec2(incoming?textureSize(srcB,0):textureSize(srcA,0));
 float scale=log2(max(nativeSize.x,nativeSize.y)/624.);
 if(kind>.5){
   if(material.a<=.001)discard;
   // 粗网格只决定哪一缕归哪一束。真正的眉线、发丝和袖口始终在图像纹理上取色。
   vec4 rough=paint(tile),thread=paint(tile+vec2(0.,.33333333)),mist=paint(tile+vec2(0.,.66666667));
   // 飞行中的体积雾承载局部色温。整张贴图提高采样密度后，按相同空间尺度采雾，
   // 防止旧画尚在离开时从雾纹里同时看见另一双清晰的眼睛。
   vec4 original=source(0.),haze=source(max(0.,4.9+scale));
   vec3 local=original.a>.002?original.rgb/original.a:thread.rgb/max(thread.a,.002);
   vec3 fogColour=haze.a>.002?haze.rgb/haze.a:mist.rgb/max(mist.a,.002);
   vec4 a=vec4(mix(fogColour,vec3(.94,.925,.98),.19)*mist.a,mist.a)*material.z*mix(.70,.64,night);
   vec4 b=vec4(mix(local,vec3(.99,.97,1.),.37)*thread.a,thread.a)*material.y*mix(.98,.94,night);
   vec4 c=mix(source(max(0.,1.5+scale)),original,inFocus)*rough.a*material.x;
   vec2 borders=min(stageUv,1.-stageUv)*size;
   float edge=smoothstep(0.,.050*min(size.x,size.y),min(borders.x,borders.y));
   rgba=over(c,over(b,a))*material.a*master*edge;return;
 }
 vec4 f=side<.5?texture(mapA,uv):texture(mapB,uv);
 float flow=f.g,arrival=f.b,release=f.a, opacity,grain,detail;
 if(incoming){
   float hand=arrival-${handoffLead};
   float recovered=.90*smoothstep(hand,hand+.045,inkTime)+.10*smoothstep(.47+.245*flow,.64+.255*flow,inkTime);
   opacity=smoothstep(.115+.17*flow,.34+.19*flow,inkTime)*(.30+.70*recovered);
   grain=(.07+.93*recovered)*smoothstep(.25,.54,inkTime);detail=recovered;
 }else{
   float left=1.-smoothstep(.052+.045*(1.-flow),.185+.086*(1.-flow),time);
   float retained=.10*left+.90*(1.-smoothstep(release-.045,release,time));
   float mist=1.-smoothstep(.105+.053*(1.-flow),.29+.051*(1.-flow),time);
   opacity=.74*retained+.26*mist;grain=max(retained,mist*.19);detail=retained;
 }
 if(opacity*f.r<.001)discard;
 vec4 fog=source(max(0.,4.55+scale)),mid=source(max(0.,2.+scale)),clear=source(0.);
 vec4 painted=mix(mix(fog,mid,grain),clear,detail);
 rgba=painted*(f.r*opacity*master);
}`;

function program(gl) {
  const p=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    gl.attachShader(p,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) {const log=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(log);}
  return p;
}

export class EfficientShader {
  constructor(_canvas) {
    this.m_canvas=_canvas;
    const gl=_canvas.getContext("webgl2",{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false});
    if(!gl) throw Error("WebGL 2 不可用");
    this.m_gl=gl;this.m_program=program(gl);gl.useProgram(this.m_program);
    this.m_u=Object.fromEntries(["time","inkTime","night","size","showPaint","boxA","boxB"].map(n=>[n,gl.getUniformLocation(this.m_program,n)]));
    ["srcA","srcB","mapA","mapB","inkA","inkB","spillA","spillB"].forEach((n,i)=>gl.uniform1i(gl.getUniformLocation(this.m_program,n),i));
    this.m_buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.m_buf);
    for(let i=0;i<6;i++) {gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,96,i*16);gl.vertexAttribDivisor(i,1);}
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    this.m_assets=new Map();this.m_pair=null;this.m_bindDirty=true;
  }
  upload(_canvas,_mip=false,_packed=false) {
    const g=this.m_gl,t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);
    // 颜色使用预乘 alpha；遮罩的第四通道存时间，不应预乘到其他数据通道。
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!_packed);
    if(_packed)g.texImage2D(g.TEXTURE_2D,0,g.RGBA,_canvas.width,_canvas.height,0,g.RGBA,g.UNSIGNED_BYTE,_canvas.data);
    else g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,_canvas);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,_mip?g.LINEAR_MIPMAP_LINEAR:g.LINEAR);
    if(_mip)g.generateMipmap(g.TEXTURE_2D);return t;
  }
  data(_study) {
    let a=this.m_assets.get(_study);if(a){this.m_assets.delete(_study);this.m_assets.set(_study,a);return a;}
    a=[this.upload(_study.photo,true),this.upload(_study.map,false,true),this.upload(_study.ink),..._study.spill.map(x=>this.upload(x))];
    const error=this.m_gl.getError();
    if(error!==this.m_gl.NO_ERROR) {
      a.forEach(t=>this.m_gl.deleteTexture(t));throw Error("WebGL texture upload: "+error.toString(16));
    }
    this.m_assets.set(_study,a);this.m_bindDirty=true;
    if(this.m_assets.size>3){const [s,textures]=this.m_assets.entries().next().value;textures.forEach(t=>this.m_gl.deleteTexture(t));this.m_assets.delete(s);}
    return a;
  }
  draw(_a,_b,_ba,_bb,_t,_inkTime,_dark,_paint) {
    const g=this.m_gl,w=this.m_canvas.width,h=this.m_canvas.height;
    const change=!this.m_pair||this.m_pair[0]!==_a||this.m_pair[1]!==_b,u=this.m_u;
    if(change||this.m_bindDirty||this.m_night!==_dark){
      const a=this.data(_a),b=this.data(_b),end=3+Number(!!_dark);
      [a[0],b[0],a[1],b[1],a[2],b[2],a[end],b[end]].forEach((tx,i)=>{
        g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,tx);
      });
      this.m_bindDirty=false;this.m_night=_dark;g.uniform1f(u.night,+!!_dark);
    }
    if(change){
      const data=[];const full=(side,kind)=>[0,0,1,1, 0,0,1,1, 0,0,0,0, 0,0,1,0, 0,0,0,0, side,kind,0,1];
      data.push(...full(0,-1),...full(0,0),...full(1,0));
      for(const [s,side] of [[_a,0],[_b,1]])for(const q of s.instances) data.push(...q,side,1,q.depth,q.tail);
      g.bindBuffer(g.ARRAY_BUFFER,this.m_buf);g.bufferData(g.ARRAY_BUFFER,new Float32Array(data),g.STATIC_DRAW);
      this.m_pair=[_a,_b];this.m_count=data.length/24;
    }
    if(change||this.m_width!==w||this.m_height!==h){
      this.m_width=w;this.m_height=h;g.viewport(0,0,w,h);g.uniform2f(u.size,w,h);g.uniform4fv(u.boxA,_ba);g.uniform4fv(u.boxB,_bb);
    }
    g.uniform1f(u.time,_t);g.uniform1f(u.inkTime,_inkTime);if(this.m_paint!==_paint){this.m_paint=_paint;g.uniform1f(u.showPaint,+!!_paint);}
    g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,this.m_count);
  }
  destroy(){const g=this.m_gl;for(const a of this.m_assets.values())a.forEach(t=>g.deleteTexture(t));this.m_assets.clear();g.deleteBuffer(this.m_buf);g.deleteProgram(this.m_program);}
}
