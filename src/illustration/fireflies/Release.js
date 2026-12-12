// 色块和星尘查同一张图，四个通道依次是脱离时刻、原画笔锋、局部风向和色带层次。
// 按旧画的尺寸预计算一次，纹理坐标和插画一致。动画时无需在每个顶点重复描边。
export const vertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
export const fragment=`#version 300 es
precision highp float;
uniform sampler2D art,grain;
uniform vec2 focus;
in vec2 uv;
out vec4 mark;
float sat(float x){return clamp(x,0.,1.);}
vec4 n(vec2 p) {
  vec2 d=fract(p);
  return textureLod(grain,(floor(p)+.5+d*d*(3.-2.*d))/256.,0.)-.5;
}
void main() {
  vec4 raw=textureLod(art,uv,0.);
  vec4 close=textureLod(art,uv,1.82);
  vec4 blur=textureLod(art,uv,3.48);
  vec4 cloud=textureLod(art,uv,5.);
  float line=length(raw.rgb-close.rgb);
  float edge=sat(2.9*line+1.5*length(close.rgb-blur.rgb)+.7*length(blur.rgb-cloud.rgb));
  vec2 p=uv-focus;
  float r=length(p*vec2(1.,1.04));
  vec2 q=mat2(.85,.527,-.527,.85)*p;
  vec4 a=n(q*vec2(4.1,6.)+vec2(6.3,12.));
  vec4 b=n(q*vec2(7.,13.)+1.42*a.xy);
  vec2 v=q+.051*a.zx+.022*b.zw;
  vec4 c=n(v*vec2(13.,37.)+vec2(11.,9.));
  vec4 d=n(v*vec2(22.,92.)+.87*c.xw);
  float outer=smoothstep(.027,.245,r);
  float exposed=1.-smoothstep(.09,.86,blur.a);
  float along=clamp(q.x*2.6,-1.,1.);
  float distanceToCentre=r+.066*exposed+.028*p.y;
  float reach=.54*smoothstep(.03,.45,distanceToCentre)+.46*sat(distanceToCentre/.48);
  float ripples=.109*a.x+.066*b.w+.043*c.z+.019*d.x;
  float time=.277-.217*reach+.039*along*outer+(.18+.82*outer)*ripples;
  time+=edge*.012-.016*exposed;
  float gust=sat(.50+.54*a.y+.32*b.z+.26*c.y+.11*d.x);
  float plume=sat(.50+.51*a.z+.34*b.y+.30*c.x+.13*d.w);
  mark=vec4(clamp(time,.038,.283)/.32,edge, gust, plume);
}`;
