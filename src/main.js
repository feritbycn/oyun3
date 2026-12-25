import * as T from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { config, moves, matches, swap, settle, cleared, refresh } from "./rules.mjs";
import { loadTextures, heroBin } from "./assets.mjs";
import { buildHero } from "./hero.mjs";
import { poser } from "./pose.mjs";
import { Rubble, MAX } from "./rubble.mjs";

const $ = (s) => document.getElementById(s),
  canvas = document.querySelector("canvas"),
  main = document.querySelector("main");
const DIST = 26.265, // kamera uzaklığı; arka plan aynı kamerayla render edildi
  VIEW_W = 7.2,
  BOARD_Y = -5.05,
  S = 0.182, // desimetre -> sahne birimi
  FLOOR = 1.665,
  GATE_FACE = -1.24,
  YAW = 1.22;

/* ---------- sahne ---------- */
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(30, 0.45, 1, 60);
camera.position.z = DIST;
let viewH = 16, ratio = Math.min(devicePixelRatio || 1, 2);
function resize() {
  const w = main.clientWidth, h = main.clientHeight;
  viewH = (VIEW_W * h) / w;
  camera.aspect = w / h;
  camera.fov = (Math.atan(viewH / 2 / DIST) * 360) / Math.PI;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  dirty = true;
}
let dirty = true;

function lightRig() {
  // Yansımalar için küçük bir "maden" ortamı: tepe lambaları, serin dolgu, alttan sıcaklık
  const env = new T.Scene();
  env.background = new T.Color(0x14161a);
  const panel = (x, y, z, w, h, c, k) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(-4, 7, 5, 6, 3, 0xffdcae, 9);
  panel(4, 7, 2, 4, 2, 0xffc78c, 7);
  panel(9, 1, 6, 4, 8, 0x9fc3ff, 1.6);
  panel(-9, 0, 5, 4, 8, 0xffd9b8, 1.5);
  panel(0, -8, 3, 10, 4, 0xff9a55, 0.7);
  panel(0, 2, 12, 10, 8, 0xdfe8ff, 0.8);
  const pm = new T.PMREMGenerator(renderer), rt = pm.fromScene(env, 0.03);
  scene.environment = rt.texture;
  pm.dispose();
}
lightRig();
const sun = new T.DirectionalLight(0xffe0ba, 2.5);
sun.position.set(-4.5, 10, 9);
sun.target.position.set(0, 2.5, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -4.4, right: 4.4, top: 4, bottom: -5, near: 1, far: 26 });
sun.shadow.normalBias = 0.02;
sun.shadow.bias = -0.0008;
sun.shadow.radius = 3;
scene.add(sun, sun.target);
const lampL = new T.PointLight(0xffc48a, 5, 7, 1.5);
lampL.position.set(-2.4, 5.1, 2.0);
const lampR = new T.PointLight(0xffc48a, 5, 7, 1.5);
lampR.position.set(1.75, 5.0, 1.0);
scene.add(lampL, lampR);

