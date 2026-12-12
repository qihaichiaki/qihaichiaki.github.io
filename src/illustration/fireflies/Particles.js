import { flight } from './Landing.js';

// 按 GPU 阶段分别编译离画和回落。两段共享粒子编号、取色、轨道和星云位移。
export const vertex = `#version 300 es
precision highp float;
uniform highp sampler2D oldArt,newArt,wind;
#ifndef GATHER
uniform highp sampler2D releaseMap;
out vec3 trail;
#endif
uniform vec4 eyes,stage,frame;
uniform vec2 pixel;
uniform vec3 azure,rose;
uniform float t,pad,night,small,stir;
out vec4 paint;
out vec3 shape;

${flight}
float distanceField(vec2 p,vec2 eye) {
  vec2 d=p-eye;
  return smoothstep(.015,.56,length(d)+.037*sin(17.*p.x+3.*cos(8.*p.y))+.03*sin(23.*p.y-5.*p.x));
}
float bell(float x){return exp2(-x*x);}
// src/sky/Field.js 的云脊，换算回插画坐标。手机上沿更平缓的脊线穿过画心。
float ridge(float x){
  return mix(.87-.38*x-.404*x*x+.037*sin(5.1*x-1.9),
             .768-.46*x+.044*sin(5.*x-.6),small);
}
// 浮点纹理不要求硬件线性过滤。和 Flow.sample 一致，视口外沿取最近的网格顶点。
vec3 breeze(vec2 uv) {
  vec2 top=vec2(textureSize(wind,0)-1);
  vec2 q=clamp(uv*top,vec2(0.),top-.001);
  ivec2 k=ivec2(q);
  vec2 a=fract(q);
  vec3 s=mix(texelFetch(wind,k,0).rgb,texelFetch(wind,k+ivec2(1,0),0).rgb,a.x);
  vec3 u=mix(texelFetch(wind,k+ivec2(0,1),0).rgb,texelFetch(wind,k+ivec2(1,1),0).rgb,a.x);
  return mix(s,u,a.y);
}

void main(){
  uint i=uint(gl_VertexID);
  vec3 a=hash(i+1u), b=hash(i+93281u);
  vec2 src=hash(i+174857u).xy;
  vec2 dst=destination(src,b);
  vec4 old=textureLod(oldArt,src,0.), fresh=textureLod(newArt,dst,0.);
#ifdef GATHER
  float outer=pathLength(dst,eyes.zw);
  float depart=.245-.203*distanceField(src,eyes.xy)+.07*(a.y-.5);
  float arrive=landingTime(outer,b);
  float age=t-arrive;
  float lift=smoothstep(depart,max(depart+.134,.32+.066*a.z),t);
  // 先顺流推进，再按局部时序拐向真实落点。抵达以后留一小段点描阶段。
  float launch=min(arrive-.101,.388+.050*b.y+.163*outer);
  float land=smoothstep(launch,arrive,t);
  float air=lift*(1.-land);
  float settle=smoothstep(-.015,.026,age);
  float fade=smoothstep(depart-.044,depart+.055,t)*(1.-smoothstep(.019,.089,age));
  fade*=smoothstep(.01,.066,t);
  vec4 sampleInk=mix(old,fresh,smoothstep(.275+.069*b.y,min(arrive,.486+.052*a.y),t));
#else
  // 同一笔颜色先碎成附着的小点，点亮之后才离开原位。
  vec4 mark=textureLod(releaseMap,src,0.);
  float time=mark.r*.32;
  float launch=time+.037*(a.y-.5);
  float land=0.;
  float age=t-launch;
  float run=clamp(age/(.326+.031*a.z-launch),0.,1.);
  float lift=run*run*(3.-2.*run);
  float blend=smoothstep(.309,.367,t);
  float depart=.245-.203*distanceField(src,eyes.xy)+.07*(a.y-.5);
  lift=mix(lift,smoothstep(depart,max(depart+.134,.32+.066*a.z),t),blend);
  float air=lift;
  float fade=smoothstep(-.041,.004,age)*smoothstep(.0,.043,t);
  fade=mix(fade,smoothstep(depart-.044,depart+.055,t),blend);
  vec4 sampleInk=mix(old,fresh,smoothstep(.275+.069*b.y,.486+.052*a.y,t));
#endif
  if (fade*sampleInk.a<.01) {
    gl_Position=vec4(2.,2.,0.,1.); gl_PointSize=1.; return;
  }

  // 六股交错的轨道在散开时沿着星云延伸。高低两侧分别保留一簇更远的慢星。
  float lane=floor(a.x*6.);
  float phase=6.2831853*lane/6.;
  float depth=b.z;
  float x=(src.x-.5)*1.36+.516+(t-.415)*(.70+.45*depth)+.144*(a.z-.5);
  float skyX=frame.x+x*frame.z;
  float spine=(ridge(skyX)-frame.y)/frame.w;
  float angle=6.4*x-3.9*t+phase;
  float y=.485-.41*(x-.5)+.098*sin(5.4*x+2.*t)+.136*cos(angle)
          +.036*sin(x*12.5+phase*2.-4.*t)+.081*sin(phase);
  float join=1.-smoothstep(-.126,.287,x);
  float side=smoothstep(.71,1.16,x);
  float stream=lane==2. ? .82 : (lane==3. ? .33 : .05);
  float parallel=.054*sin(6.*x+phase-3.*t)+.026*cos(11.*x+2.*phase+3.*t);
  float current=.016+stream*(1.-.82*side);
  current+=join*(lane==1. ? .32 : .70)+small*(.12+.22*join+.14*side);
  current=clamp(current,0.,.964);
  y=mix(y,spine+parallel,current);
  float w=angle+6.*a.y+4.*t;
  float eddy=.021*sin(15.*x+1.45*phase+1.7*sin(6.*x+phase)-4.8*t);
  y+=eddy*(.36+.64*join);
  vec2 arc=vec2(x,y);
  arc+=(stage.zw-.5)*vec2(.042,.057)*(depth-.37);
  arc.y+=(src.y-.5)*(.009+.74*depth*depth*depth*depth);
  arc+=vec2(.010,.014)*vec2(sin(w),cos(w))*(.12+.88*depth);
#ifdef GATHER
  vec2 p=mix(mix(src,arc,lift),dst,land);
  p+=vec2(.044,-.067)*sin(3.14159*(lift-land))*(depth+.15);

  // 近焦点的粒子直接归位。只有仍在飞向远处的粒子才略微绕行。
  vec2 d=p-eyes.zw;
  float passing=smoothstep(.14,.46,outer)*(1.-smoothstep(.57,.97,land))*smoothstep(.497,.61,t);
  float focus=1.-smoothstep(.022,.207,length(d));
  p+=focus*passing*vec2(d.x-.44*d.y,d.y+.44*d.x)*.94;
  vec2 drift=dst-arc;
  p+=vec2(-drift.y,drift.x)*(.82*land*(1.-land))*(.45+.55*a.x);
#else
  // 画边的风先沿局部切线掀起一簇微光，再将不同深度的碎片送入云带。
  vec2 d=src-eyes.xy;
  vec2 outward=d*inversesqrt(.002+dot(d,d));
  float flank=smoothstep(-.18,.19,d.x-.32*d.y+.092*(mark.a-.5));
  vec2 along=vec2(2.*flank-1.,.27-.85*flank);
  float pulse=4.*lift*(1.-lift);
  float twist=1.65*(mark.b-.5)+.71*sin(2.4*run+6.28*mark.a);
  vec2 shear=vec2(-outward.y,outward.x)*twist;
  vec2 draft=outward*.107+along*.067+shear*.111-vec2(0.,.055);
  vec2 bend=draft*(.61+.69*mark.a+.36*depth);
  vec2 travel=arc-src;
  vec2 p=mix(src,arc,lift);
  vec2 arch=vec2(.044,-.067)*sin(3.14159*lift)*(depth+.15);
  p+=mix(pulse*bend,arch,blend);
  // 云带的风拉细部分碎片，另一些仍沿画笔的切向自由飞散。
  float filament=1.-smoothstep(.29,.65,depth);
  float gather=filament*pulse*(1.-blend);
  float dx=p.x-eyes.x;
  float wave=sin(8.4*dx-4.8*t+.68*phase);
  float wispy=eyes.y-.39*dx+.092*wave+.047*cos(13.1*dx+phase-5.4*t);
  wispy+=mix(-.226,.209,step(.0,d.y-.24*d.x))*(.84+.16*sin(phase));
  p.y=mix(p.y,wispy+.049*(mark.b-.5),.93*gather);
#endif
  vec2 pos=frame.xy+p*frame.zw;
  vec3 windAt=stir>.5 ? breeze(pos) : vec3(0.);
  p+=windAt.xy*pixel*air*(.53+1.03*depth);
  pos=frame.xy+p*frame.zw;
  float rim=.5+pad-max(abs(p.x-.5),abs(p.y-.5));
  fade*=smoothstep(.016,.146,rim);
  float avoidTitle=mix(smoothstep(.337,.493,pos.x)+smoothstep(.57,.694,pos.y),
                     smoothstep(.326,.468,pos.y),small);
  float controls=1.-smoothstep(.826,.938,pos.y);
  fade*=mix(1.,min(1.,avoidTitle)*controls,air);
#ifdef GATHER
  float clear=1.-smoothstep(.072,.258,length((p-eyes.zw-vec2(0.,.019))*vec2(.95,.97)));
  fade*=1.-.94*clear*passing;
#else
  float solid=1.-smoothstep(-.018,.014,t-.32*textureLod(releaseMap,p,0.).r);
  fade*=1.-.94*solid*smoothstep(.025,.225,lift);
#endif
  gl_Position=vec4((p-.5)*vec2(2.,-2.)/(1.+2.*pad),0.,1.);
  vec3 rgb=sampleInk.rgb/max(.01,sampleInk.a);
  float luma=dot(rgb,vec3(.28,.57,.15));
  vec3 hue=mix(azure,rose,.5+.5*sin(phase+3.4*x));
  vec3 light=mix(vec3(luma)+1.46*(rgb-luma),hue,.26+.32*air);
  float crest=bell((x-(2.36*t-.42)+.059*cos(phase))*8.8);
  float heat=air*clamp(1.74*windAt.z+.35*crest,0.,1.);
  light=mix(light*.71+.104,light*.87+vec3(.214,.196,.254),night);
  vec3 colour=mix(rgb,light,min(1.,air+.19*(1.-land)));
  float beat=pow(.5+.5*sin(33.*t+104.*a.y),5.);
  float flare=step(.9968,a.z)*(.28+.72*beat);
  float nearBlur=smoothstep(.932,1.,depth);
  float mote=step(.958,a.y);
  float glow=air*mote*(.38+.62*beat);
  vec3 pearl=mix(hue*.88,vec3(1.,.957,.874),night);
  colour=mix(colour,pearl,min(1.,.74*glow+flare+.47*heat));
  float size=(2.25+2.39*a.y+.96*beat)*(1.+nearBlur*2.1+flare*5.7+.38*air+.37*glow+.36*heat);

  float alpha=(.41+.31*b.y+.17*beat)*mix(.79,1.,night);
  alpha*=(1.-.78*nearBlur)*(1.+.76*heat+.6*glow);
  alpha=max(alpha,1.35*flare);
#ifdef GATHER
  // 最后一段飞行带着暖色反光，抵达后画面的局部颜色由这些点留下来。
  float touch=land*bell((age+.011)*33.);
  // 仍在路上的深色墨线只保留反光。最后几像素才还原落点的墨色。
  float travel=smoothstep(.52,.93,land);
  float nearby=1.-smoothstep(.002,.025,length((dst-p)*vec2(stage.x/stage.y,1.)));
  float ink=smoothstep(-.018,.01,age)*nearby;
  vec3 sheen=mix(hue,mix(vec3(.44,.39,.74),vec3(.97,.91,1.),night),.6);
  float liftInk=(1.-smoothstep(.18,.69,luma))*(1.-ink);
  vec3 spot=mix(rgb,sheen,liftInk*.81);
  colour=mix(colour,sheen,.58*liftInk*smoothstep(.4,.55,t));
  colour=mix(colour,mix(spot,pearl,.39*touch),travel);
  float sparkle=step(.995,a.z)*touch;
  size=mix(size,2.91+2.03*a.y+.85*touch+sparkle*24.,travel);
  alpha=mix(alpha,(.72+.22*beat)*mix(.84,1.,night),travel);
  flare=max(flare*(1.-settle),sparkle);
  alpha=max(alpha,1.29*sparkle);
  colour=mix(colour,pearl,sparkle);
#else
  float free=1.-blend;
  float glint=bell((age-.012)*33.)*free;
  float ignite=smoothstep(-.009,.042,age)*free;
  float cold=.5+.5*sin(6.1*mark.a+4.1*src.x-2.*src.y+phase*.61);
  vec3 dye=mix(vec3(1.,.52,.69),vec3(.4,.75,1.),cold);
  vec3 star=mix(dye*.78,mix(dye,vec3(1.,.96,.78),.73),night);
  float lit=glint*(.19+.44*mark.g+.29*a.z);
  vec3 carried=mix(rgb,star,lit);
  carried=mix(carried,mix(dye*.78,dye*.72+vec3(.36,.4,.46),night),
              ignite*(.28+.39*(1.-luma)));
  colour=mix(colour,carried,free*(1.-smoothstep(.34,1.,air)));
  // 少数亮点带极短的尾迹，方向取曲线切向。亮度随昼夜调整。
  float moteLife=free*smoothstep(-.018,.015,age)*(1.-smoothstep(.45,1.,air));
  float ember=step(.984-mark.g*.020,b.x)*moteLife*mix(.66,1.,night);
  float spark=step(.993-.006*mark.g,a.z)*bell((age-.017)*20.)*free*mix(.60,1.,night);
  float attach=(1.-smoothstep(.0,.43,air))*free;
  size=mix(size,2.4+2.6*a.y+.98*glint,attach);
  size*=1.-.13*free*pulse;
  size+=ember*(10.+10.*beat)+spark*28.;
  alpha=mix(alpha,(.69+.22*beat)*mix(.86,1.,night),attach);
  alpha*=1.-.39*free*pulse*(1.-.55*filament);
  alpha=max(alpha,max(1.14*ember,1.51*spark));
  colour=mix(colour,star,min(1.,ember+spark));
  flare=max(flare*(1.-attach),spark);
  vec2 velocity=(travel+(4.-8.*lift)*bend)*stage.xy;
  vec2 heading=velocity*inversesqrt(1.+dot(velocity,velocity));
  trail=vec3(heading,ember);
#endif
  gl_PointSize=max(1.7,size*clamp(sqrt(stage.x*stage.y)/650.,.58,2.2));
  paint=vec4(clamp(colour,0.,1.),alpha*fade*pow(sampleInk.a,1.-.57*flare));
  shape=vec3(air*(1.-nearBlur),.54*cos(angle)-.46,flare);
}`;

