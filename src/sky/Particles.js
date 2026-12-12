import { ridge } from "./Field.js";
import { mistColors, orbitRate, driftRate } from "./Starlight.js";

// 同一束光分为有焦点的远星和失焦的近景。每套主题只生成一次小图集。
const tile = 48;
function makeStars(night) {
  const colors = mistColors(night);
  const atlas = document.createElement("canvas");
  atlas.width = colors.length * tile;
  atlas.height = 3 * tile;
  const context = atlas.getContext("2d");
  if (!context) return null;
  for (const [i, color] of colors.entries()) {
    for (let row=0; row<3; row++) {
      const soft = row === 1;
      const x = (i + .5) * tile, y = (row + .5) * tile;
      const glow = context.createRadialGradient(x, y, 0, x, y, tile / 2);
      glow.addColorStop(0, night ? "#fff9fa" : color);
      glow.addColorStop(soft ? .38 : .16, color + (soft ? "af" : "f5"));
      glow.addColorStop(soft ? .67 : .40, color + (soft ? "5a" : "40"));
      glow.addColorStop(1, color + "00");
      context.fillStyle = glow;
      context.fillRect(x - tile / 2, y - tile / 2, tile, tile);
      if (row === 2) {
        context.save();
        context.translate(x,y);
        context.rotate(.16);
        context.fillStyle = night ? "#fff9ed" : "#fff";
        for (let j=0; j<4; j++) {
          context.rotate(Math.PI/2);
          context.beginPath();
          context.moveTo(-1.9,0);
          context.lineTo(0,j%2 ? 22 : 14);
          context.lineTo(1.9,0);
          context.fill();
        }
        context.restore();
      }
    }
  }
  return atlas;
}

// 沿用 src/lib/nebulaBackground.js 的正弦星团、XYZ 旋转和相机投影。
// 一颗星只存初始坐标与相位。公共变换每帧算一次，转速按原来 60 Hz 的速度换算。
const tau = Math.PI * 2;
const phase = () => tau*Math.random();
const vertex = () => Math.sin(phase());
const cluster = () => Array.from({length:200}, () => ({
  x:vertex(), y:vertex(), z:vertex(), a:phase(), b:phase(), c:phase()
}));