const quad = new T.PlaneGeometry(1, 1);
const sprite = (map, o = {}) => new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false, ...o });
function put(o, x, y, z, parent = scene) {
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

/* ---------- oyun durumu ---------- */
const zones = ["Kuzey Kuyusu", "Basınç Odası", "Magma Hattı", "Son Sığınak"],
  tints = [0xffffff, 0xc9dcf2, 0xffc6a0, 0xd9cdf5],
  zoneOf = (k) => (k <= 5 ? 0 : k <= 12 ? 1 : k <= 22 ? 2 : 3);
let n, cfg, b = [], remaining = 1, charges, open = 0, status = "loading", selected = -1, help = [], idle = 0, anim = 0, chain = 0, elapsed = 0, timer, gesture = null, unlocked = 1, shake = 0;
try {
  unlocked = Math.min(31, Number(localStorage.derinlik) || 1);
} catch {}
const tiles = new Map(), shards = [], dust = [];
let tex, hero, pose, plateMesh, gateMesh, pressMesh, markers = [], glow, rockMeshes = [], rubble = new Rubble(), dustTex;
const cellX = (i) => (i % 6) - 2.5, cellY = (i) => Math.floor(i / 6) + BOARD_Y;

function radial(stops, size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([p, col]) => r.addColorStop(p, col));
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d");
  g.strokeStyle = "#ffe9b0";
  g.lineWidth = 5;
  g.shadowColor = "#ffb938";
  g.shadowBlur = 16;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.roundRect(20, 20, 120, 120, 12);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function rockGeometry(seed) {
  let s = seed * 9301 + 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new T.Vector3(), cuts = [];
  for (let i = 0; i < 11; i++) cuts.push([new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), 0.68 + rnd() * 0.26]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let k = 1.08;
    for (const [a, d] of cuts) {
      const q = v.dot(a);
      if (q > 0) k = Math.min(k, d / q);
    }
    k *= 1 + 0.035 * Math.sin(v.x * 9 + seed) * Math.cos(v.y * 8 - v.z * 7);
    p.setXYZ(i, v.x * k * 1.06, v.y * k, v.z * k * 0.95);
  }
  const out = toCreasedNormals(g, 0.42), q = out.attributes.position, m = out.attributes.normal, uv = new Float32Array(q.count * 2);
  for (let i = 0; i < q.count; i += 3) {
    let ax = 0, ay = 0, az = 0;
    for (let j = 0; j < 3; j++) {
      ax += Math.abs(m.getX(i + j));
      ay += Math.abs(m.getY(i + j));
      az += Math.abs(m.getZ(i + j));
    }
    for (let j = i; j < i + 3; j++) {
      const X = q.getX(j), Y = q.getY(j), Z = q.getZ(j), [a, c] = ax > ay && ax > az ? [Y, Z] : ay > az ? [X, Z] : [X, Y];
      uv[j * 2] = a * 0.3 + seed * 0.37;
      uv[j * 2 + 1] = c * 0.3 + seed * 0.61;
    }
  }
  out.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return out;
}