export const fragment = `#version 300 es
precision mediump float;
in vec4 paint;
in vec3 shape;
#ifndef GATHER
in vec3 trail;
#endif
out vec4 frag;
void main(){
  vec2 v=gl_PointCoord*2.-1.;
  float tilt=shape.y;
  vec2 q=mat2(1.,-tilt,tilt,1.)*v*inversesqrt(1.+tilt*tilt);
  q.y*=1.+1.25*shape.x;
  float intensity=exp2(-5.6*dot(q,q));
  if(shape.z>0.){
    vec2 ray=abs(mat2(.976,-.218,.218,.976)*v);
    float core=exp2(-49.*dot(v,v));
    float star=exp2(-39.*min(ray.x,ray.y)-3.30*max(ray.x,ray.y));
#ifdef GATHER
    intensity=.15*intensity+max(core,star);
  }
#else
    intensity=mix(intensity,.15*intensity+max(core,star),smoothstep(.0,.22,shape.z));
  }
  if(trail.z>.01){
    vec2 u=vec2(dot(v,trail.xy),dot(v,vec2(-trail.y,trail.x)));
    float streak=exp2(-46.*u.y*u.y-4.*abs(u.x)-14.*max(u.x,0.));
    float core=exp2(-28.*dot(v,v));
    intensity=mix(intensity,max(streak,core)+.12*intensity,trail.z);
  }
#endif
  float alpha=min(1.,intensity*paint.a);
  frag=vec4(paint.rgb*alpha,alpha);
}`;
