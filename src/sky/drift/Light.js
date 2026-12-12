import { starColors } from "../Starlight.js";

// 四种焦距共用一张小图集。夜景让星核先亮，日景靠色边与偏心反光留住透明感。
export const tile=72;

export function atlas(dark) {
  const field=document.createElement("canvas");
  field.width=8*tile;field.height=4*tile;
  const ctx=field.getContext("2d");
  if(!ctx) return;
  for(const [i,c] of starColors(dark).entries()) for(let j=0;j<4;j++){
    ctx.save();
    ctx.translate((i+.5)*tile,(j+.5)*tile);
    const r=tile*.5;
    const soft=j===2, glint=j===3;
    const glow=ctx.createRadialGradient(0,0,0,0,0,r);
    if(soft) {
      glow.addColorStop(0,dark?"#fff6fcdf":c+"b6");
      glow.addColorStop(.25,c+"d6");
      glow.addColorStop(.39,c+"92");
      glow.addColorStop(.54,c+"28");
    } else {
      const focus=j===0 ? .28 : glint ? .104 : dark ? .216 : .178;
      glow.addColorStop(0,dark?"#ffffff":"#fffaff");
      glow.addColorStop(focus*(dark ? .73 : .5),dark?"#fffcfc":c+"ed");
      glow.addColorStop(focus,c);
      glow.addColorStop(focus*1.25,c+(dark?"94":"ab"));
      glow.addColorStop(.55,c+(dark?"26":"1d"));
    }
    glow.addColorStop(1,c+"00");
    ctx.fillStyle=glow;
    ctx.fillRect(-r,-r,tile,tile);
    if(!dark && j===1) {
      ctx.strokeStyle=c+"b4";
      ctx.lineWidth=1.4;
      ctx.beginPath();ctx.arc(0,0,9.1,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle="#ffffffc7";ctx.beginPath();ctx.arc(-2,-2,2.2,0,Math.PI*2);ctx.fill();
    }
    if(glint) {
      ctx.rotate(.17);
      for(let n=0;n<4;n++) {
        ctx.rotate(Math.PI/2);
        const len=n%2?34:23;
        const beam=ctx.createLinearGradient(0,0,0,len);
        beam.addColorStop(0,dark?"#fffdf9":c);
        beam.addColorStop(.48,dark?"#fff8eea6":c+"92");
        beam.addColorStop(1,c+"00");
        ctx.fillStyle=beam;
        ctx.beginPath();ctx.moveTo(-2.3,0);ctx.quadraticCurveTo(-.65,7,0,len);
        ctx.quadraticCurveTo(.65,7,2.3,0);ctx.fill();
      }
    }
    ctx.restore();
  }
  return field;
}