function buildWorld() {
  // Arka plan görüntüsü: ekranı tam dolduran uzak düzlem
  const z = -4, k = (DIST - z) / DIST;
  plateMesh = put(new T.Mesh(quad, new T.MeshBasicMaterial({ map: tex.plate, toneMapped: false, depthWrite: false })), 0, 0, z);
  plateMesh.scale.set(VIEW_W * k, 16 * k, 1);
  plateMesh.renderOrder = -10;
  // Tavan kirişi molozu örter: yalnızca derinliğe yazan görünmez perde
  const mask = new T.MeshBasicMaterial({ colorWrite: false }), veil = put(new T.Mesh(quad, mask), 0, 7.34, 0.75);
  veil.scale.set(9, 4, 1);
  veil.renderOrder = -9;
  // Gölge tutucular
  const shadow = new T.ShadowMaterial({ opacity: 0.5 });
  const catcher = (x, y, z2, w, h, rx = 0) => {
    const m = put(new T.Mesh(quad, shadow), x, y, z2);
    m.scale.set(w, h, 1);
    m.rotation.x = rx;
    m.receiveShadow = true;
    m.renderOrder = -8;
  };
  catcher(-2.4, 3.5, -1.5, 3.0, 4);
  catcher(-2.4, FLOOR, -0.45, 2.8, 2.1, -Math.PI / 2);
  catcher(1.3, 3.5, -1.05, 4.6, 4);
  catcher(0, -2.05, -0.44, 6.1, 7.1);

  gateMesh = put(new T.Mesh(quad, sprite(tex.gate)), -1.03, 3.53, 0.42);
  gateMesh.scale.set(0.546, 3.9, 1);
  gateMesh.renderOrder = 3;
  pressMesh = put(new T.Mesh(quad, sprite(tex.press)), -3.6, 3.52, 0.3);
  pressMesh.scale.set(1.221, 3.7, 1);
  pressMesh.renderOrder = 2;

  hero = buildHero(heroBin, tex);
  hero.root.scale.setScalar(S);
  hero.root.position.set(-2.32, FLOOR + 8.33 * S, 0.12);
  hero.meshes.hair.castShadow = false;
  scene.add(hero.root);
  pose = poser(hero);

  // Moloz
  const rockMat = new T.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, normalScale: new T.Vector2(1.1, 1.1), roughness: 0.9 });
  const cols = [0x8d9196, 0x70757c, 0x9b9082, 0x5b6067, 0x86735f, 0xa7a49c, 0x7a5a42, 0x4d5a5c].map((c) => new T.Color(c));
  for (let s = 0; s < 6; s++) {
    const m = new T.InstancedMesh(rockGeometry(s + 1), rockMat, MAX / 6);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < MAX / 6; i++) m.setColorAt(i, cols[Math.floor(Math.random() * cols.length)].clone().multiplyScalar(0.72 + Math.random() * 0.5));
    scene.add(m);
    rockMeshes.push(m);
  }

  // Hedef sütun ışıkları
  const arrow = new T.Shape([[-0.2, 0.07], [0, -0.06], [0.2, 0.07], [0.2, 0.0], [0, -0.13], [-0.2, 0.0]].map((p) => new T.Vector2(...p)));
  const arrowGeo = new T.ShapeGeometry(arrow);
  for (let x = 2; x < 6; x++) {
    const g = new T.Group();
    for (let j = 0; j < 2; j++) {
      const back = new T.Mesh(arrowGeo, new T.MeshBasicMaterial({ color: 0x0c0a08, transparent: true, opacity: 0.8, depthTest: false }));
      back.scale.set(1.22, 1.7, 1);
      back.position.y = -j * 0.17 + 0.02;
      const m = new T.Mesh(arrowGeo, new T.MeshBasicMaterial({ color: 0xffc04a, transparent: true, toneMapped: false, depthTest: false }));
      m.position.y = -j * 0.17;
      m.name = "led";
      g.add(back, m);
    }
    g.scale.setScalar(1.25);
    g.children.forEach((c) => (c.renderOrder = c.name ? 7 : 6));
    markers.push(put(g, x - 2.5, 1.74, 0.5));
  }
  glow = put(new T.Mesh(quad, sprite(glowTexture(), { blending: T.AdditiveBlending })), 0, 0, 0.6);
  glow.scale.setScalar(1.3);
  glow.renderOrder = 8;
  glow.visible = false;
  dustTex = radial([[0, "rgba(196,178,156,.55)"], [0.45, "rgba(170,152,130,.22)"], [1, "rgba(150,135,118,0)"]]);
}

