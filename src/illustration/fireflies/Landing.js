// 飞行和沉积使用相同的粒子编号、落点和时刻。直接按进度求值，低帧率时也不会漏掉落笔。
export const count=98304;
export const flight=`
vec3 hash(uint n) {
  uvec3 v=uvec3(n)*uvec3(1597334677u,3812015801u,2798796415u);
  v=(v^(v>>16u))*2246822519u;
  return vec3(v^(v>>13u))*(1./4294967296.);
}

vec2 destination(vec2 src,vec3 b) {
  return fract(src+vec2(.17,-.12)+.17*(b.xy-.5));
}

// 焦点附近先落。给不同方向的细流错开时间，避免从中心向外扩大的规则圆圈。
float pathLength(vec2 p,vec2 focus) {
  vec2 d=p-focus;
  float r=length(d*vec2(.98,1.045));
  float fold=.042*sin(p.x*16.+2.5*cos(9.*p.y))+.036*sin(20.*p.y-5.*p.x);
  float ripple=.019*cos(33.*p.x+12.*p.y)+.012*sin(44.*p.y-27.*p.x);
  float reach=r+(.28+.72*smoothstep(.036,.25,r))*(fold+ripple)+.061*d.y;
  return clamp(.5*smoothstep(.01,.57,reach)+.5*reach/.56,0.,1.);
}
float landingTime(float extent,vec3 b) {
  return .507+.294*extent+(.066+.031*extent)*(b.x-.5);
}
`;

export const vertex=`#version 300 es
precision highp float;
uniform vec2 focal;
uniform float t;
out vec3 ages;
${flight}
void main() {
  uint id=uint(gl_VertexID);
  vec3 b=hash(id+93281u);
  vec2 dst=destination(hash(id+174857u).xy,b);
  float age=t-landingTime(pathLength(dst,focal),b);
  // 红色是刚停住的星尘，蓝色是已沉入画里的星尘。绿色给出此处最终应到的总量。
  ages=vec3(smoothstep(0.,.019,age),1.,smoothstep(.019,.063,age));
  gl_Position=vec4(dst*2.-1.,0.,1.);
  gl_PointSize=3.;
}`;
export const fragment=`#version 300 es
precision highp float;
in vec3 ages;
out vec4 pixel;
void main(){
  vec2 delta=gl_PointCoord*2.-1.;
  float weight=max(0.,1.-dot(delta,delta));
  pixel=vec4(ages*(weight*weight*.027),0.);
}`;