export function createParticles(canvas, flow) {
  const ctx = canvas.getContext("2d");
  const day = makeStars(false), night = makeStars(true);
  if (!ctx || !day || !night) return null;
  const stars = cluster(), sparks = [];
  let w, h, small, diff, dpr;

  function resize(width,height) {
    w = width;
    h = height;
    small = w <= 900 && w <= h;
    diff = Math.min(220,Math.max(130,Math.min(w,h)*.18));
    dpr = Math.min(devicePixelRatio || 1,2,Math.sqrt(3200000/(w*h)));
    canvas.width = Math.round(dpr*w);
    canvas.height = Math.round(dpr*h);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    sparks.length = 0;
  }

  function draw(x,y,size,col,row,alpha,atlas) {
    ctx.globalAlpha = Math.min(1,alpha);
    ctx.drawImage(atlas, col*tile, row*tile, tile, tile, x-size/2, y-size/2, size, size);
  }

  // 一次按下只在落点放出一小簇星尘，不再让整个星团增加 100 颗并永久换位。
  function scatter(x,y,count,radius,inward=false) {
    for (let i=0; i<count; ++i) {
      const angle = phase(), depth = Math.random();
      const r = radius*(.25+.75*depth);
      const dust = count === 1, glint = dust ? Math.random()<.09 : i%9 === 0;
      if (sparks.length >= 112) sparks.shift();
      sparks.push({
        x, y, angle, r, inward, age:0, orbit:radius>200,
        life:(.84+Math.random()*.96)*(dust ? .72 : inward ? 1.27 : 1),
        size:(glint ? (dust ? 10 : 17) : 5) + 6*depth,
        col:dust ? Math.floor(Math.random()*4) : i%4, row:glint ? 2 : 0
      });
    }
  }

  function paint(t,dt,dark,enabled) {
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    const atlas = dark ? night : day;
    const rot = t*orbitRate, c = Math.cos(rot), s = Math.sin(rot);
    const drift = t*driftRate;
    // 保留景深视差，限定镜头转角，避免扫过半屏时近星瞬间飞出视野。
    const camX = -flow.gazeX * Math.min(40,w*.054);
    const camY = flow.gazeY * Math.min(30,h*.047);
    const xz = Math.sqrt(149*149+camX*camX), xyz = Math.sqrt(xz*xz+camY*camY);
    const cp = 149/xz, sp = -camX/xz, ct = xz/xyz, st = camY/xyz;
    for (let i=0; i<stars.length; ++i) {
      const star = stars[i];
      const x0 = star.x*w/5, y0 = star.y*h/5, z0 = star.z*w/5;
      const y1 = y0*c-z0*s, z1 = y0*s+z0*c;
      const x2 = x0*c+z1*s;
      const z = z1*c-x0*s+diff*Math.sin(drift+star.c);
      const x = x2*c-y1*s+diff*Math.cos(drift+star.a);
      const y = x2*s+y1*c+diff*Math.sin(drift+star.b);
      const plane = z*cp-x*sp;
      const depth = 150-plane*ct-y*st;
      if (depth < 22) continue;
      const p = 149/depth;
      let px = w*.5+(x*cp+z*sp-camX)*p;
      let py = h*.5-(y*ct-plane*st-camY)*p;
      if (px < -80 || px > w+80 || py < -80 || py > h+80) continue;

      const u = px/w, v = py/h;
      const offset = v-ridge(u,small);
      const ribbon = enabled ? Math.exp(-54*offset*offset) : 0;
      const beat = t*.5+i*2.4, sway = Math.sin(beat);
      flow.sample(px,py);
      const drag = Math.min(1.38,.55+p*.43);
      px += ribbon*6*sway+flow.x*drag;
      py += flow.y*drag-ribbon*(offset*h*.19+3*sway);
      const dx = small ? (u-.26)/.54 : (u-.25)/.23;
      const dy = small ? (v-.24)/.16 : (v-.50)/.21;
      const quiet = 1-.87*Math.exp(-dx*dx-dy*dy);
      const glint = i%13===2, soft = !glint && i%5===0;
      const size = glint ? Math.min(33,12*p+8) : Math.min(soft?40:24,(soft?8:6.2)*p+2);
      const pulse = .84+.16*Math.cos(beat*1.6);
      const alpha = quiet*pulse*(dark ? .88 : .66)/(1+.11*p) * Math.min(1,(depth-22)/34) * (1+flow.light);
      const warm = ribbon*.85, row = glint ? 2 : soft ? 1 : 0;
      draw(px,py,size,i%2,row,alpha*(1-warm*.75),atlas);
      if (warm>.01) draw(px,py,size,i%2+2,row,alpha*warm,atlas);
    }

    for (let i=sparks.length-1; i>=0; i--) {
      const k = sparks[i], f = (k.age+=dt)/k.life;
      if (f>=1) { sparks.splice(i,1); continue; }
      const progress = 1-(1-f)**2;
      const angle = k.angle + progress*.56;
      const range = k.orbit ? (k.inward ? 1.33-progress*.74 : .68+progress*.8) : .08+progress*.92;
      const x = k.x+Math.cos(angle)*range*k.r;
      const y = k.y+Math.sin(angle)*range*k.r*(k.orbit ? .78 : 1);
      flow.sample(x,y);
      const opacity = Math.min(1,f*10) * (1-f*f) * (dark ? .91 : .73);
      draw(x+flow.x*.78,y+flow.y*.78,k.size,k.col,k.row,opacity,atlas);
    }
    ctx.globalAlpha = 1;
  }
  return { resize, paint, scatter, clear:() => { sparks.length = 0; } };
}
