// 星云的反向纹理采样和粒子的正向位移共用这张网。所有距离用 CSS 像素，时间用秒。
const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
const columns = 72, rows = 48;
export const gridWidth = columns + 1, gridHeight = rows + 1;

export class Flow {
  constructor() {
    const length = gridWidth * gridHeight;
    this.field = new Float32Array(3 * length);
    this.speed = new Float32Array(2 * length);
    this.waves = [];
    this.gazeX = this.gazeY = 0;
    this.reset();
  }

  reset() {
    this.field.fill(0);
    this.speed.fill(0);
    this.waves.length = 0;
    this.pointer = null;
    this.active = this.targetX = this.targetY = 0;
    this.gazeX = this.gazeY = 0;
  }

  resize(width, height) {
    this.reset();
    this.width = width;
    this.height = height;
    this.dx = width / columns;
    this.dy = height / rows;
    this.radius = clamp(Math.min(width, height) * .18, 90, 174);
  }

  move(x, y, enabled) {
    this.targetX = 2 * x / this.width - 1;
    this.targetY = 2 * y / this.height - 1;
    if (!enabled) return;
    this.pointer ??= { x, y };
    this.pointer.toX = x;
    this.pointer.toY = y;
    this.active = 2.6;
  }

  leave() {
    if (this.pointer) this.active = 2.6;
    this.pointer = null;
    this.targetX = this.targetY = 0;
  }

  pulse(x, y, radius, inward = false) {
    if (this.waves.length === 4) this.waves.shift();
    this.waves.push({x, y, radius, inward, age:0});
    this.active = 3;
  }

  // 只处理指针附近的网格。两侧的雾向外分流，尾端保留切向速度，松手后回卷。
  stir(x, y, dx, dy, dt) {
    const r = this.radius, speed = Math.hypot(dx, dy);
    const left = Math.max(0, Math.floor((x-r)/this.dx));
    const right = Math.min(columns, Math.ceil((x+r)/this.dx));
    const top = Math.max(0, Math.floor((y-r)/this.dy));
    const bottom = Math.min(rows, Math.ceil((y+r)/this.dy));
    for (let j=top; j<=bottom; j++) for (let i=left; i<=right; i++) {
      const u = (i*this.dx-x)/r, v = (j*this.dy-y)/r;
      const d = 1-u*u-v*v;
      if (d <= 0) continue;
      const k = j*gridWidth+i, f = d*d*d;
      const outward = speed*8 + 210*dt;
      const spin = speed*4 + 115*dt;
      this.speed[k*2] += f * (dx*3.3 + u*outward - v*spin);
      this.speed[k*2+1] += f * (dy*3.3 + v*outward + u*spin);
      const heat = k*3+2;
      this.field[heat] += (1-this.field[heat]) * f*f * Math.min(1, speed*.023 + dt*1.45);
    }
  }

  // 空白处的光波向外传递。切图时用同一组力先向外散开，再向新画面汇聚。
  wave(w, dt) {
    w.age += dt;
    const t = Math.min(1, w.age / 1.35), edge = 1-(1-t)**2;
    const r = w.radius * (w.inward ? 1.18-edge*.78 : .05 + edge*.97);
    const band = w.radius * (.22 + .07*t), reach = r+band;
    const strength = Math.sin(Math.PI*Math.sqrt(t)) * (1-t) * dt;
    const force = (w.inward ? -1 : 1) * strength * Math.min(4000,w.radius*17);
    for (let j=0; j<=rows; j++) {
      const y = j*this.dy-w.y;
      if (Math.abs(y)>reach) continue;
      for (let i=0; i<=columns; i++) {
        const x = i*this.dx-w.x;
        if (Math.abs(x)>reach) continue;
        const dist = Math.sqrt(x*x+y*y), a = (dist-r)/band;
        if (Math.abs(a)>=1) continue;
        const k = j*gridWidth+i, f = (1-a*a)**2, push = force * f/(dist+8);
        this.speed[2*k] += push*(x-y*.3);
        this.speed[2*k+1] += push*(y+x*.3);
        this.field[3*k+2] += (1-this.field[3*k+2]) * f * strength * 5;
      }
    }
  }

  step(dt) {
    const ease = 1-Math.exp(-dt*4.5);
    this.gazeX += (this.targetX-this.gazeX)*ease;
    this.gazeY += (this.targetY-this.gazeY)*ease;
    if (!this.active) return;
    this.active = Math.max(0,this.active-dt);
    const p = this.pointer;
    if (p) {
      const dx = p.toX-p.x, dy = p.toY-p.y;
      const distance = Math.hypot(dx, dy);
      // 指针事件只写入终点。按路径长度补采样，快速横扫或触屏输入都不会留下断点。
      const n = clamp(Math.ceil(distance / (this.radius*.25)), 1, 16);
      const scale = Math.min(1, (this.radius*1.6)/(distance || 1));
      for (let i=1; i<=n; i++)
        this.stir(p.x+dx*i/n, p.y+dy*i/n, dx*scale/n, dy*scale/n, dt/n);
      p.x = p.toX;
      p.y = p.toY;
    }
    for (let k=this.waves.length-1; k>=0; k--) {
      this.wave(this.waves[k],dt);
      if (this.waves[k].age >= 1.35) this.waves.splice(k,1);
    }
    const { field, speed } = this;
    const fade = Math.exp(-dt*2.85), drag = Math.exp(-dt*6.8), pull = 19*dt;
    for (let i=0,k=0; i<field.length; i+=3,k+=2) {
      speed[k] = (speed[k]-field[i]*pull)*drag;
      speed[k+1] = (speed[k+1]-field[i+1]*pull)*drag;
      field[i] = clamp(field[i]+speed[k]*dt,-50,50);
      field[i+1] = clamp(field[i+1]+speed[k+1]*dt,-50,50);
      field[i+2] *= fade;
    }
  }

  // 用双线性插值取出任意星点所在的位移和余光，不在逐星循环分配对象。
  sample(x, y) {
    const u = clamp(x / this.dx, 0, columns-.001), v = clamp(y / this.dy, 0, rows-.001);
    const i = u|0, j = v|0, a = u-i, b = v-j, s = this.field;
    const k = 3*(j*gridWidth+i), l = k+3*gridWidth;
    const ac = (1-a)*(1-b), bc = a*(1-b), ad = (1-a)*b, bd = a*b;
    this.x = ac*s[k]+bc*s[k+3]+ad*s[l]+bd*s[l+3];
    this.y = ac*s[k+1]+bc*s[k+4]+ad*s[l+1]+bd*s[l+4];
    this.light = ac*s[k+2]+bc*s[k+5]+ad*s[l+2]+bd*s[l+5];
  }
}
