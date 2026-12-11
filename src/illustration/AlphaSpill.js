// 透明底插画的环境色只来自确实存在的颜料。透明像素读回的 (0,0,0,0) 没有色义。
// 全不透明的原画直接保留旧版散射纹理，避免改变已经通过评审的画面。
const inspected = new WeakMap();
function hasTransparency(field) {
  if (!inspected.has(field)) {
    let transparent = false;
    for (let i = 3; i < field.rgba.length; i += 4) if (field.rgba[i] !== 255) { transparent = true; break; }
    inspected.set(field,transparent);
  }
  return inspected.get(field);
}
const stops = [[.23,.26,.33,.24],[.46,.13,.32,.26],[.74,.27,.31,.25],
  [.84,.52,.29,.33],[.70,.76,.35,.26],[.41,.83,.40,.24],[.17,.62,.28,.31]];
const smooth = t => (t=Math.max(0, Math.min(1,t)), t*t*(3-2*t));

export function protectSpill(plate, stage) {
  if (!plate || plate.checkedSpill || !plate.spill) return;
  plate.checkedSpill = true;
  const f=plate.field;
  if (!hasTransparency(f)) return;
  const lobes = [];
  for (const [u,v,rx,ry] of stops) {
    let total=0, pigment=0;
    const rgb=[0,0,0];
    for(let y=-3;y<=3;y++) for(let x=-3;x<=3;x++) {
      const sx=Math.min(f.width-1,Math.round(f.width*(u+x*.021)));
      const sy=Math.min(f.height-1,Math.round(f.height*(v+y*.022)));
      const k=sy*f.width+sx, w=(.25+.75*f.light[k])*(.10+.90*f.edge[k]);
      const ink=w*f.rgba[k*4+3]/255;
      total+=w; pigment+=ink;
      for(let c=0;c<3;c++) rgb[c]+=ink*f.rgba[4*k+c];
    }
    if(pigment>0) lobes.push({u,v,rx,ry,coverage:pigment/total,rgb:rgb.map(c=>c/pigment)});
  }
  for (const [night,layer] of plate.spill.entries()) {
    const w=layer.canvas.width,h=layer.canvas.height,pixels=layer.ctx.createImageData(w,h);
    for(let y=0,k=0;y<h;y++) for(let x=0;x<w;x++,k+=4) {
      const sx=(x+.5)/w,sy=(y+.5)/h;
      const u=(sx-.5)*stage.width/plate.width+.5,v=(sy-.5)*stage.height/plate.height+.5;
      let r=0,g=0,b=0,weight=0;
      for(const l of lobes) {
        const t=l.coverage*Math.exp(-1.52*(((u-l.u)/l.rx)**2+((v-l.v)/l.ry)**2));
        r+=t*l.rgb[0];g+=t*l.rgb[1];b+=t*l.rgb[2];weight+=t;
      }
      if(weight<=1e-5) continue;
      const margin=smooth((Math.min(sx/.185,(1-sx)/.185,sy/.18,(1-sy)/.18)-.03)/.97);
      const round=1-smooth((Math.hypot((sx-.5)*1.94,(sy-.5)*1.98)-.71)/.39);
      const luma=(.22*r+.66*g+.12*b)/weight, sat=night?1.31:1.20;
      pixels.data[k]=luma+(r/weight-luma)*sat; pixels.data[k+1]=luma+(g/weight-luma)*sat;
      pixels.data[k+2]=luma+(b/weight-luma)*sat;
      pixels.data[k+3]=255*Math.min(1,weight*.70)*margin*round*(night?.26:.23);
    }
    layer.ctx.putImageData(pixels,0,0);
  }
}