/* ---------- taşlar ---------- */
const gemMat = [], palette = [0xff2038, 0x2b62ff, 0xffc233, 0x16d874, 0xa03cff];
let clampMat;
function token(t) {
  const g = new T.Group();
  if (!gemMat.length) {
    for (let i = 0; i < 5; i++) gemMat.push(sprite(tex["g" + i]));
    clampMat = sprite(tex.clamp);
  }
  const m = new T.Mesh(quad, gemMat[t.c]);
  m.renderOrder = 4;
  g.add(m);
  if (t.hard) {
    const c = new T.Mesh(quad, clampMat);
    c.position.z = 0.01;
    c.renderOrder = 5;
    g.add(c);
  }
  return g;
}
const shardGeo = new T.OctahedronGeometry(0.1), shardMat = [];
function burst(x, y, c) {
  shardMat[c] ??= new T.MeshPhysicalMaterial({ color: palette[c], roughness: 0.08, metalness: c === 2 ? 1 : 0.15, clearcoat: 1, emissive: palette[c], emissiveIntensity: 0.18 });
  for (let j = 0; j < 7; j++) {
    const o = new T.Mesh(shardGeo, shardMat[c]);
    put(o, x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.5);
    o.scale.set(0.5 + Math.random() * 0.7, 0.4 + Math.random(), 0.5);
    shards.push({ o, vx: Math.random() * 7 - 3.5, vy: 1 + Math.random() * 5.5, r: Math.random() * 16 - 8, life: 0.95 });
  }
  puff(x, y, 1.1, 0.75);
}
function puff(x, y, size, life) {
  if (dust.length > 26) return;
  const o = put(new T.Mesh(quad, sprite(dustTex)), x, y, 0.75);
  o.renderOrder = 7;
  o.rotation.z = Math.random() * 6;
  dust.push({ o, size, life, max: life, vx: (Math.random() - 0.5) * 0.6 });
}
function flash(msg) {
  $("flash").textContent = msg;
  clearTimeout(timer);
  if (msg) timer = setTimeout(() => ($("flash").textContent = ""), 1700);
}
function sync() {
  for (const [t, p] of tiles)
    if (!b.includes(t) || p.userData.hard !== t.hard || p.userData.c !== t.c) {
      scene.remove(p);
      tiles.delete(t);
    }
  b.forEach((t, i) => {
    if (t && !tiles.has(t)) {
      const p = token(t);
      p.position.set(cellX(i), cellY(i), 0);
      p.userData = { hard: t.hard, c: t.c };
      scene.add(p);
      tiles.set(t, p);
    }
  });
  open = cleared(b).length;
  markers.forEach((m, i) => (m.userData.on = !!b[i + 2]));
  $("goal").replaceChildren(
    ...Array.from({ length: cfg.need }, (_, i) => {
      const e = document.createElement("i");
      if (i < open) e.className = "on";
      return e;
    }),
  );
  $("goal").setAttribute("aria-label", `${open} / ${cfg.need} sütun boşaldı`);
  $("blast").querySelector("b").textContent = charges;
  $("blast").disabled = charges === 0;
}

