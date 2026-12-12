export const paint=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform highp sampler2D paintA,paintB,grain,deposits,releaseMap;
uniform float clock,night,ratio;
uniform vec2 gaze;

float sat(float x){return clamp(x,0.,1.);}
vec4 over(vec4 a,vec4 b){return a+b*(1.-a.a);}
vec4 wash(vec3 rgb,float k){return vec4(rgb*sat(k),sat(k));}
vec3 colour(vec4 p){return p.rgb/max(.001,p.a);}
vec4 noise(vec2 p) {
  vec2 base=floor(p),d=fract(p);
  return texture(grain,(base+.5+d*d*(3.-2.*d))/256.)-.5;
}
vec2 bend(vec2 v){return mat2(.8,.6,-.6,.8)*v;}
float windowAt(vec2 p) {
  vec2 m=min(p,1.-p);
  return smoothstep(-.012,.022,min(m.x,m.y));
}
vec4 sampleAt(sampler2D art,vec2 p,float level){
  return textureLod(art,p,level)*windowAt(p);
}
vec3 pigment(vec3 c,float satBoost) {
  return clamp(mix(vec3(dot(c,vec3(.24,.64,.12))),c,satBoost),0.,1.);
}
vec3 palette(float phase){
  vec3 wave=.5+.5*cos(phase+vec3(.45,2.48,4.18));
  return mix(vec3(.30,.25,.56)+wave*vec3(.58,.38,.38),
             vec3(.55,.57,.75)+wave*vec3(.53,.45,.29),night);
}

// 在旧画消失的瞬间接住同一层弥散光，再把来自新画的颜色收束为没有轮廓的雾。
vec4 vapor() {
  float t=clock;
  vec2 p=uv-.5;
  p.x*=mix(1.,ratio,.34);
  vec2 v=p-vec2(.32,-.12)*t;
  vec4 broad=noise(v*3.6+vec2(.4,.6*t));
  vec2 a=bend(v*6.1)+broad.yx*1.22;
  vec4 fine=noise(a+vec2(0.,t*.7));
  vec4 small=noise(bend(a*2.17)+fine.xz*.76+vec2(t,.9));
  vec4 eddy=broad*.78+fine*.52+small*.30;
  vec2 fold=eddy.xy+small.zw*.17+(gaze-.5)*.24;
  vec2 q=uv+fold*.087;
  float level=5.+2.3*smoothstep(.37,.46,t);
  vec4 haze=mix(sampleAt(paintA,q,level),sampleAt(paintB,q,level),smoothstep(.12,.68,t));
  vec3 dye=palette(4.8*p.x+6.1*p.y+2.8*fold.y+3.9*t);
  vec3 enamel=mix(dye,pigment(colour(haze),2.2),.48*haze.a);
  return wash(enamel,haze.a*smoothstep(.025,.32,t)*(1.-smoothstep(.51,.903,t))*.16);
}

// 旧画只在星尘松脱处变薄，每笔颜色都与其飞离的时刻对应。
void dissolve(vec4 fog,float opacity){
  vec4 m=textureLod(releaseMap,uv,0.);
  float age=clock-.32*m.r;
  if(age>.038) {pixel=fog;return;}
  // 光从轮廓里透出来，再碎成颜色相近的小片。未触及的五官不参与全图失焦。
  float grainA=noise(uv*vec2(191.,158.)).y;
  float grainB=noise(uv*vec2(99.,237.)).w;
  float phase=age+.029*grainA+.013*grainB;
  float shatter=smoothstep(-.033,.012,phase);
  float rest=1.-shatter;
  vec4 src=sampleAt(paintA,uv,1.34*shatter*shatter);
  vec3 rgb=colour(src);
  vec3 hue=mix(vec3(.42,.69,1.),vec3(1.,.38,.68),m.a);
  vec3 light=mix(hue*.85,mix(vec3(1.,.936,.81),hue,.24),night);
  float glow=exp2(-pow(abs((phase+.02)*34.),2.));
  float shine=exp2(-pow(abs((phase+.020)*96.),2.));
  float live=smoothstep(.0,.042,clock);
  float fibre=smoothstep(.17,.83,.56+.38*grainA+.23*grainB+.37*(m.b-.5));
  float ink=sat((glow*(.19+.42*m.g)+shine*(.26+.57*m.g))*fibre)*live;
  vec3 tone=mix(pigment(rgb,1.+.38*shatter),light,ink);
  vec4 plate=wash(tone,src.a*opacity*rest);
  vec4 halo=wash(light,src.a*live*glow*(.06+.39*m.g)*(.31+.69*fibre));
  pixel=over(halo,over(plate,fog));
}

void main() {
  float opacity=mix(.975,.935,night);
  if(clock>=.915) {pixel=sampleAt(paintB,uv,0.)*opacity;return;}
  vec4 fog=vapor();
  if(clock<.368) {dissolve(fog,opacity);return;}
  if(clock<.474) {pixel=fog;return;}

  vec3 marks=textureLod(deposits,uv,0.).rgb;
  vec2 weight=clamp(marks.rb/max(marks.g,.0039),0.,1.);
  float touch=weight.x, rest=weight.y;
  if(touch<.002){pixel=fog;return;}

  // 一小簇星尘先拼出颗粒纹理，密度足够后再显现原图，最后才收紧发丝、瞳孔。
  float grains=noise(uv*148.).x+.42*noise(uv*57.).y;
  float fill=smoothstep(.27,.96,touch+.077*grains);
  float sharp=smoothstep(.3,.92,rest+.055*grains);
  float strength=fill*(.33+.67*smoothstep(.035,.8,rest));
  vec4 raw=sampleAt(paintB,uv,(1.-sharp)*2.38);
  vec3 rgb=colour(raw);
  vec3 lit=pigment(rgb,1.25);
  float fresh=clamp(touch-rest,0.,1.);
  vec3 bloom=mix(vec3(.615,.52,.86),vec3(1.,.907,.822),night);
  vec3 tone=mix(mix(lit,bloom,.21*fresh),rgb,sharp);
  vec4 image=wash(tone,raw.a*opacity*strength);
  vec4 glimmer=wash(bloom,raw.a*.13*fresh*fresh*fill);
  pixel=over(glimmer,over(image,fog*(1.-sharp)));
}`;
