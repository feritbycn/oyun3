// Tehdit yığını: iki katmanlı, çarpışmalı 2B fizik (konum tabanlı).
// Kaya, canavar ve örümcek tek gövde; yılan ise birbirine bağlı boğumlardan oluşur.
export const MAX = 432, SEG = 14, SNAKES = 30;
const SLAB = 1.45, CHUTE_L = -0.8, CHUTE_R = 3.42, WALL = 3.06, CELL = 0.5, GW = 18, GH = 34, LINK = 0.185;
const KIND = {
  rock: { r: [0.135, 0.095], cap: 432, gx: 0.375, gy: 0.345, g: 17, z: 0.09 },
  snake: { r: [0.14, 0.03], cap: 420, gx: 0, gy: 0.29, g: 15, z: 0.05 },
  beast: { r: [0.29, 0.11], cap: 150, gx: 0.74, gy: 0.68, g: 17, z: 0.08 },
  spider: { r: [0.26, 0.07], cap: 170, gx: 0.6, gy: 0.56, g: 15, z: 0.09 },
};
/** Boğum dizini: yılan s, boğum j. Çift/tek dizin katmanı belirler. */
export const seg = (s, j) => (s & 1) + 2 * ((s >> 1) * SEG + j);
export class Rubble {
  constructor() {
    const f = () => new Float32Array(MAX);
    Object.assign(this, { x: f(), y: f(), ox: f(), oy: f(), vx: f(), vy: f(), r: f(), rot: f(), spin: f(), z: f(), ph: f() });
    this.on = new Uint8Array(MAX);
    this.loose = new Uint8Array(MAX); // 1: açık sütunun ağzında ya da içinde, sıkışmadan kayar
    this.sink = new Uint8Array(SNAKES);
    this.head = new Int16Array(GW * GH);
    this.next = new Int16Array(MAX);
    this.heights = new Float32Array(6).fill(7);
    this.feed = true;
    this.acc = this.time = 0;
    this.kind = "rock";
  }
  reset(kind = "rock") {
    const K = (this.K = KIND[kind]);
    this.kind = kind;
    this.on.fill(0);
    this.feed = true;
    this.vx.fill(0);
    this.vy.fill(0);
    for (let i = 0; i < MAX; i++) {
      this.r[i] = K.r[0] + K.r[1] * Math.random() ** 1.4;
      this.ph[i] = Math.random() * 6.28;
    }
    if (kind === "snake") for (let s = 0; s < SNAKES; s++) this.placeSnake(s, 1.84 + (s >> 1) * K.gy, (s >> 1) % 2 ^ (s & 1));
    else
      for (const layer of [0, 1])
        for (let y = 1.7 + K.r[0] + 0.03, row = 0; y < 5.8; y += K.gy, row++)
          for (let x = CHUTE_L + K.r[0] + 0.1 + (row % 2) * K.gx * 0.3; x < CHUTE_R - K.r[0]; x += K.gx) {
            const i = this.free(layer);
            if (i >= 0) this.place(i, x + Math.random() * 0.05, y + Math.random() * 0.04);
          }
    for (let k = 0; k < 80; k++) this.step(1 / 60);
  }
  free(layer) {
    for (let i = layer; i < this.K.cap; i += 2) if (!this.on[i]) return i;
    return -1;
  }
  place(i, x, y) {
    this.on[i] = 1;
    this.x[i] = this.ox[i] = x;
    this.y[i] = this.oy[i] = y;
    this.vx[i] = 0;
    this.vy[i] = -1;
    this.spin[i] = 0;
    this.rot[i] = this.kind === "beast" ? (Math.random() - 0.5) * 0.6 : Math.random() * 6.28;
    this.z[i] = (i & 1 ? 0.1 : -0.24) + Math.random() * this.K.z;
  }
  placeSnake(s, y, flip) {
    const len = SEG * LINK, x0 = CHUTE_L + 0.2 + Math.random() * (CHUTE_R - CHUTE_L - len - 0.4);
    for (let j = 0; j < SEG; j++) this.place(seg(s, j), x0 + (flip ? SEG - 1 - j : j) * LINK, y + Math.sin(j * 0.9 + s) * 0.03);
  }
  /** Patlama itkisi */
  kick(x, y, radius, power) {
    for (let i = 0; i < MAX; i++) {
      if (!this.on[i]) continue;
      const dx = this.x[i] - x, dy = this.y[i] - y, d = Math.hypot(dx, dy) || 0.01;
      if (d > radius) continue;
      const k = (power * (1 - d / radius)) / d;
      this.vx[i] += dx * k;
      this.vy[i] += dy * k + power * 0.2;
    }
  }
  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= 1 / 120) {
      this.step(1 / 120);
      this.acc -= 1 / 120;
    }
  }
  spawn() {
    const { on, x, y, r } = this;
    if (this.kind === "snake") {
      for (const layer of [0, 1]) {
        let free = -1, busy = false;
        for (let s = layer; s < SNAKES; s += 2) {
          if (!on[seg(s, 0)]) free = s;
          else for (let j = 0; j < SEG; j++) if (y[seg(s, j)] > 5.75) busy = true;
        }
        if (free >= 0 && !busy) this.placeSnake(free, 6.1, Math.random() < 0.5);
      }
      return;
    }
    for (const layer of [0, 1]) {
      const R = this.K.r[0] + this.K.r[1], px = CHUTE_L + R + Math.random() * (CHUTE_R - CHUTE_L - 2 * R);
      let ok = true;
      for (let i = layer; i < MAX; i += 2) if (on[i] && y[i] > 5.75 - R && Math.abs(x[i] - px) < r[i] + R) { ok = false; break; }
      const i = ok ? this.free(layer) : -1;
      if (i >= 0) this.place(i, px, 5.8 + R);
    }
  }
  /** Canlıların kendi hareketi */
  crawl(dt) {
    const { x, y, vx, vy, on, ph, kind, time: t } = this;
    if (kind === "snake") {
      for (let s = 0; s < SNAKES; s++) {
        const h = seg(s, 0);
        if (!on[h] || this.sink[s]) continue;
        const a = Math.sin(t * 0.7 + ph[h]) * 3.6 + Math.sin(t * 0.31 + s) * 2;
        vx[h] += Math.cos(a) * 34 * dt;
        vy[h] += (Math.sin(a) * 26 + 16) * dt;
        for (let j = 1; j < SEG - 1; j++) {
          const i = seg(s, j), p = seg(s, j - 1), q = seg(s, j + 1), dx = x[p] - x[q], dy = y[p] - y[q], d = Math.hypot(dx, dy) || 1, w = Math.sin(t * 5.5 - j * 0.85 + ph[h]) * 15 * dt;
          vx[i] += (-dy / d) * w + (dx / d) * 5 * dt;
          vy[i] += (dx / d) * w + (dy / d) * 5 * dt;
        }
      }
    } else if (kind === "spider")
      for (let i = 0; i < MAX; i++) {
        if (!on[i] || this.loose[i]) continue;
        const go = Math.sin(t * 1.3 + ph[i] * 3) > 0.1 ? 30 : 3, a = this.rot[i];
        vx[i] += -Math.sin(a) * go * dt;
        vy[i] += Math.cos(a) * go * 0.7 * dt;
        this.rot[i] += Math.sin(t * 0.9 + ph[i] * 5) * 1.6 * dt;
      }
    else if (kind === "beast")
      for (let i = 0; i < MAX; i++) {
        if (!on[i]) continue;
        const k = Math.max(0, Math.sin(t * 2.3 + ph[i]) - 0.93) * 900 * dt;
        vy[i] += k;
        vx[i] += Math.sin(ph[i] * 7 + t) * k * 0.6;
      }
  }
  /** Açık sütunlar çevresindekileri içine çeker; yılanlar en alttaki boğumun peşinden kayar. */
  pull(dt) {
    const { x, y, vx, vy, on, loose, heights } = this, open = [];
    for (let c = 0; c < 6; c++) if (heights[c] < 0.02) open.push(c - 2.5);
    loose.fill(0);
    this.sink.fill(0);
    if (!open.length) return;
    const near = (i) => {
      let best = open[0];
      for (const c of open) if (Math.abs(c - x[i]) < Math.abs(best - x[i])) best = c;
      return best;
    };
    if (this.kind === "snake") {
      for (let s = 0; s < SNAKES; s++) {
        if (!on[seg(s, 0)]) continue;
        let low = 0;
        for (let j = 1; j < SEG; j++) if (y[seg(s, j)] < y[seg(s, low)]) low = j;
        const l = seg(s, low), c = near(l), inside = Math.abs(c - x[l]) < 0.5 && y[l] < SLAB + 0.35;
        if (inside) {
          this.sink[s] = 1;
          vy[l] -= 60 * dt;
          for (let j = 0; j < SEG; j++) {
            const i = seg(s, j);
            loose[i] = 1;
            if (j === low) continue;
            const q = seg(s, j < low ? j + 1 : j - 1), dx = x[q] - x[i], dy = y[q] - y[i], d = Math.hypot(dx, dy) || 1;
            vx[i] += (dx / d) * 46 * dt;
            vy[i] += (dy / d) * 46 * dt;
          }
        } else {
          // deliğe en yakın uç yol gösterir, gövde izler
          const a = seg(s, 0), b = seg(s, SEG - 1), lead = Math.abs(near(a) - x[a]) < Math.abs(near(b) - x[b]) ? 0 : SEG - 1;
          for (let j = 0; j < SEG; j++) {
            const i = seg(s, j), k = 1 - Math.abs(j - lead) / SEG, dx = near(i) - x[i];
            vx[i] += Math.max(-1, Math.min(1, dx * 3)) * (10 + 30 * k) * dt;
          }
        }
      }
      return;
    }
    for (let i = 0; i < MAX; i++) {
      if (!on[i]) continue;
      const dx = near(i) - x[i], d = Math.abs(dx);
      if (d < 0.5 && y[i] < SLAB + 0.5) {
        loose[i] = 1;
        vy[i] -= 12 * dt;
        vx[i] += dx * 10 * dt;
      } else if (y[i] < SLAB + 2.4) {
        if (d < 1.1) loose[i] = 1;
        vx[i] += Math.sign(dx) * 13 * dt;
      }
    }
  }
  step(dt) {
    const { x, y, ox, oy, vx, vy, r, on, kind } = this, snake = kind === "snake";
    this.time += dt;
    if (this.feed) this.spawn();
    this.pull(dt);
    this.crawl(dt);
    for (let i = 0; i < MAX; i++) {
      if (!on[i]) continue;
      vy[i] -= this.K.g * dt;
      ox[i] = x[i];
      oy[i] = y[i];
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (y[i] < -8.7) {
        if (snake) y[i] = -8.7;
        else on[i] = 0;
      }
    }
    if (snake)
      for (let s = 0; s < SNAKES; s++) {
        let out = true;
        for (let j = 0; j < SEG; j++) if (y[seg(s, j)] > -8.3) out = false;
        if (out) for (let j = 0; j < SEG; j++) on[seg(s, j)] = 0;
      }
    for (let it = 0; it < 3; it++) {
      if (snake)
        for (let s = 0; s < SNAKES; s++) {
          if (!on[seg(s, 0)]) continue;
          for (let j = 1; j < SEG; j++) this.link(seg(s, j - 1), seg(s, j), LINK, 1);
          for (let j = 2; j < SEG; j++) this.link(seg(s, j - 2), seg(s, j), LINK * (this.sink[s] ? 0.9 : 1.6), 0);
        }
      this.head.fill(-1);
      for (let i = 0; i < MAX; i++) {
        if (!on[i]) continue;
        this.bounds(i);
        const cx = Math.max(0, Math.min(GW - 1, ((x[i] + 4.2) / CELL) | 0)), cy = Math.max(0, Math.min(GH - 1, ((y[i] + 9) / CELL) | 0));
        for (let gy = Math.max(0, cy - 1); gy <= Math.min(GH - 1, cy + 1); gy++)
          for (let gx = Math.max(0, cx - 1); gx <= Math.min(GW - 1, cx + 1); gx++)
            for (let j = this.head[gy * GW + gx]; j >= 0; j = this.next[j]) {
              if ((i ^ j) & 1) continue;
              // aynı yılanın komşu boğumları çarpışmaz
              if (snake && (this.sink[((i >> 1) / SEG | 0) * 2 + (i & 1)] || this.sink[((j >> 1) / SEG | 0) * 2 + (j & 1)])) continue;
              if (snake && i - j <= 4 && ((i >> 1) / SEG | 0) === ((j >> 1) / SEG | 0)) continue;
              const dx = x[i] - x[j], dy = y[i] - y[j], soft = this.loose[i] || this.loose[j], m = (r[i] + r[j]) * (soft ? 0.78 : 1), d2 = dx * dx + dy * dy;
              if (d2 >= m * m || d2 < 1e-9) continue;
              const d = Math.sqrt(d2), k = ((m - d) * 0.42) / d;
              x[i] += dx * k; y[i] += dy * k;
              x[j] -= dx * k; y[j] -= dy * k;
              // yüzey sürtünmesi: teğetsel kaymayı azalt
              const tx = -dy / d, ty = dx / d, s = ((x[i] - ox[i] - x[j] + ox[j]) * tx + (y[i] - oy[i] - y[j] + oy[j]) * ty) * (snake ? 0.03 : soft ? 0 : 0.14);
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
      vx[i] = Math.max(-9, Math.min(9, ((x[i] - ox[i]) / dt) * (snake ? 0.98 : 0.994)));
      vy[i] = Math.max(-15, Math.min(6, ((y[i] - oy[i]) / dt) * 0.997));
      if (kind === "rock") {
        if (vx[i] * vx[i] + vy[i] * vy[i] < 0.03) {
          vx[i] *= 0.6;
          vy[i] *= 0.6;
          this.spin[i] *= 0.8;
        }
        this.spin[i] += ((-vx[i] / r[i]) * 0.75 - this.spin[i]) * 0.08;
        this.rot[i] += this.spin[i] * dt;
      } else if (kind === "beast") {
        const want = Math.max(-0.7, Math.min(0.7, -vx[i] * 0.25)) + Math.sin(this.time * 1.7 + this.ph[i]) * 0.13;
        this.rot[i] += (want - this.rot[i]) * 0.05;
      }
    }
  }
  link(i, j, len, both) {
    const { x, y } = this, dx = x[j] - x[i], dy = y[j] - y[i], d = Math.hypot(dx, dy) || 1e-4;
    if (!both && d >= len) return;
    const k = ((d - len) * (both ? 0.5 : 0.18)) / d;
    x[i] += dx * k; y[i] += dy * k;
    x[j] -= dx * k; y[j] -= dy * k;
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