/* ---------- arayüz akışı ---------- */
function panel(title, desc, buttons, mode = "") {
  const a = document.createElement("article");
  a.innerHTML = `<small>${zones[zoneOf(n)]} <span>Bölüm ${n}</span></small><h1>${title}</h1><p>${desc}</p>`;
  buttons.forEach(([txt, fn], i) => {
    const e = document.createElement("button");
    e.textContent = txt;
    if (!i) e.className = "go";
    e.onclick = fn;
    a.append(e);
  });
  $("dialog").className = mode;
  $("dialog").replaceChildren(a);
  main.classList.toggle("menu", mode === "low");
}
function resume() {
  status = "play";
  $("dialog").replaceChildren();
  main.classList.remove("menu");
  gesture = null;
}
function pause() {
  if (status !== "play") return;
  status = "pause";
  dirty = true;
  panel("Mola", `Işıklı oklarla gösterilen dört sütundan ${cfg.need} tanesini tamamen boşalt. Kazma, seçtiğin taşın satırını kırar. Çelik kelepçeyi ilk eşleşme söker.`, [
    ["Devam et", resume],
    ["Yeniden başla", () => start(n)],
    ["Bölümler", levels],
  ]);
}
function levels() {
  status = "map";
  panel("Bölümler", "Her kuyuda kurtarılmayı bekleyen bir madenci var.", [["Geri", () => start(Math.min(unlocked, 30), true)]]);
  const list = document.createElement("section");
  for (let i = 1; i <= 30; i++) {
    const e = document.createElement("button");
    e.textContent = i;
    e.disabled = i > unlocked;
    if (i < unlocked) e.className = "done";
    if (i === unlocked) e.className = "go";
    e.onclick = () => start(i);
    list.append(e);
  }
  $("dialog").firstChild.lastChild.before(list);
}
function start(k, intro = false) {
  n = k;
  cfg = config(n);
  b = [];
  refresh(b, cfg, true);
  remaining = cfg.time;
  charges = n <= 5 ? 3 : n <= 15 ? 2 : 1;
  selected = -1;
  help = [];
  idle = anim = chain = elapsed = shake = 0;
  gesture = null;
  heights(true);
  rubble.reset();
  sync();
  flash("");
  const z = zoneOf(n);
  $("area").textContent = zones[z];
  $("level").textContent = "Bölüm " + n;
  plateMesh.material.color.set(tints[z]);
  sun.color.set([0xffe0ba, 0xdcecff, 0xffbf94, 0xeadcff][z]);
  $("tip").textContent = `Oklu sütunlardan ${cfg.need} tanesini boşalt`;
  resume();
  if (intro) {
    status = "ready";
    panel("Derinlik", `Tünel çöküyor, pres yaklaşıyor. Aynı taştan en az üçünü yan yana ya da üst üste getir, ${cfg.need} oklu sütunu boşaltıp molozu akıt.`, [
      ["Kurtarmaya başla", resume],
      ["Bölümler", levels],
    ], "low");
  } else if (n === 9) flash("Çelik kelepçe iki eşleşmede kırılır");
}
function finish() {
  status = "win";
  unlocked = Math.max(unlocked, n + 1);
  try {
    localStorage.derinlik = unlocked;
  } catch {}
  panel(n === 30 ? "Herkes güvende!" : "Madenci kurtuldu!", `${Math.ceil(remaining)} saniye arttı.` + (n === 5 ? " Sıradaki görevde iki sütun açman gerekiyor." : n === 30 ? " Son tahliyeyi tamamladın." : ""), [
    [n === 30 ? "Baştan oyna" : "Sonraki bölüm", () => start(n === 30 ? 1 : n + 1)],
    ["Bölümler", levels],
  ], "low");
}

