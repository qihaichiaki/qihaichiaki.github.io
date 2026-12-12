// 星流使用饱和的色边，首屏透过云气，星核更浅。流萤只借用蓝、粉两端的微光。
const daylight = ["#426acb","#8460d1","#3967d5","#c54898","#cf7552","#1e94ac","#7461b8","#427fcb"];
const moonlight = ["#4e9bff","#a263ff","#696dff","#fb75c7","#ffad5f","#40dbff","#cf88ff","#60b3ff"];
export const starColors = dark => dark ? moonlight : daylight;
export const mistColors = dark => [0,1,3,4].map(i => {
  const color = starColors(dark)[i];
  if (!dark) return color;
  return color.replace(/[\da-f]{2}/g, hex => Math.round(parseInt(hex,16)*.55+255*.45).toString(16));
});
export const starRGB = index => moonlight[index].slice(1).match(/../g).map(hex => parseInt(hex,16)/255);

// 两个星群使用同一相位，进入下一页或重新进入近况时也从当前时间开始。
export const starTime = () => (performance.timeOrigin + performance.now()) / 1000;
export const orbitRate = 2*Math.PI/60;
export const driftRate = 2*Math.PI/150;
