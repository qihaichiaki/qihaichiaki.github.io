// 云气、远处的微尘和原有三维粒子共用一条斜贯画面的脊线。
export function ridge(x, small) {
  return small
    ? .768 - .46*x + .044*Math.sin(5*x - .6)
    : .87 - .38*x - .404*x*x + .037*Math.sin(x*5.1 - 1.9);
}
