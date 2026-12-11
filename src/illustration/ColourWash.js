import { smooth } from "./Field.js";

const washes = new WeakMap();
const mix = (_a,_b,_t) => _a+(_b-_a)*_t;

// 七处低频色样衔接两幅原画。在一幅中的花瓣，可能变成下一幅发梢上的返光。
function brushes(_plate) {
  if (washes.has(_plate)) return washes.get(_plate);
  const f=_plate.field, w=f.width,h=f.height;
  const studies=[[.25,.32],[.71,.30],[.30,.62],[.68,.67],[.49,.72],[.48,.23],[.58,.50]].map(([u,v],j)=>{
    let winner=null,max=-1;
    for(let y=2;y<h-2;y+=2) for(let x=2;x<w-2;x+=2) {
      const i=y*w+x,k=i*4,a=f.edge[i],c=f.rgba;
      if(a<.20) continue;
      const high=Math.max(c[k],c[k+1],c[k+2]),low=Math.min(c[k],c[k+1],c[k+2]);
      const dist=((x/w-u)/.17)**2+((y/h-v)/.20)**2;
      const light=f.light[i],score=Math.exp(-dist)*(.08+(high-low)/200)*(.34+.66*light)*a;
      if(score>max){max=score;winner={u:(x+.5)/w,v:(y+.5)/h,rgb:[c[k],c[k+1],c[k+2]]};}
    }
    const p=winner || {u,v,rgb:[179,200,238]};
    p.textures=[false,true].map(night=>{
      const sheet=document.createElement("canvas");sheet.width=84;sheet.height=30;
      const ctx=sheet.getContext("2d"),im=ctx.createImageData(84,30);
      const lum=p.rgb[0]*.22+p.rgb[1]*.66+p.rgb[2]*.12;
      for(let y=0,k=0;y<30;y++)for(let x=0;x<84;x++,k+=4){
        const sx=(x+.5)/84,sy=(y+.5)/30;
        const m=(sx-.5)*2, cross=(sy-.5)*2-.18*Math.sin(sx*6.1+j*.74)-.17*m*m;
        const density=Math.exp(-cross*cross*6)*(1-smooth(.20,1,Math.abs(m)))*
          (1-smooth(.53,1,Math.abs((sy-.5)*2)))*(.64+.36*Math.cos(sx*7.2-j*.4));
        for(let q=0;q<3;q++) {
          const local=lum+(p.rgb[q]-lum)*(night?1.17:1.40);
          im.data[k+q]=night ? local*.79+[247,241,255][q]*.21 : local*.87+[237,229,247][q]*.13;
        }
        im.data[k+3]=255*density;
      }
      ctx.putImageData(im,0,0);return sheet;
    });
    return p;
  });
  washes.set(_plate,studies);return studies;
}

export function drawColourWash(_ctx,_from,_to,_p,_dark) {
  if (!_from || !_to || _p<=.075 || _p>=.59) return;
  const w=_ctx.canvas.width,h=_ctx.canvas.height,base=Math.min(w,h);
  const from=brushes(_from),to=brushes(_to);
  const point=(p,plate)=>[(w-plate.width)/2+p.u*plate.width,(h-plate.height)/2+p.v*plate.height];
  _ctx.save();
  for(let j=0;j<from.length;j++) {
    const a=from[j],b=to[j],start=.065+.019*(j%4),end=.51+.016*(j%5);
    const t=smooth(start,end,_p), pulse=Math.sin(Math.PI*t);
    if(pulse<.008) continue;
    const [ax,ay]=point(a,_from),[bx,by]=point(b,_to);
    const side=j%2?1:-1;
    const dx=bx-ax,dy=by-ay;
    const x=mix(ax,bx,t)+side*.078*base*pulse;
    const y=mix(ay,by,t)-base*(.045+.014*j)*pulse;
    const angle=Math.atan2(dy-(.045+.014*j)*Math.PI*base*Math.cos(t*Math.PI),
      dx+side*.078*Math.PI*base*Math.cos(t*Math.PI));
    const sw=base*(.14+.21*pulse),sh=base*(.039+.060*pulse);
    _ctx.save();_ctx.translate(x,y);_ctx.rotate(angle);
    _ctx.globalAlpha=(1-t)*pulse*(_dark?.32:.23);
    _ctx.drawImage(a.textures[+!!_dark],-sw/2,-sh/2,sw,sh);
    _ctx.globalAlpha=t*pulse*(_dark?.29:.23);
    _ctx.drawImage(b.textures[+!!_dark],-sw/2,-sh/2,sw,sh);
    _ctx.restore();
  }
  _ctx.restore();
}
