import { atlas, tile } from "./Light.js";
import { ridge } from "../Field.js";
import { orbitRate, driftRate } from "../Starlight.js";

const tau=2*Math.PI;
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const fract=x=>x-Math.floor(x);

// 固定初始位置和相位，改主题和窗口大小时不重排星空。
function seeds(n) {
  let seed=35431;
  const f=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296;
  const wave=()=>Math.sin(tau*f());
  return Array.from({length:n},()=>({
    x:wave(),y:wave(),z:wave(),a:tau*f(),b:tau*f(),c:tau*f(),
    u:f(),v:f(),k:f(),side:f()>.5?1:-1,col:Math.floor(f()*8)
  }));
}

export function starField(canvas,flow) {
  const ctx=canvas.getContext("2d");
  if(!ctx) return;
  const day=atlas(false),night=atlas(true);
  if(!day || !night) return;
  const cluster=seeds(420), dust=seeds(520).reverse(), sparks=[];
  let w,h,small,spread,count,fine,near,sky,room,dark;
  // 各批新星各自渐隐，前一批离开不会引起其余星点跳位。
  const waves=Array.from({length:3},()=>({age:6,strength:0}));
  function resize(width,height) {
    w=width;h=height;
    small=w<=900 && w<h;
    spread=Math.min(220,Math.max(130,Math.min(w,h)*.18));
    const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3000000/(w*h)));
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    count=Math.min(300,Math.max(115,Math.round(208*Math.sqrt(w*h/1080000))));
    fine=Math.min(dust.length,Math.round(.76*count+w*.058));
    near=small ? .82 : 1;
  }
  // 所有层都读取同一张风场与文字分布。画布只承载粒子，不对整个页面做滤镜。
  function star(x,y,size,col,kind,opacity,weight=1) {
    if(x < -70 || x>w+70 || y < -70 || y>h+70 || opacity<.01) return;
    if(flow.active>0) {
      flow.sample(x,y);
      x+=flow.x*weight;y+=flow.y*weight;
      size*=1+flow.light*.28;
      opacity*=1+flow.light*.82;
    }
    const alpha=opacity*room.light(x,y)*smooth((y-36)/50);
    if(alpha<.015 || x<-size || x>w+size || y<-size || y>h+size) return;
    ctx.globalAlpha=Math.min(1,alpha);
    ctx.drawImage(sky,col*tile,kind*tile,tile,tile,x-size*.5,y-size*.5,size,size);
  }
  // 初代 Astra 的正弦分布、XYZ 旋转与透视投影。用实际秒数积分，限制贴脸的近星。
  function orbit(t,scroll) {
    const a=t*orbitRate,b=t*driftRate,cs=Math.cos(a),sn=Math.sin(a);
    const speed=room.reading ? .57 : 1;
    const camX=-flow.gazeX*Math.min(102,w*.139)*speed;
    const camY=flow.gazeY*Math.min(70,h*.118)*speed;
    const xz=Math.hypot(149,camX),xyz=Math.hypot(xz,camY);
    const cp=149/xz,sp=-camX/xz,ct=xz/xyz,st=camY/xyz;
    const total=Math.min(cluster.length,count+waves.length*54);
    for(let i=0;i<total;++i) {
      const extra=i<count?1:waves[Math.floor((i-count)/54)].strength;
      if(extra<.01) continue;
      const s=cluster[i],x0=s.x*w*.2,y0=s.y*h*.2,z0=s.z*w*.2;
      const y1=y0*cs-z0*sn,z1=y0*sn+z0*cs;
      const x2=x0*cs+z1*sn;
      const z=z1*cs-x0*sn+spread*Math.sin(b+s.c);
      const x=x2*cs-y1*sn+spread*Math.cos(b+s.a);
      const y=x2*sn+y1*cs+spread*Math.sin(b+s.b);
      const plane=z*cp-x*sp, depth=150-plane*ct-y*st;
      if(depth<23) continue;
      const p=149/depth;
      const px=w*.5+(x*cp+z*sp-camX)*p;
      const py=h*.5-(y*ct-plane*st-camY)*p+scroll*Math.min(1.5,.21+.5*p);
      if(px < -70 || px>w+70 || py < -70 || py>h+70) continue;
      const blink=.855+.145*Math.cos(t*(.9+s.v)+s.c);
      const kind=i%17===4?3:(i%8===3 || p>3.7)?2:p<.68?0:1;
      const scale=kind===3?Math.min(42,14+16*p):kind===2?Math.min(44,11.7*p+5)
                 :kind===1?Math.min(44,(dark?15.7:14)*p+3):4.1+6.9*p;
      const light=(kind===2 ? .5 : kind===0 ? .78 : 1)*smooth((depth-23)/39);
      star(px,py,near*scale,s.col,kind,extra*light*blink*(dark?1:.91),Math.min(1.55,.45+.6*p));
    }
  }

  // 疏密不同的两股细流，从边缘顺云脊穿行。正文两侧改成向上卷的窄流。
  function current(t,scroll){
    const bank=room.reading;
    const drift=t*.19;
    const limit=bank?Math.min(fine*.64,Math.max(54,w*.115)):fine;
    for(let i=0;i<limit;i++){
      const s=dust[i],d=s.k;
      const a=fract(s.u+t*(.011+.015*d)+(flow.gazeX*.013)*(d+.3));
      const flicker=.68+.32*Math.sin(s.b+t*(.61+d));
      const flare=i%29===0;
      const focus=i%9===0;
      let x,y,fade=1;
      if(bank) {
        const reach=s.side<0?room.left:w-room.right;
        const width=Math.max(15,Math.min(w*.26,reach));
        const u=a*1.16-.08;
        const v=.46+.24*Math.sin(u*6.7-drift+s.side*2)+.18*s.y+.25*(s.v-.5);
        x=(s.side<0?0:w)-s.side*(width*v+9*s.x+flow.gazeX*7);
        y=(1-u)*h+scroll*(.19+.86*d)+flow.gazeY*16*d;
        fade=Math.min(1,.61+width/135);
      } else {
        const u=a*1.24-.12;
        const lane=i%3, turn=Math.sin(7.2*u-drift+lane*.91);
        const bow=lane<2 ? ridge(u,small)+.061*turn-.076*lane
                   : .207+.13*Math.sin(5.6*u+.49*drift)-.138*u;
        const spread=(.044+.21*d*d)*(.76+.25*Math.cos(10*u+drift));
        x=w*u+11*s.x+9*Math.cos(s.b+drift*1.7);
        y=h*(bow+spread*(s.v-.5)+.028*s.y+.016*Math.sin(15*u+s.c+drift));
        y+=scroll*(.21+d*.64)+flow.gazeY*(9+15*d);
        if(lane===2) fade=.75;
      }
      const pulse=flare?flicker*flicker:.28+.72*flicker;
      const size=flare?24+12*d:focus?12+9*d:3.9+5*d;
      const strength=flare ? .95 : focus ? .89 : .45+.41*d;
      star(x,y,near*size,s.col,flare?3:focus?1:0,fade*pulse*strength*(dark?1:.86),.41+.8*d);
    }
  }
  // 几颗更快的亮星沿弯曲的云带掠过，后面的细屑依次经过同一弯道。
  function glimmers(t,scroll) {
    if(room.reading) return;
    const tracks=small?3:5;
    for(let i=0;i<tracks;i++) {
      const s=dust[i+22], drift=t*.21;
      const u=fract(i*.38+.13+t*(.044+.021*s.k))*1.28-.14;
      const flash=smooth(.4+.56*Math.sin(t*.93+6*s.k));
      const glow=.25+.75*flash;
      const direction=i%2?1:-1;
      const ax=flow.gazeX*(13+18*s.u),ay=flow.gazeY*19+scroll*.9;
      for(let j=0;j<9;++j) {
        const tail=j/9, lag=tail*tail;
        const v=u-lag*(small?32:63)/w;
        const wave=i===2 || i===3 ? .148+.1*Math.sin(5*v+.55*drift+i*.49)
            :ridge(v,small)+.084*Math.sin(7.2*v-drift+i*.5)+.065*direction;
        const x=w*v+ax;
        const y=h*wave+ay+lag*10*Math.sin(t*.78+1.9*j+i);
        if(j) {
          star(x,y,(4+2*Math.cos(i+j*2))*near,s.col,0,glow*(1-tail)*.8,.88);
        } else {
          star(x,y,(22+17*flash)*near,s.col,3,glow,.88);
          star(x,y,(12+7*flash)*near,s.col,1,glow*.89,.88);
        }
      }
    }
  }
  function add(x,y,vx,vy,glint,short) {
    if(sparks.length>=94) sparks.shift();
    sparks.push({x,y,vx,vy,age:0,col:Math.floor(Math.random()*8),glint,
      life:(short ? .46 : 1.17)+Math.random()*(short ? .45 : .8),
      size:glint?22+14*Math.random():6+Math.random()*9});
  }
  function trail(x,y,dx,dy){
    const angle=Math.random()*tau,u=18*Math.cos(angle),v=18*Math.sin(angle);
    add(x+u,y+v,u*2-dx,v*2-dy-35,Math.random()<.12,true);
  }
  function burst(x,y) {
    const batch=waves.reduce((a,b)=>a.age>=b.age?a:b);
    batch.age=batch.age>=6 ? 0 : Math.min(batch.age,.8);
    for(let i=0;i<31;i++){
      const a=tau*Math.random(),r=flow.radius*(.35+Math.random()*.83);
      add(x,y,r*Math.cos(a),r*Math.sin(a),i%8===2,false);
    }
  }
  function breeze(dt) {
    for(let i=sparks.length-1;i>=0;i--) {
      const s=sparks[i],f=(s.age+=dt)/s.life;
      if(f>=1){sparks.splice(i,1);continue;}
      const travel=1-(1-f)**2;
      const x=s.x+travel*(s.vx-s.vy*f*.43);
      const y=s.y+travel*(s.vy+s.vx*f*.43)-16*f;
      star(x,y,s.size,s.col,s.glint?3:1,smooth(f*8)*(1-f*f),.59);
    }
  }
  function draw(t,dt,nightMode,scroll,space) {
    dark=nightMode;sky=dark?night:day;room=space;
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation=dark?"lighter":"source-over";
    for(let i=waves.length-1;i>=0;--i) {
      const wave=waves[i];
      if(wave.age>=6) continue;
      wave.age+=dt;
      wave.strength=smooth(wave.age/.8)*(1-smooth((wave.age-3)/3));
    }
    current(t,scroll);
    orbit(t,scroll);
    glimmers(t,scroll);
    breeze(dt);
    ctx.globalAlpha=1;
  }
  function clear(){
    sparks.length=0;
    for(const wave of waves) {wave.age=6;wave.strength=0;}
  }
  return {resize,draw,trail,burst,clear};
}
