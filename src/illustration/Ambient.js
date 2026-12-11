import { initNebulaBackground as mount } from "../lib/nebulaBackground.js";

// 主线程吃紧时远景星云复用星点图集，在成像期间进一步降低刷新频率。
const budget = { constrained: false, moving: false };
const tile = 32, cols = 8;
let atlas, stampTheme, stampTime, baked;

// 保留每颗星的原始三维位置、远近大小和当前主题。亮点在同一小图集内复用，
// 慢设备在转场期间无需为数百颗远星反复创建渐变、圆弧和描边。
function drawDistantStar(ctx, x, y, radius, index, now, night, colours) {
  if (!atlas) {
    atlas = document.createElement("canvas");
    atlas.width = atlas.height = tile * cols;
  }
  if (night !== stampTheme || !baked || now-stampTime > 6500) {
    stampTheme = night; stampTime = now; baked = new Set();
  }
  const id = Math.min(63, Math.floor(index/7));
  const ox = (id % cols)*tile, oy = Math.floor(id/cols)*tile;
  if (!baked.has(id)) {
    const c = atlas.getContext("2d"), rgb = colours(id*7+3, stampTime), r = 13;
    c.clearRect(ox,oy,tile,tile);c.save();c.translate(ox+16,oy+16);
    const g=c.createRadialGradient(0,0,r/2,0,0,r);
    g.addColorStop(0,rgb.c0);g.addColorStop(.52,rgb.c1);g.addColorStop(.82,rgb.c2);g.addColorStop(1,rgb.c3);
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.fillStyle=g;c.fill();
    if (!night) {
      c.strokeStyle=rgb.ring;c.lineWidth=1.45;c.beginPath();c.arc(0,0,.96*r,0,2*Math.PI);c.stroke();
      c.fillStyle=rgb.shine;c.beginPath();c.arc(-.26*r,-.26*r,.18*r,0,2*Math.PI);c.fill();
    }
    c.restore();baked.add(id);
  }
  ctx.globalCompositeOperation="lighter";
  const side=tile*radius/13;
  ctx.drawImage(atlas,ox,oy,tile,tile,x-side*.5,y-side*.5,side,side);
}
export function setAmbientBudget(constrained, moving) {
  budget.constrained = constrained;
  budget.moving = moving;
}
export const initNebulaBackground = () => mount({
  frameInterval: () => budget.constrained ? (budget.moving ? 1000/24 - 1 : 1000/36 - 1) : 0,
  starPainter: () => budget.constrained ? drawDistantStar : null,
  pointerBursts: true
});
