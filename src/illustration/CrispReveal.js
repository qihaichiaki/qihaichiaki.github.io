import { LocalFocusReveal } from "./LocalFocus.js";
import { protectSpill } from "./AlphaSpill.js";

// 稳态图像保留源采样密度，直到浏览器最后一次合成位移、俯仰和悬停缩放。
// 转场仍沿用原画布的工作分辨率，粒子与模糊层无需承担稳态细线的像素成本。
function makeContourMask(_field) {
  const {width:w,height:h,edge}= _field;
  const mask=document.createElement("canvas");mask.width=w;mask.height=h;
  const c=mask.getContext("2d"), pixels=c.createImageData(w,h);
  for(let i=0;i<edge.length;i++) pixels.data[4*i+3]=Math.round(edge[i]*255);
  c.putImageData(pixels,0,0);
  return mask;
}

export class CrispReveal extends LocalFocusReveal {
  constructor(_canvas,_paint) {
    super(_canvas,_paint);
    this.m_layer=document.createElement("canvas");
    this.m_layer.className="crisp-original";this.m_layer.setAttribute("aria-hidden","true");
    this.m_ctxCrisp=this.m_layer.getContext("2d");_canvas.after(this.m_layer);
  }
  prepare(_asset,_moving=true) {
    const plate=super.prepare(_asset,_moving);
    protectSpill(plate,this.m_canvas);
    return plate;
  }
  render(_frame){
    this.m_still=!_frame.to && !!_frame.from && !!this.m_ctxCrisp;
    this.m_layer.hidden=!this.m_still;
    super.render(_frame);
  }
  drawPlate(_plate,_t,_incoming,_dark){
    if(!this.m_still) return super.drawPlate(_plate,_t,_incoming,_dark);
    const layer=this.m_layer, image=_plate.asset.image, c=this.m_ctxCrisp;
    if(this.m_lastAsset!==_plate.asset){
      const fit=Math.min(1,1550/Math.max(image.naturalWidth,image.naturalHeight));
      layer.width=Math.max(1,Math.round(image.naturalWidth*fit));layer.height=Math.max(1,Math.round(image.naturalHeight*fit));
      c.imageSmoothingQuality="high";c.drawImage(image,0,0,layer.width,layer.height);
      // 低分辨率场只控制轮廓覆盖率。嘴角、发丝等细线的明暗来自原画。
      c.globalCompositeOperation="destination-in";c.drawImage(makeContourMask(_plate.field),0,0,layer.width,layer.height);
      c.globalCompositeOperation="source-over";this.m_lastAsset=_plate.asset;
    }
    const sw=this.m_canvas.width,sh=this.m_canvas.height;
    layer.style.left=(100*Math.round((sw-_plate.width)/2)/sw)+"%";layer.style.top=(100*Math.round((sh-_plate.height)/2)/sh)+"%";
    layer.style.width=(100*_plate.width/sw)+"%";layer.style.height=(100*_plate.height/sh)+"%";
    layer.style.opacity=_dark?".935":".975";
  }
}
