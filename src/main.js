import * as T from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { config, moves, matches, swap, settle, cleared, refresh, rewards, blast, fuse } from "./rules.mjs";
import { loadTextures, heroBin } from "./assets.mjs";
import { buildHero } from "./hero.mjs";
import { poser } from "./pose.mjs";
import { Rubble, MAX } from "./rubble.mjs";
import { makeSwarm, makeSnakes } from "./creatures.mjs";
import { makeFx } from "./fx.mjs";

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
const tints = [0xffffff, 0xc9dcf2, 0xffc6a0, 0xd9cdf5],
  zoneOf = (k) => (k <= 5 ? 0 : k <= 12 ? 1 : k <= 22 ? 2 : 3);
/** Her bölümde başka bir tehdit yığılır. */
const threats = [
  { kind: "rock", title: "Göçük", warn: "Tavan çöküyor!", over: "Kayalar" },
  { kind: "snake", title: "Yılan yuvası", warn: "Yılanlar geliyor!", over: "Yılanlar" },
  { kind: "beast", title: "Canavar ini", warn: "Canavarlar uyandı!", over: "Canavarlar" },
  { kind: "spider", title: "Örümcek istilası", warn: "Örümcekler her yerde!", over: "Örümcekler" },
], threat = () => threats[(n - 1) % threats.length];
let pending = null, lair, swarm, snakes, fx, brace = false, pressX = -3.86, glint = 0;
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
  g.strokeStyle = "#ffffff";
  g.lineWidth = 5;
  g.shadowColor = "#9fd8ff";
  g.shadowBlur = 16;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.roundRect(20, 20, 120, 120, 26);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function cellTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), l = g.createLinearGradient(0, 0, 0, 128);
  l.addColorStop(0, "rgba(16,20,28,.86)");
  l.addColorStop(1, "rgba(40,48,62,.80)");
  g.fillStyle = l;
  g.beginPath();
  g.roundRect(4, 4, 120, 120, 20);
  g.fill();
  g.strokeStyle = "rgba(170,196,230,.20)";
  g.lineWidth = 2;
  g.stroke();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(6, 7);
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

  const cells = put(new T.Mesh(quad, new T.MeshBasicMaterial({ map: cellTexture(), transparent: true, toneMapped: false, depthWrite: false })), 0, -2.05, -0.3);
  cells.scale.set(6.07, 7.08, 1);
  cells.renderOrder = -8.5;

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

  // Canlıların arkasını karartır; siluetleri öne çıkar
  lair = put(new T.Mesh(quad, new T.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0.72, depthWrite: false })), 1.32, 3.5, -0.98);
  lair.scale.set(4.55, 3.95, 1);
  lair.renderOrder = -7;
  swarm = makeSwarm(tex.swarm);
  snakes = makeSnakes(tex.scale, tex.scaleN);
  scene.add(swarm.mesh, snakes.mesh);
  fx = makeFx(scene);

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
const palette = [0xff2038, 0x2b7bff, 0xffb01e, 0x16e070, 0xb03cff], mats = {};
function token(t) {
  const g = new T.Group();
  if (!mats.g0) for (const k of ["g0", "g1", "g2", "g3", "g4", "chain", "rocket", "bomb", "orb"]) mats[k] = sprite(tex[k]);
  const m = new T.Mesh(quad, mats[t.s ? (t.s === "h" || t.s === "v" ? "rocket" : t.s) : "g" + t.c]);
  m.renderOrder = 4;
  if (t.s === "v") m.rotation.z = Math.PI / 2;
  g.add(m);
  if (t.hard) {
    const c = new T.Mesh(quad, mats.chain);
    c.position.z = 0.01;
    c.renderOrder = 5;
    g.add(c);
  }
  return g;
}
const shardGeo = new T.OctahedronGeometry(0.1), shardMat = [];
function burst(x, y, c) {
  fx.pop(x, y, c < 0 ? 0xffffff : palette[c]);
  if (c < 0 || shards.length > 60) return;
  shardMat[c] ??= new T.MeshPhysicalMaterial({ color: palette[c], roughness: 0.08, metalness: c === 2 ? 1 : 0.15, clearcoat: 1, emissive: palette[c], emissiveIntensity: 0.18 });
  for (let j = 0; j < 4; j++) {
    const o = new T.Mesh(shardGeo, shardMat[c]);
    put(o, x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.5);
    o.scale.set(0.5 + Math.random() * 0.7, 0.4 + Math.random(), 0.5);
    shards.push({ o, vx: Math.random() * 7 - 3.5, vy: 1 + Math.random() * 5.5, r: Math.random() * 16 - 8, life: 0.95 });
  }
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
    if (!b.includes(t) || p.userData.hard !== t.hard || p.userData.c !== t.c || p.userData.s !== t.s) {
      scene.remove(p);
      tiles.delete(t);
    }
  b.forEach((t, i) => {
    if (t && !tiles.has(t)) {
      const p = token(t);
      p.position.set(cellX(i), cellY(i), 0);
      p.userData = { hard: t.hard, c: t.c, s: t.s, vx: 0, vy: 0, born: t.s ? 1 : 0 };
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
  a.innerHTML = `<small>${threat().title} <span>Bölüm ${n}</span></small><h1>${title}</h1><p>${desc}</p>`;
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
  panel("Mola", `Işıklı oklarla gösterilen dört sütundan ${cfg.need} tanesini tamamen boşalt. 4 taş roket, L ya da T bomba, 5 taş renk küresi verir. Güçlere dokunarak patlat; iki gücü birleştirirsen etki büyür. Zincirli taş iki vuruşta kırılır.`, [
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
  pending = null;
  brace = false;
  helmetOn(true);
  fx.clear();
  const th = threat();
  rubble.reset(th.kind);
  rockMeshes.forEach((m) => (m.visible = th.kind === "rock"));
  swarm.mesh.visible = th.kind === "beast" || th.kind === "spider";
  snakes.mesh.visible = th.kind === "snake";
  lair.visible = th.kind !== "rock";
  sync();
  flash("");
  const z = zoneOf(n);
  $("area").textContent = th.title;
  $("level").textContent = "Bölüm " + n;
  plateMesh.material.color.set(tints[z]);
  sun.color.set([0xffe0ba, 0xdcecff, 0xffbf94, 0xeadcff][z]);
  $("tip").textContent = `${th.over} aksın: oklu ${cfg.need} sütunu boşalt`;
  resume();
  if (intro) {
    status = "ready";
    panel("Derinlik", `${th.warn} Geciktikçe pres madenciyi sıkıştırıyor. Üç aynı taşı yan yana getir, ${cfg.need} oklu sütunu boşalt, yolu aç.`, [
      ["Kurtarmaya başla", resume],
      ["Bölümler", levels],
    ], "low");
  } else flash(n === 6 ? "Zincirli taş iki vuruşta kırılır" : th.warn);
}
function finish() {
  status = "win";
  unlocked = Math.max(unlocked, n + 1);
  try {
    localStorage.derinlik = unlocked;
  } catch {}
  panel(n === 30 ? "Herkes güvende!" : "Madenci kurtuldu!", `${Math.ceil(remaining)} saniye arttı.` + (n < 30 && config(n + 1).need > cfg.need ? ` Sıradaki görevde ${config(n + 1).need} sütun açman gerekiyor.` : n === 30 ? " Son tahliyeyi tamamladın." : ""), [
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
const GAP = 0.045;
/** Vurulan taşları sırayla patlatır; tahta, son patlamadan sonra oturur. */
function pop(hits, made = new Map(), delay = new Map()) {
  const at = new Map([...hits].filter((i) => b[i]).map((i) => [i, (delay.get(i) || 0) * GAP]));
  pending = { hits: new Set(at.keys()), made, at, t: 0, done: new Set(), pull: made.size === 1 ? [...made.keys()][0] : -1 };
  anim = Math.max(0, ...at.values()) + 0.17;
  shake = Math.max(shake, 0.04 + hits.size * 0.006);
}
function land() {
  const { hits, made } = pending, before = open;
  pending = null;
  settle(b, hits, made);
  sync();
  heights();
  anim = 0.3;
  if (open > before) {
    shake = 0.2;
    if (open < cfg.need) flash(`Sütun açıldı, ${cfg.need - open} kaldı`);
  }
  if (open >= cfg.need) {
    status = "escape";
    elapsed = anim = 0;
    rubble.feed = false;
    flash("Yol açıldı!");
    selected = -1;
    help = [];
  }
}
/** Güçleri ateşler */
function ignite(seeds) {
  resetPick();
  chain = Math.max(chain, 1);
  const r = blast(b, seeds);
  for (const f of r.fx) {
    const x = cellX(f.i), y = cellY(f.i), wait = f.at * GAP, wide = f.r || 0;
    if (f.s === "bomb") {
      fx.bomb(x, y, 1 + wide * 0.6, wait);
      setTimeout(() => {
        rubble.kick(x, y, 3.2 + wide, 9);
        shake = Math.max(shake, 0.42 + wide * 0.2);
      }, wait * 1000);
    } else if (f.s === "orb") {
      fx.orb(x, y, f.cells.map((k) => [cellX(k), cellY(k)]), f.c >= 0 ? [palette[f.c], 0xffffff] : palette, wait);
      shake = Math.max(shake, 0.25);
    } else {
      fx.rocket(x, y, f.s === "v", wait, 1 + wide * 1.6);
      shake = Math.max(shake, 0.2);
    }
  }
  pop(r.hits, new Map(), r.delay);
}
const praise = ["", "", "Güzel!", "Harika!", "Muhteşem!", "Efsane!"];
/** Kombo: süre kazandırır, presi geri iter; üçlüden itibaren tahtaya güç düşürür. */
function combo() {
  chain++;
  const add = Math.min(chain, 5);
  remaining = Math.min(cfg.time, remaining + add);
  const e = $("combo");
  e.innerHTML = `<b>${chain}× Kombo</b><span>${praise[Math.min(chain, 5)]} +${add} sn</span>`;
  e.classList.remove("go2");
  void e.offsetWidth;
  e.classList.add("go2");
}
function gift() {
  const free = b.map((t, i) => (t && !t.s && !t.hard ? i : -1)).filter((i) => i >= 0), lane = free.filter((i) => i % 6 > 1), from = lane.length ? lane : free;
  if (!from.length) return;
  const i = from[Math.floor(Math.random() * from.length)], s = chain >= 5 ? "orb" : chain === 4 ? "bomb" : Math.random() < 0.5 ? "bomb" : "v";
  b[i] = { s, c: -1, hard: false };
  sync();
  const x = cellX(i), y = cellY(i);
  fx.add("beam", x / 2, (y + 0.4) / 2, { color: 0xffd36b, w: Math.hypot(x, y - 0.4) * 1.3, h: 0.5, from: 1, to: 1, rot: Math.atan2(y - 0.4, x), life: 0.45 });
  fx.add("ring", x, y, { color: 0xffd36b, from: 0.4, to: 2.2, life: 0.5 });
  flash({ orb: "Kombo ödülü: renk küresi", bomb: "Kombo ödülü: bomba", v: "Kombo ödülü: roket" }[s]);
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
  chain = 1;
  if (b[i].s || b[j].s) return ignite(fuse(b, i, j));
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
  pop(hits, rewards(b, hits, [j, i]));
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
  if (b[i]?.s) {
    chain = 1;
    return ignite([{ i, s: b[i].s }]);
  }
  if (selected === i) selected = -1;
  else if (selected >= 0 && (Math.abs(i - selected) === 6 || (Math.abs(i - selected) === 1 && Math.floor(i / 6) === Math.floor(selected / 6)))) attempt(selected, i);
  else selected = i;
};
function hint() {
  if (status !== "play" || anim) return;
  const m = moves(b)[0], power = b.findIndex((t) => t?.s);
  resetPick();
  if (power >= 0) return void (help = [power]);
  if (m) help = [m.i, m.j];
}
$("hint").onclick = hint;
$("blast").onclick = () => {
  if (status !== "play" || anim || !charges) return;
  if (selected < 0) return flash("Önce bir taşa dokun, sonra kazmaya bas");
  charges--;
  chain = 1;
  $("blast").querySelector("b").textContent = charges;
  ignite([{ i: selected, s: "h" }]);
};
$("pause").onclick = pause;
document.onvisibilitychange = () => {
  if (document.hidden) pause();
};
window.onkeydown = (e) => {
  if (e.key === "Escape") status === "pause" ? resume() : pause();
};

/* ---------- ölüm ---------- */
let loose = null;
/** Baret baştan fırlar, yere düşüp yuvarlanır. */
function dropHelmet() {
  const [c] = hero.meta.helmet, head = hero.bones.Head, own = hero.meshes.helmet;
  if (!loose) {
    const g = new T.Group(), shell = new T.Mesh(own.geometry, own.material), at = head.userData.head;
    shell.position.set(-c[0], -c[1], -c[2]);
    shell.castShadow = true;
    g.add(shell);
    for (const part of [hero.lamp, hero.band]) {
      const o = part.clone();
      o.position.add(at).sub(new T.Vector3(...c));
      g.add(o);
    }
    g.scale.setScalar(S);
    scene.add(g);
    loose = { g, vx: 0, vy: 0, spin: 0 };
  }
  hero.root.updateMatrixWorld(true);
  const p = new T.Vector3(...c).sub(head.userData.head).applyMatrix4(head.matrixWorld);
  loose.g.position.copy(p).setZ(0.75);
  head.getWorldQuaternion(loose.g.quaternion);
  Object.assign(loose, { vx: -1.1, vy: 3.4, spin: 5.5 });
  helmetOn(false);
}
function helmetOn(on) {
  hero.meshes.helmet.visible = hero.lamp.visible = hero.band.visible = on;
  if (loose) loose.g.visible = !on;
}
const axisZ = new T.Vector3(0, 0, 1), upright = new T.Quaternion().setFromEuler(new T.Euler(0.12, 0.9, -0.1));
function rollHelmet(dt) {
  if (!loose?.g.visible) return;
  const p = loose.g.position, ground = FLOOR + 0.04;
  loose.vy -= 11 * dt;
  p.x += loose.vx * dt;
  p.y += loose.vy * dt;
  if (p.y < ground) {
    p.y = ground;
    loose.vy = Math.abs(loose.vy) > 0.8 ? -loose.vy * 0.36 : 0;
    loose.vx *= 0.7;
    loose.spin *= 0.6;
    loose.g.quaternion.slerp(upright, 1 - Math.exp(-7 * dt));
  }
  if (p.x < -3.2) loose.vx = Math.abs(loose.vx);
  loose.g.rotateOnWorldAxis(axisZ, loose.spin * dt);
}
function die() {
  status = "dying";
  elapsed = 0;
  pending = null;
  gesture = null;
  resetPick();
  flash("");
}
function dying(dt) {
  const was = elapsed, hit = (at) => was < at && elapsed >= at;
  elapsed += dt;
  if (hit(0.3)) {
    shake = 0.75;
    $("hit").classList.remove("on");
    void $("hit").offsetWidth;
    $("hit").classList.add("on");
    dropHelmet();
    for (let i = 0; i < 9; i++) fx.smoke(-2.4 + Math.random() * 1.2, 1.9 + Math.random() * 2.6, 1.3, 0.9 + Math.random() * 0.6);
    fx.add("ring", -1.75, 3.2, { color: 0xffd9a8, from: 0.5, to: 4, life: 0.5 });
  }
  if (hit(HOLD + 1.05)) {
    shake = Math.max(shake, 0.16);
    for (let i = 0; i < 5; i++) fx.smoke(-2.5 + Math.random() * 1.2, FLOOR + 0.1, 0.9, 1.1);
  }
  if (elapsed > 3.4 && status === "dying") {
    status = "lost";
    panel("Madenci öldü", "Süre bitti, pres kapandı. Kombolar presi geri iter; roket, bomba ve renk küresi zaman kazandırır.", [
      ["Tekrar dene", () => start(n)],
      ["Bölümler", levels],
    ], "low");
  }
}

/* ---------- döngü ---------- */
const ease = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x)),
  mat4 = new T.Matrix4(), q1 = new T.Quaternion(), e1 = new T.Euler(), v1 = new T.Vector3(), s1 = new T.Vector3(),
  zero = new T.Matrix4().makeScale(0, 0, 0);
let zoom = 0, tightness = 0, dark = 0, act = "", yaw = YAW, blend = 0, lookT = 0, HOLD = 1.05;
const prevQ = new Map();
function animateHero(dt, t) {
  const dead = status === "dying" || status === "lost", pushing = !(status === "win" || (status === "escape" && elapsed > 1.75));
  for (const k in hero.bones) prevQ.set(k, (prevQ.get(k) || new T.Quaternion()).copy(hero.bones[k].quaternion));
  const hipOld = hero.bones.Hips.position.clone(), tip = pressX + 0.54, gap = (GATE_FACE - tip) / S;
  brace = pushing && (brace ? gap < 9.6 : gap < 9);
  const next = dead ? (elapsed < HOLD ? "crushed" : elapsed < HOLD + 0.8 ? "fallen" : "lying") : !pushing ? "stand" : brace ? "brace" : "push";
  if (next !== act) {
    act = next;
    blend = 1;
  }
  tightness = ease((9 - gap) / 5.2);
  const face = { crushed: 1.15, fallen: 1.1, lying: 1.28, stand: 0.32, brace: 0.2 + 0.85 * tightness, push: YAW }[act];
  yaw += (face - yaw) * (1 - Math.exp(-5 * dt));
  hero.root.rotation.y = yaw;
  const rx = act === "brace" || act === "crushed" ? (GATE_FACE + tip) / 2 : act === "fallen" || act === "lying" ? -2.02 : -2.32;
  hero.root.position.x += (rx - hero.root.position.x) * (1 - Math.exp((act === "crushed" ? -16 : -6) * dt));
  const X = hero.root.position.x, danger = 1 - remaining / cfg.time;
  if (act === "push") {
    // arada bir kameraya bakar; menüde daha uzun
    const cyc = t % 7, look = status === "ready" ? ease(cyc - 1) * ease(6 - cyc) : ease(cyc - 4.2) * ease(6.2 - cyc) * 0.8;
    lookT += (look - lookT) * (1 - Math.exp(-6 * dt));
    pose.push(t * (1 + danger * 0.5), (GATE_FACE - X) / S, YAW, 0.4 + danger * 0.6, lookT, gap);
  } else if (act === "brace") pose.brace(t * (1 + danger * 0.6), (GATE_FACE - X) / S, (X - tip) / S, yaw, tightness);
  else if (act === "crushed") pose.crushed(t);
  else if (act === "fallen") pose.fallen();
  else if (act === "lying") pose.lying();
  else pose.stand(t, 1);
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
  if (pending) pending.t += dt;
  if (status === "play") {
    idle += dt;
    if (anim > 0) {
      anim = Math.max(0, anim - dt);
      if (!anim) {
        const m = pending ? null : matches(b);
        if (pending) land();
        else if (m.size) {
          combo();
          pop(m, rewards(b, m));
        } else if (chain >= 3) {
          gift();
          chain = 0;
        } else if (!moves(b).length && !b.some((t) => t?.s)) {
          refresh(b, cfg);
          sync();
          heights();
          flash("Hamle kalmadı, taşlar yenilendi");
        }
      }
    } else {
      remaining = Math.max(0, remaining - dt);
      if (!remaining) {
        die();
      } else if (!help.length && selected < 0 && idle > (n <= 5 ? 4 : 9)) hint();
    }
  }
  if (status === "dying" || status === "lost") dying(dt);
  rollHelmet(dt);
  if (status === "escape") {
    elapsed += dt;
    if (elapsed < 1.2) shake = Math.max(shake, 0.05);
    if (Math.random() < dt * 9 && elapsed < 1.5) puff(-0.5 + Math.random() * 3.5, 1 + Math.random() * 2, 1.9, 1.1);
    // Kurtuluşta kalan taşlar yukarıdan aşağıya patlar; yığın asılı kalmaz
    let gone = false;
    b.forEach((a, i) => {
      if (!a || elapsed < 0.45 + (6 - Math.floor(i / 6)) * 0.1 + (i % 6) * 0.035) return;
      burst(cellX(i), cellY(i), a.c);
      b[i] = null;
      gone = true;
    });
    if (gone) {
      sync();
      heights();
      shake = Math.max(shake, 0.08);
    }
    if (elapsed > 3.8) finish();
  }
  const freed = status === "escape" || status === "win", el = status === "win" ? 9 : freed ? elapsed : 0;
  gateMesh.position.y = 3.53 + 4 * ease((el - 1.35) / 0.9);
  const danger = 1 - remaining / cfg.time;
  // Pres kalan süreyle birlikte yürür; süre bitince kapanır, sonra geri çekilir
  const crush = status === "dying" || status === "lost", reach = crush ? (elapsed < HOLD ? 1.62 : 0.35) : 1.36 * danger ** 0.82 * (freed ? 1 - ease((el - 0.6) / 0.9) : 1);
  pressX += (-3.86 + reach - pressX) * (1 - Math.exp((crush && elapsed < HOLD ? -13 : -4) * dt));
  dark += ((crush && elapsed > 0.3 ? 1 : 0) - dark) * (1 - Math.exp(-3 * dt));
  plateMesh.material.color.set(tints[zoneOf(n)]).multiplyScalar(1 - 0.42 * dark);
  sun.intensity = 2.5 - 1.1 * dark;
  pressMesh.position.x = pressX - 1.0 * ease((el - 1.2) / 0.9) + (danger > 0.6 && !freed && !crush ? Math.sin(t * 47) * 0.01 : 0);
  animateHero(dt, t);
  const seconds = Math.ceil(remaining);
  $("time").textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  main.classList.toggle("danger", status === "play" && seconds <= 15);
  $("meter").style.transform = `scaleX(${remaining / cfg.time})`;
  glow.visible = selected >= 0 || help.length > 0;
  b.forEach((a, i) => {
    if (!a) return;
    const p = tiles.get(a), hi = help.includes(i), sel = selected === i;
    const u = p.userData, dying = pending?.hits.has(i) ? pending.t - pending.at.get(i) : -1;
    let scale = sel ? 1.08 : hi ? 1 + 0.05 * Math.sin(t * 7) : 1, sy = 1;
    if (dying >= 0) {
      if (!pending.done.has(i)) {
        pending.done.add(i);
        burst(p.position.x, p.position.y, a.c);
      }
      if (!a.hard && pending.pull !== i) scale *= dying < 0.05 ? 1 + dying * 5 : Math.max(0, 1.25 - (dying - 0.05) * 11);
    }
    // yaylı düşüş: taşlar oturunca hafifçe zıplar
    const goal = dying >= 0 && pending.pull >= 0 ? pending.pull : i, step = dt / 2;
    for (let q = 0; q < 2; q++) {
      u.vx += ((cellX(goal) - p.position.x) * 420 - u.vx * 27) * step;
      u.vy += ((cellY(goal) - p.position.y) * 420 - u.vy * 27) * step;
      p.position.x += u.vx * step;
      p.position.y += u.vy * step;
    }
    p.position.z = sel ? 0.45 : hi ? 0.25 : 0;
    sy = 1 + Math.max(-0.16, Math.min(0.14, Math.abs(u.vy) * 0.012 - (u.vy > 0.3 ? 0.08 : 0)));
    if (u.born > 0) {
      u.born = Math.max(0, u.born - dt * 3);
      scale *= 1 + Math.sin(u.born * 9) * 0.35 * u.born;
    }
    if (a.s === "bomb") scale *= 1 + 0.045 * Math.sin(t * 8 + i);
    p.scale.set(scale / Math.sqrt(sy), scale * sy, 1);
    p.rotation.z = a.s === "orb" ? t * 0.9 : a.s === "h" || a.s === "v" ? 0.05 * Math.sin(t * 9 + i) : hi ? 0.05 * Math.sin(t * 7) : 0;
    if (sel || (hi && i === help[0])) {
      glow.position.set(p.position.x, p.position.y, 0.6);
      glow.material.opacity = sel ? 0.95 : 0.45 + 0.35 * Math.sin(t * 7);
    }
  });
  markers.forEach((m) => (m.visible = m.userData.on && zoom < 0.5));
  markers.forEach((m, i) => m.children.forEach((c, j) => c.name && (c.material.opacity = 0.5 + 0.5 * Math.max(0, Math.sin(t * 4 - j * 0.5 - i * 0.2)))));
  rubble.update(dt);
  if (rubble.kind === "rock") drawRocks();
  else if (rubble.kind === "snake") snakes.draw(rubble, t);
  else swarm.draw(rubble, t);
  fx.update(dt);
  if ((glint -= dt) < 0 && status === "play" && zoom < 0.3) {
    glint = 0.22 + Math.random() * 0.4;
    const k = Math.floor(Math.random() * 42), a = b[k];
    if (a) {
      const p = tiles.get(a).position;
      if (a.s) fx.add("glow", p.x, p.y, { color: a.s === "bomb" ? 0xff6a20 : a.s === "orb" ? 0xffffff : 0x7fd4ff, from: 1, to: 1.9, life: 0.7, alpha: 0.6 });
      else fx.glint(p.x - 0.18 + Math.random() * 0.3, p.y + 0.12 + Math.random() * 0.2);
    }
  }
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
  const near = status === "dying" || status === "lost" || status === "ready" || status === "win" || status === "map" ? 1 : 0;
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
  const live = status !== "pause";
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