/* ---------- eşleştirme ---------- */
function heights(full) {
  for (let c = 0; c < 6; c++) {
    let k = 0;
    for (let y = 0; y < 7; y++) if (full || b[c + y * 6]) k++;
    rubble.heights[c] = k;
  }
}
function pop(hits) {
  const before = open;
  for (const i of hits) {
    const p = tiles.get(b[i]);
    burst(p.position.x, p.position.y, b[i].c);
  }
  settle(b, hits);
  sync();
  heights();
  anim = 0.26;
  shake = Math.max(shake, 0.05 + hits.size * 0.008);
  if (open > before) {
    shake = 0.2;
    if (open < cfg.need) flash(`Sütun açıldı, ${cfg.need - open} kaldı`);
  }
  if (open >= cfg.need) {
    status = "escape";
    elapsed = 0;
    rubble.feed = false;
    flash("Tahliye başladı");
    selected = -1;
    help = [];
  }
}
function resetPick() {
  selected = -1;
  help = [];
  idle = 0;
}
function attempt(i, j) {
  resetPick();
  if (!b[i] || !b[j] || Math.abs((i % 6) - (j % 6)) + Math.abs(Math.floor(i / 6) - Math.floor(j / 6)) !== 1) return;
  swap(b, i, j);
  const hits = matches(b);
  if (!hits.size) {
    swap(b, i, j);
    // olmayan hamlede iki taş birbirine doğru esner
    const p = tiles.get(b[i]), q = tiles.get(b[j]);
    const dx = (q.position.x - p.position.x) * 0.3, dy = (q.position.y - p.position.y) * 0.3;
    p.position.x += dx; p.position.y += dy;
    q.position.x -= dx; q.position.y -= dy;
    flash("Üç aynı taşı yan yana getir");
    return;
  }
  chain = 1;
  pop(hits);
}
function pick(e) {
  const r = canvas.getBoundingClientRect(),
    x = Math.floor(((e.clientX - r.left) / r.width - 0.5) * VIEW_W + 3),
    y = Math.floor((0.5 - (e.clientY - r.top) / r.height) * viewH + 5.55);
  return x >= 0 && x < 6 && y >= 0 && y < 7 ? x + y * 6 : -1;
}
canvas.onpointerdown = (e) => {
  if (status !== "play" || anim || gesture) return;
  const i = pick(e);
  if (!b[i]) return;
  canvas.setPointerCapture(e.pointerId);
  gesture = { i, x: e.clientX, y: e.clientY, id: e.pointerId };
  help = [];
  idle = 0;
};
canvas.onpointercancel = () => (gesture = null);
canvas.onpointermove = (e) => {
  // parmak kaldırılmadan kaydırma algılanır
  if (!gesture || gesture.id !== e.pointerId || status !== "play" || anim) return;
  const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
  if (Math.hypot(dx, dy) < canvas.clientWidth * 0.07) return;
  const { i } = gesture, side = Math.abs(dx) > Math.abs(dy);
  gesture = null;
  const j = i + (side ? Math.sign(dx) : -6 * Math.sign(dy));
  attempt(i, j);
};
canvas.onpointerup = (e) => {
  if (!gesture || gesture.id !== e.pointerId) return;
  const { i } = gesture;
  gesture = null;
  if (status !== "play" || anim) return;
  if (selected === i) selected = -1;
  else if (selected >= 0 && (Math.abs(i - selected) === 6 || (Math.abs(i - selected) === 1 && Math.floor(i / 6) === Math.floor(selected / 6)))) attempt(selected, i);
  else selected = i;
};
function hint() {
  if (status !== "play" || anim) return;
  const m = moves(b)[0];
  resetPick();
  if (m) help = [m.i, m.j];
}
$("hint").onclick = hint;
$("blast").onclick = () => {
  if (status !== "play" || anim || !charges) return;
  if (selected < 0) return flash("Önce bir taşa dokun, sonra kazmaya bas");
  const row = Math.floor(selected / 6);
  charges--;
  resetPick();
  chain = 1;
  shake = 0.22;
  pop(b.map((t, i) => (t && Math.floor(i / 6) === row ? i : -1)).filter((i) => i >= 0));
};
$("pause").onclick = pause;
document.onvisibilitychange = () => {
  if (document.hidden) pause();
};
window.onkeydown = (e) => {
  if (e.key === "Escape") status === "pause" ? resume() : pause();
};

/* ---------- döngü ---------- */
const ease = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x)),
  target = new T.Vector3(),
  mat4 = new T.Matrix4(), q1 = new T.Quaternion(), e1 = new T.Euler(), v1 = new T.Vector3(), s1 = new T.Vector3(),
  zero = new T.Matrix4().makeScale(0, 0, 0);
