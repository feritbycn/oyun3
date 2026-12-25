import * as T from "three";
// Işıma, şok halkası, ışın ve duman: hepsi kısa ömürlü, havuzdan gelen düzlemler.
const quad = new T.PlaneGeometry(1, 1);
function paint(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const radial = (stops) => (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  stops.forEach((s) => r.addColorStop(...s));
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
};
export function makeFx(scene) {
  const tex = {
    glow: paint(128, 128, radial([[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,.62)"], [0.5, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]])),
    ring: paint(256, 256, radial([[0, "rgba(255,255,255,0)"], [0.66, "rgba(255,255,255,0)"], [0.84, "rgba(255,255,255,.95)"], [0.9, "rgba(255,255,255,.4)"], [1, "rgba(255,255,255,0)"]])),
    beam: paint(256, 64, (g, w, h) => {
      for (let y = 0; y < h; y++) {
        const k = Math.exp(-(((y - h / 2) / (h * 0.16)) ** 2)), l = g.createLinearGradient(0, 0, w, 0);
        l.addColorStop(0, "rgba(255,255,255,0)");
        l.addColorStop(0.2, `rgba(255,255,255,${k})`);
        l.addColorStop(0.8, `rgba(255,255,255,${k})`);
        l.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = l;
        g.fillRect(0, y, w, 1);
      }
    }),
    star: paint(128, 128, (g, w) => {
      g.translate(w / 2, w / 2);
      for (const [a, b] of [[60, 3], [3, 60], [26, 26]]) {
        g.save();
        g.scale(a / 60, b / 60);
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 60);
        r.addColorStop(0, "rgba(255,255,255,1)");
        r.addColorStop(0.4, "rgba(255,255,255,.35)");
        r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r;
        g.fillRect(-60, -60, 120, 120);
        g.restore();
      }
    }),
    smoke: paint(128, 128, (g, w) => {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 6.28, d = Math.random() * 30, r = 14 + Math.random() * 20, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, q = g.createRadialGradient(x, y, 0, x, y, r), v = 95 + Math.random() * 90;
        q.addColorStop(0, `rgba(${v},${v * 0.9},${v * 0.78},.22)`);
        q.addColorStop(1, "rgba(120,110,95,0)");
        g.fillStyle = q;
        g.fillRect(0, 0, w, w);
      }
    }),
  };
  const live = [], pool = [];
  function add(kind, x, y, o = {}) {
    if (live.length > 150) return;
    const m = pool.pop() || new T.Mesh(quad, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
    m.material.map = tex[kind];
    m.material.blending = kind === "smoke" ? T.NormalBlending : T.AdditiveBlending;
    m.material.color.set(o.color ?? 0xffffff);
    m.position.set(x, y, 0.9);
    m.rotation.z = o.rot ?? 0;
    m.renderOrder = kind === "smoke" ? 9 : 10;
    m.visible = false;
    scene.add(m);
    live.push({ m, wait: o.wait ?? 0, life: o.life ?? 0.4, age: 0, from: o.from ?? 0.3, to: o.to ?? 1.4, w: o.w ?? 1, h: o.h ?? 1, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, alpha: o.alpha ?? 1, spin: o.spin ?? 0, aim: o.aim });
  }
  return {
    add,
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const a = live[i], { m } = a;
        if ((a.wait -= dt) > 0) continue;
        a.age += dt;
        const k = a.age / a.life;
        if (k >= 1) {
          scene.remove(m);
          pool.push(m);
          live.splice(i, 1);
          continue;
        }
        m.visible = true;
        const s = a.from + (a.to - a.from) * (1 - (1 - k) ** 3);
        a.vy -= a.g * dt;
        m.position.x += a.vx * dt;
        m.position.y += a.vy * dt;
        m.rotation.z = a.aim ? Math.atan2(a.vy, a.vx) : m.rotation.z + a.spin * dt;
        m.scale.set(s * a.w, s * a.h, 1);
        m.material.opacity = a.alpha * (1 - k) ** 1.3;
      }
    },
    clear() {
      for (const a of live) scene.remove(a.m), pool.push(a.m);
      live.length = 0;
    },
    /** Taş kırılması */
    pop(x, y, c, wait = 0) {
      add("glow", x, y, { color: c, from: 0.7, to: 1.9, life: 0.32, wait });
      add("ring", x, y, { color: c, from: 0.35, to: 1.45, life: 0.36, wait, alpha: 0.8 });
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * 6.28, v = 2 + Math.random() * 4;
        add("glow", x, y, { color: c, from: 0.26, to: 0.04, life: 0.5 + Math.random() * 0.25, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1.4, g: 9, wait, w: 2.2, h: 0.7, aim: true });
      }
    },
    bomb(x, y, size = 1, wait = 0) {
      add("glow", x, y, { color: 0xfff0c0, from: 1.5, to: 4.6 * size, life: 0.26, wait });
      add("glow", x, y, { color: 0xff6a10, from: 1, to: 5.6 * size, life: 0.6, wait });
      add("ring", x, y, { color: 0xffb060, from: 0.5, to: 5.4 * size, life: 0.55, wait });
      for (let i = 0; i < 7; i++) add("smoke", x + (Math.random() - 0.5) * 1.5 * size, y + (Math.random() - 0.5) * 1.5 * size, { from: 0.8, to: 2.5 * size, life: 0.8 + Math.random() * 0.5, rot: Math.random() * 6, spin: Math.random() - 0.5, vy: 0.6, wait: wait + 0.06 + Math.random() * 0.1, alpha: 0.85 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * 6.28 + Math.random() * 0.4, v = 5 + Math.random() * 6;
        add("glow", x, y, { color: i % 3 ? 0xff9a30 : 0xffe9a0, from: 0.36, to: 0.05, life: 0.55 + Math.random() * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 13, wait, w: 3, h: 0.6, aim: true });
      }
    },
    rocket(x, y, vertical, wait = 0, wide = 1) {
      const rot = vertical ? Math.PI / 2 : 0;
      add("beam", vertical ? x : 0, vertical ? -2.05 : y, { color: 0x7fd4ff, from: 0.6, to: 1, w: vertical ? 8.4 : 7.4, h: 1.9 * wide, rot, life: 0.42, wait });
      add("beam", vertical ? x : 0, vertical ? -2.05 : y, { color: 0xffffff, from: 0.8, to: 1, w: vertical ? 8 : 7, h: 0.6 * wide, rot, life: 0.28, wait });
      for (const d of [-1, 1]) {
        const vx = vertical ? 0 : d * 22, vy = vertical ? d * 22 : 0;
        add("glow", x, y, { color: 0xffffff, from: 1.3, to: 1, life: 0.34, vx, vy, w: 2.6, h: 0.8, aim: true, wait });
        for (let i = 0; i < 5; i++) add("smoke", x + (vertical ? 0 : d * i * 0.75), y + (vertical ? d * i * 0.75 : 0), { from: 0.35, to: 1.1, life: 0.55, wait: wait + i * 0.035, alpha: 0.6 });
      }
    },
    orb(x, y, to, colors, wait = 0) {
      add("ring", x, y, { from: 0.4, to: 4.4, life: 0.7, wait });
      add("star", x, y, { from: 3.4, to: 1, life: 0.6, spin: 3, wait });
      to.forEach(([tx, ty], i) => {
        const dx = tx - x, dy = ty - y, l = Math.hypot(dx, dy);
        if (l > 0.1) add("beam", (x + tx) / 2, (y + ty) / 2, { color: colors[i % colors.length], from: 1, to: 1, w: l * 1.35, h: 0.42, rot: Math.atan2(dy, dx), life: 0.5, wait: wait + (i % 7) * 0.03 });
      });
    },
    glint: (x, y, s = 1) => add("star", x, y, { from: 0.15, to: 0.95 * s, life: 0.55, spin: 1.6, alpha: 0.95 }),
    smoke: (x, y, s, life) => add("smoke", x, y, { from: s * 0.7, to: s * 1.6, life, vx: (Math.random() - 0.5) * 0.6, rot: Math.random() * 6, alpha: 0.85 }),
  };
}
