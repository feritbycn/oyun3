// Moloz: iki katmanlı, çarpışmalı 2B tanecik fiziği (konum tabanlı).
export const MAX = 432;
const SLAB = 1.45, CHUTE_L = -0.8, CHUTE_R = 3.42, WALL = 3.06, CELL = 0.5, GW = 18, GH = 34;
export class Rubble {
  constructor() {
    const f = () => new Float32Array(MAX);
    Object.assign(this, { x: f(), y: f(), ox: f(), oy: f(), vx: f(), vy: f(), r: f(), rot: f(), spin: f(), z: f() });
    this.on = new Uint8Array(MAX);
    this.head = new Int16Array(GW * GH);
    this.next = new Int16Array(MAX);
    this.heights = new Float32Array(6).fill(7);
    this.feed = true;
    this.acc = 0;
    for (let i = 0; i < MAX; i++) this.r[i] = 0.135 + 0.095 * Math.random() ** 1.4;
  }
  reset() {
    this.on.fill(0);
    this.feed = true;
    this.vx.fill(0);
    this.vy.fill(0);
    let i = 0;
    for (const layer of [0, 1])
      for (let y = 1.86; y < 5.7; y += 0.345)
        for (let x = CHUTE_L + 0.24; x < CHUTE_R - 0.2; x += 0.375) {
          i = this.free(layer);
          if (i < 0) break;
          this.place(i, x + Math.random() * 0.06, y + Math.random() * 0.05);
        }
    for (let k = 0; k < 70; k++) this.step(1 / 60);
  }
  free(layer) {
    for (let i = layer; i < MAX; i += 2) if (!this.on[i]) return i;
    return -1;
  }
  place(i, x, y) {
    this.on[i] = 1;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = 0;
    this.vy[i] = -1;
    this.spin[i] = 0;
    this.rot[i] = Math.random() * 6.28;
    this.z[i] = (i & 1 ? 0.1 : -0.24) + Math.random() * 0.09;
  }
  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= 1 / 120) {
      this.step(1 / 120);
      this.acc -= 1 / 120;
    }
  }
  step(dt) {
    const { x, y, ox, oy, vx, vy, r, on } = this;
    if (this.feed)
      for (const layer of [0, 1]) {
        const px = CHUTE_L + 0.3 + Math.random() * (CHUTE_R - CHUTE_L - 0.6);
        let ok = true;
        for (let i = layer; i < MAX; i += 2) if (on[i] && y[i] > 5.55 && Math.abs(x[i] - px) < 0.44) { ok = false; break; }
        const i = ok ? this.free(layer) : -1;
        if (i >= 0) this.place(i, px, 6.05);
      }
    for (let i = 0; i < MAX; i++) {
      if (!on[i]) continue;
      vy[i] -= 17 * dt;
      ox[i] = x[i];
      oy[i] = y[i];
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (y[i] < -8.6) on[i] = 0;
    }
    for (let it = 0; it < 3; it++) {
      this.head.fill(-1);
      for (let i = 0; i < MAX; i++) {
        if (!on[i]) continue;
        this.bounds(i);
        const cx = Math.max(0, Math.min(GW - 1, ((x[i] + 4.2) / CELL) | 0)), cy = Math.max(0, Math.min(GH - 1, ((y[i] + 9) / CELL) | 0));
        for (let gy = Math.max(0, cy - 1); gy <= Math.min(GH - 1, cy + 1); gy++)
          for (let gx = Math.max(0, cx - 1); gx <= Math.min(GW - 1, cx + 1); gx++)
            for (let j = this.head[gy * GW + gx]; j >= 0; j = this.next[j]) {
              if ((i ^ j) & 1) continue;
              const dx = x[i] - x[j], dy = y[i] - y[j], m = r[i] + r[j], d2 = dx * dx + dy * dy;
              if (d2 >= m * m || d2 < 1e-9) continue;
              const d = Math.sqrt(d2), k = ((m - d) * 0.42) / d;
              x[i] += dx * k; y[i] += dy * k;
              x[j] -= dx * k; y[j] -= dy * k;
              // yüzey sürtünmesi: teğetsel kaymayı azalt
              const tx = -dy / d, ty = dx / d, s = ((x[i] - ox[i] - x[j] + ox[j]) * tx + (y[i] - oy[i] - y[j] + oy[j]) * ty) * 0.14;
              x[i] -= tx * s; y[i] -= ty * s;
              x[j] += tx * s; y[j] += ty * s;
            }
        const c = cy * GW + cx;
        this.next[i] = this.head[c];
        this.head[c] = i;
      }
    }
    for (let i = 0; i < MAX; i++) {
      if (!on[i]) continue;
      this.bounds(i);
      vx[i] = Math.max(-9, Math.min(9, ((x[i] - ox[i]) / dt) * 0.994));
      vy[i] = Math.max(-15, Math.min(4, ((y[i] - oy[i]) / dt) * 0.997));
      if (vx[i] * vx[i] + vy[i] * vy[i] < 0.03) {
        vx[i] *= 0.6;
        vy[i] *= 0.6;
        this.spin[i] *= 0.8;
      }
      this.spin[i] += ((-vx[i] / r[i]) * 0.75 - this.spin[i]) * 0.08;
      this.rot[i] += this.spin[i] * dt;
    }
  }
  bounds(i) {
    const { x, y, r } = this, R = r[i];
    if (y[i] > SLAB + 0.1) {
      if (x[i] < CHUTE_L + R) x[i] = CHUTE_L + R;
      if (x[i] > CHUTE_R - R) x[i] = CHUTE_R - R;
    } else {
      if (x[i] < R - WALL) x[i] = R - WALL;
      if (x[i] > WALL - R) x[i] = WALL - R;
    }
    this.box(i, -9, -1, SLAB, SLAB + 0.21);
    this.box(i, WALL, 9, -20, 1.42);
    for (let c = 0; c < 6; c++) if (this.heights[c] > 0.02) this.box(i, c - 3, c - 2, -20, -5.55 + this.heights[c]);
  }
  box(i, x0, x1, y0, y1) {
    const { x, y } = this, R = this.r[i], qx = Math.max(x0, Math.min(x1, x[i])), qy = Math.max(y0, Math.min(y1, y[i])), dx = x[i] - qx, dy = y[i] - qy, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), k = (R - d) / d;
      x[i] += dx * k;
      y[i] += dy * k;
    } else if (y1 - y[i] < 0.6) y[i] = y1 + R;
    else if (y0 > -10) y[i] = y0 - R;
    else x[i] += x[i] < (x0 + x1) / 2 ? -0.04 : 0.04;
  }
}