let zoom = 0, yaw = YAW, cheer = 0, blend = 0, lookT = 0, wasPush = true;
const prevQ = new Map();
function animateHero(dt, t) {
  const pushing = !(status === "win" || (status === "escape" && elapsed > 1.75));
  if (pushing !== wasPush) {
    wasPush = pushing;
    blend = 1;
  }
  if (blend > 0) for (const k in hero.bones) prevQ.set(k, hero.bones[k].quaternion.clone());
  const hipOld = hero.bones.Hips.position.clone();
  yaw += ((pushing ? YAW : 0.32) - yaw) * (1 - Math.exp(-5 * dt));
  hero.root.rotation.y = yaw;
  if (pushing) {
    const danger = 1 - remaining / cfg.time;
    // arada bir kameraya bakar; menüde daha uzun
    const cyc = t % 7, look = status === "ready" ? ease(cyc - 1) * ease(6 - cyc) : ease(cyc - 4.2) * ease(6.2 - cyc) * 0.8;
    lookT += (look - lookT) * (1 - Math.exp(-6 * dt));
    pose.push(t * (1 + danger * 0.5), (GATE_FACE - hero.root.position.x) / S, YAW, 0.4 + danger * 0.6, lookT);
    cheer = 0;
  } else {
    cheer = 1;
    pose.stand(t, 1);
  }
  if (blend > 0) {
    blend = Math.max(0, blend - dt * 1.4);
    const k = 1 - Math.exp(-7 * dt);
    for (const b_ in hero.bones) {
      const bone = hero.bones[b_];
      bone.quaternion.copy(prevQ.get(b_).slerp(bone.quaternion, blend ? k : 1));
    }
    hero.bones.Hips.position.lerpVectors(hipOld, hero.bones.Hips.position, blend ? k : 1);
  }
}
function drawRocks() {
  const r = rubble;
  for (let i = 0; i < MAX; i++) {
    const m = rockMeshes[i % 6], k = (i / 6) | 0;
    if (!r.on[i]) {
      m.setMatrixAt(k, zero);
      continue;
    }
    e1.set(i * 1.7, i * 2.3, r.rot[i], "ZXY");
    mat4.compose(v1.set(r.x[i], r.y[i], r.z[i]), q1.setFromEuler(e1), s1.setScalar(r.r[i] * 1.12));
    m.setMatrixAt(k, mat4);
  }
  for (const m of rockMeshes) m.instanceMatrix.needsUpdate = true;
}
function update(dt, t) {
  if (status === "play") {
    idle += dt;
    if (anim > 0) {
      anim = Math.max(0, anim - dt);
      if (!anim) {
        const m = matches(b);
        if (m.size) {
          pop(m);
          if (status === "play") flash("Zincir ×" + ++chain);
        } else if (!moves(b).length) {
          refresh(b, cfg);
          sync();
          heights();
          flash("Hamle kalmadı, taşlar yenilendi");
        }
      }
    } else {
      remaining = Math.max(0, remaining - dt);
      if (!remaining) {
        status = "lost";
        panel("Süre doldu", "Okların altındaki sütunlara odaklan. Satır kırmak için bir taşa, ardından kazmaya dokun.", [
          ["Tekrar dene", () => start(n)],
          ["Bölümler", levels],
        ]);
      } else if (!help.length && selected < 0 && idle > (n <= 5 ? 4 : 9)) hint();
    }
  }
  if (status === "escape") {
    elapsed += dt;
    if (elapsed < 1.2) shake = Math.max(shake, 0.05);
    if (Math.random() < dt * 9 && elapsed < 1.5) puff(-0.5 + Math.random() * 3.5, 1 + Math.random() * 2, 1.9, 1.1);
    if (elapsed > 3.3) finish();
  }
  const freed = status === "escape" || status === "win", el = status === "win" ? 9 : freed ? elapsed : 0;
  gateMesh.position.y = 3.53 + 4 * ease((el - 1.35) / 0.9);
  const danger = 1 - remaining / cfg.time;
  pressMesh.position.x = -3.86 + danger * 0.72 - 1.2 * ease((el - 0.9) / 1.1) + (danger > 0.8 && !freed ? Math.sin(t * 47) * 0.008 : 0);
  animateHero(dt, t);
  const seconds = Math.ceil(remaining);
  $("time").textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  main.classList.toggle("danger", status === "play" && seconds <= 15);
  $("meter").style.transform = `scaleX(${remaining / cfg.time})`;
  glow.visible = selected >= 0 || help.length > 0;
  b.forEach((a, i) => {
    if (!a) return;
    const p = tiles.get(a), hi = help.includes(i), sel = selected === i;
    p.position.lerp(target.set(cellX(i), cellY(i), sel ? 0.45 : hi ? 0.25 : 0), 1 - Math.exp(-19 * dt));
    p.scale.setScalar(sel ? 1.06 : hi ? 1 + 0.045 * Math.sin(t * 7) : 1);
    p.rotation.z = hi ? 0.05 * Math.sin(t * 7) : 0;
    if (sel || (hi && i === help[0])) {
      glow.position.set(p.position.x, p.position.y, 0.6);
      glow.material.opacity = sel ? 0.95 : 0.45 + 0.35 * Math.sin(t * 7);
    }
  });
  markers.forEach((m) => (m.visible = m.userData.on && zoom < 0.5));
  markers.forEach((m, i) => m.children.forEach((c, j) => c.name && (c.material.opacity = 0.5 + 0.5 * Math.max(0, Math.sin(t * 4 - j * 0.5 - i * 0.2)))));
  rubble.update(dt);
  drawRocks();
  for (let i = shards.length - 1; i >= 0; i--) {
    const a = shards[i];
    a.life -= dt;
    a.vy -= dt * 19;
    a.o.position.x += dt * a.vx;
    a.o.position.y += dt * a.vy;
    a.o.rotation.x += dt * a.r;
    a.o.rotation.z += dt * a.r * 0.7;
    if (a.life <= 0) {
      scene.remove(a.o);
      shards.splice(i, 1);
    } else if (a.life < 0.3) a.o.scale.multiplyScalar(1 - dt * 5);
  }
  for (let i = dust.length - 1; i >= 0; i--) {
    const a = dust[i];
    a.life -= dt;
    const f = a.life / a.max;
    a.o.position.x += dt * a.vx;
    a.o.scale.setScalar(a.size * (1.7 - 0.8 * f));
    a.o.material.opacity = Math.max(0, f * 0.8);
    if (a.life <= 0) {
      scene.remove(a.o);
      a.o.material.dispose();
      dust.splice(i, 1);
    }
  }
  lampL.intensity = 5 * (1 - (Math.sin(t * 23) > 0.96 ? 0.35 : 0) - 0.04 * Math.sin(t * 11));
  aim(dt);
}
/** Menülerde madenciye yaklaşır; oyunda tüm kuyuyu gösterir. */
function aim(dt) {
  const near = status === "ready" || status === "win" || status === "map" ? 1 : 0;
  zoom += (near - zoom) * (1 - Math.exp(-4.5 * dt));
  if (zoom < 0.002) zoom = 0;
  shake = Math.max(0, shake - dt * 0.35);
  const w = main.clientWidth, h = main.clientHeight, k = 1 / (1 + 1.02 * zoom), px = w / VIEW_W,
    cx = Math.max(-1.86 * zoom, (VIEW_W / 2) * (k - 1)) + (Math.random() - 0.5) * shake * 0.5, cy = 1.92 * zoom + (Math.random() - 0.5) * shake * 0.5;
  if (zoom || shake) camera.setViewOffset(w, h, w / 2 + cx * px - (w * k) / 2, h / 2 - cy * px - (h * k) / 2, w * k, h * k);
  else if (camera.view?.enabled) camera.clearViewOffset();
}
let last = 0, slow = 0, frames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw);
  last = now;
  const live = status !== "pause" && status !== "lost";
  if (!live && !dirty) return;
  if (live) update(dt, now / 1000);
  renderer.render(scene, camera);
  dirty = false;
  // Zayıf cihazda önce çözünürlük, sonra gölge düşürülür
  if (raw < 0.25 && live) {
    slow += raw;
    if (++frames === 90) {
      if (slow / 90 > 0.026) {
        if (ratio > 1.1) {
          ratio = Math.max(1, ratio * 0.8);
          resize();
        } else sun.castShadow = false;
      }
      slow = frames = 0;
    }
  }
}
async function boot() {
  tex = await loadTextures(renderer.capabilities.getMaxAnisotropy());
  buildWorld();
  resize();
  window.addEventListener("resize", resize);
  start(Math.min(unlocked, 30), true);
  zoom = 1;
  last = performance.now();
  requestAnimationFrame(loop);
  $("loading").remove();
}
boot().catch((e) => {
  $("loading").textContent = "Oyun açılamadı: " + e.message;
});
