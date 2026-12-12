import { ridge } from "./Field.js";

// 纹理只在首次进入或画幅改变时生成。云带与碎光分层，动画不必逐帧运算噪声。
let seed = 371;
const random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
const lut = Float32Array.from({length:65536}, () => 2*random()-1);
const clamp = x => Math.min(1, Math.max(0,x));
const smooth = x => x*x*(3-2*x);
const step = (a,b,x) => smooth(clamp((x-a)/(b-a)));
const bell = x => Math.exp(-x*x);

function noise(x,y) {
  const a = Math.floor(x), b = Math.floor(y), i = (a+256*b)&65535;
  const f = smooth(x-a), g = smooth(y-b);
  return (lut[i]*(1-f)+lut[(i+1)&65535]*f)*(1-g)
       + (lut[(i+256)&65535]*(1-f)+lut[(i+257)&65535]*f)*g;
}

function fbm(x,y,count) {
  let k = .57, result = 0;
  for (let i=0; i<count; i++) {
    result += k*noise(x,y);
    const q = 1.76*x+1.13*y+8.1;
    y = -1.13*x+1.76*y+12.7;
    x = q;
    k *= .543;
  }
  return result;
}

function clearance(x,y,small,quiet) {
  if (quiet) return .87;
  const fx = small ? (x-.49)/.49 : (x-.719)/.232;
  const fy = small ? (y-.59)/.116 : (y-.47)/.215;
  const art = step(.57,1.5,fx**4+fy**4);
  const type = small ? step(.25,.46,y)+step(.56,.88,x)
                     : step(.27,.49,x)+step(.56,.76,y)+step(.46,.23,y);
  return art*(.06+.94*clamp(type))*(.2+.8*step(.058,.165,y))*(.22+.78*step(.946,.849,y));
}

function cloud(small,near,quiet) {
  const w = small ? (near ? 306 : 514) : (near ? 520 : 928);
  const h = Math.round(w * (small ? 2.05 : .625));
  const layer = new OffscreenCanvas(w,h), c = layer.getContext("2d");
  const texture = c.createImageData(w,h), data = texture.data;
  for (let j=0,i=0; j<h; ++j) for (let k=0; k<w; ++k,i+=4) {
    const x=k/w, y=j/h, guard=clearance(x,y,small,quiet);
    if (guard < .01) continue;
    const u=(small ? 3.1 : 5.2)*x+(near ? 14 : 0), v=(small ? 5.1 : 3.7)*y;
    const q=fbm(u+3.35,v+41.3,4), r=fbm(u-14.1+q,v+q*.55,4);
    const twist=y-ridge(x,small)+(small ? .051 : .102)*q+.033*r;
    const a=twist/(small ? .073 : .116);
    const t=fbm(u*1.78+q+1.31*r,twist*10.3+1.5*q+1.17*r,7);
    const lace=1-Math.abs(fbm(u*2.45+t*2.27,twist*13.1+1.7*t+r,5));
    const dust=clamp(.54+.64*t+.25*q+.44*(lace-.72));
    const core=small ? .69+.58*bell((x-.83)*5) : .56+.75*bell((x-.322)*5)+.66*bell((x-.91)*8);
    const edge=bell((a+.46-t*.42)*6.15)+.44*bell((a-.56-q*.43)*8);
    const wing=bell((a+1.87+t*.54)*1.72)*(.22+.65*clamp(r+.4));
    const streak=(1.05*bell(a)+.7*bell((a+.49)*2.4)+.58*edge+wing)*(.13+2.4*dust*dust)+.32*bell(a*.46);
    const secondary=(small ? .35 : .53)*bell((y-(small ? .48 : .21)+x*.22+.073*r)*7)*clamp(.7+q+t);
    const raw=guard*(near ? .39 : 1)*(streak*core+secondary);
    const energy=raw<1.4 ? raw : 1.4+1.48*(1-Math.exp((1.4-raw)*.67));
    const warm=clamp(.37+.32*t+.17*q+.4*bell((a+.38)*1.8)+.18*bell((x-.58)*4)-.24*bell((x-.07)*5));
    const ivory=clamp((energy-1.49)*.55)*warm;
    data[i]=(22+warm*59+ivory*22)*energy;
    data[i+1]=(45-16*warm+ivory*35)*energy;
    data[i+2]=(96-35*warm+ivory*5)*energy;
    data[i+3]=255;
  }
  c.putImageData(texture,0,0);
  if (!near) {
    // 远星随云缓行。前景的运动、指针视差及散景交给网站自己的星空。
    seed = 34718;
    c.globalCompositeOperation="lighter";
    const n=small ? 3100 : 5000;
    for (let i=0; i<n; i++) {
      const x=random(), y=i<n*.57 ? random() : ridge(x,small)+(random()+random()+random()-1.5)*(small ? .12 : .18);
      const fade=clearance(x,y,small,quiet);
      if (fade<.2) continue;
      const big=random()**7.3, diameter=.41+.92*big;
      c.globalAlpha=fade*(.16+.44*random()+.19*big);
      c.fillStyle=["#ebecff","#ffe4de","#adaaff","#c4dfff"][i%4];
      c.fillRect(x*w,y*h,diameter,diameter);
    }
  }
  return layer.transferToImageBitmap();
}

self.onmessage = ({data:{small,quiet}}) => {
  const far=cloud(small,false,quiet), near=cloud(small,true,quiet);
  self.postMessage([far,near],[far,near]);
};
