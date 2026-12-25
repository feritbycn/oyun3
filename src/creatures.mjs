import * as T from "three";
import { MAX, SEG, SNAKES, seg } from "./rubble.mjs";

/** Canavar ve örümcekler: Cycles karelerinden oluşan atlas, tek çizimde kopyalanır. */
export function makeSwarm(map) {
  const geo = new T.PlaneGeometry(1, 1), cell = new T.InstancedBufferAttribute(new Float32Array(MAX), 1);
  cell.setUsage(T.DynamicDrawUsage);
  geo.setAttribute("cell", cell);
  const mat = new T.MeshBasicMaterial({ map, toneMapped: false, alphaTest: 0.35, alphaToCoverage: true });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float cell;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = vec2((uv.x + mod(cell, 4.0)) * 0.25, (uv.y + 1.0 - floor(cell / 4.0)) * 0.5);");
  };
  const mesh = new T.InstancedMesh(geo, mat, MAX), M = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(), Z = new T.Vector3(0, 0, 1);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const col = new T.Color();
  for (let i = 0; i < MAX; i++) mesh.setColorAt(i, col.setScalar((i & 1 ? 1.12 : 0.5) + Math.random() * 0.14));
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  return {
    mesh,
    draw(r, t) {
      const beast = r.kind === "beast";
      for (let i = 0; i < MAX; i++) {
        if (!r.on[i]) {
          mesh.setMatrixAt(i, zero);
          continue;
        }
        const breathe = beast ? 1 + 0.025 * Math.sin(t * 4 + r.ph[i]) : 1, k = r.r[i] * (beast ? 2.62 : 3.0);
        mesh.setMatrixAt(i, M.compose(p.set(r.x[i], r.y[i], r.z[i] + r.r[i] * 0.2), q.setFromAxisAngle(Z, r.rot[i]), s.set(k * breathe, k * (2 - breathe), 1)));
        const moving = Math.abs(r.vx[i]) + Math.abs(r.vy[i]) > 0.25;
        cell.array[i] = beast ? (i % 3) * 2 + (Math.sin(t * 2.1 + r.ph[i]) > 0.35 ? 1 : 0) : 6 + (moving ? ((t * 9 + r.ph[i]) | 0) & 1 : 0);
      }
      mesh.instanceMatrix.needsUpdate = cell.needsUpdate = true;
    },
  };
}

/** Yılanlar: boğumların üzerinden geçen pullu tüpler; baş, gözler ve dil dahil. */
export function makeSnakes(map, normalMap) {
  const RINGS = 40, SIDES = 9, stride = RINGS * (SIDES + 1), nV = stride * SNAKES;
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), col = new Float32Array(nV * 3), idx = [];
  const tones = [0x9c7a3e, 0x5f7a35, 0xb0502a, 0x6e6a5c, 0x3f7f74, 0xa8923c].map((c) => new T.Color(c).multiplyScalar(1.7));
  for (let s = 0; s < SNAKES; s++) {
    const c = tones[(s * 5) % tones.length], dim = s & 1 ? 1 : 0.62;
    for (let i = 0; i < RINGS; i++)
      for (let k = 0; k <= SIDES; k++) {
        const v = s * stride + i * (SIDES + 1) + k;
        uv[v * 2] = k / SIDES;
        uv[v * 2 + 1] = (i / RINGS) * 2;
        col.set([c.r * dim, c.g * dim, c.b * dim], v * 3);
        if (i < RINGS - 1 && k < SIDES) idx.push(v, v + SIDES + 1, v + 1, v + 1, v + SIDES + 1, v + SIDES + 2);
      }
  }
  const g = new T.BufferGeometry(), P = new T.BufferAttribute(pos, 3), N = new T.BufferAttribute(nor, 3);
  P.setUsage(T.DynamicDrawUsage);
  N.setUsage(T.DynamicDrawUsage);
  g.setAttribute("position", P);
  g.setAttribute("normal", N);
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.setIndex(idx);
  const body = new T.Mesh(g, new T.MeshPhysicalMaterial({ map, normalMap, normalScale: new T.Vector2(1.2, 1.2), vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, side: T.DoubleSide }));
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  const eyes = new T.InstancedMesh(new T.SphereGeometry(0.036, 10, 8), new T.MeshPhysicalMaterial({ color: 0xffb400, emissive: 0xff7a00, emissiveIntensity: 0.7, roughness: 0.1, clearcoat: 1 }), SNAKES * 2);
  const pupils = new T.InstancedMesh(new T.SphereGeometry(0.02, 8, 6), new T.MeshBasicMaterial({ color: 0x050302 }), SNAKES * 2);
  const tongues = new T.InstancedMesh(new T.BoxGeometry(0.16, 0.014, 0.008), new T.MeshStandardMaterial({ color: 0xd0132a, roughness: 0.4 }), SNAKES * 2);
  const group = new T.Group();
  group.add(body, eyes, pupils, tongues);
  for (const m of [eyes, pupils, tongues]) m.frustumCulled = false;
  // u: baştan kuyruğa 0..1 -> kalınlık çarpanı
  const prof = [[0, 0.28], [0.018, 0.72], [0.05, 1.12], [0.095, 1.2], [0.14, 0.86], [0.2, 0.84], [0.35, 1.02], [0.6, 1], [0.82, 0.68], [1, 0.06]];
  const thick = Array.from({ length: RINGS }, (_, i) => {
    const u = uAt(i);
    let j = 0;
    while (j < prof.length - 2 && prof[j + 1][0] < u) j++;
    const [a, p] = prof[j], [b, q] = prof[j + 1];
    return p + (q - p) * ((u - a) / (b - a));
  });
  function uAt(i) {
    return i < 9 ? i * 0.0175 : 0.14 + ((i - 8) / (RINGS - 9)) * 0.86;
  }
  const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), sc = new T.Vector3(), zero = new T.Matrix4().makeScale(0, 0, 0);
  const cr = (a, b, c, d, f) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  return {
    mesh: group,
    draw(r, t) {
      const X = r.x, Y = r.y;
      for (let s = 0; s < SNAKES; s++) {
        const live = r.on[seg(s, 0)];
        if (!live) {
          pos.fill(-99, s * stride * 3, (s + 1) * stride * 3);
          for (const m of [eyes, pupils, tongues]) m.setMatrixAt(s * 2, zero), m.setMatrixAt(s * 2 + 1, zero);
          continue;
        }
        const zb = (s & 1 ? 0.12 : -0.22) + ((s >> 1) % 5) * 0.028;
        let hx, hy, tx0, ty0;
        for (let i = 0; i < RINGS; i++) {
          const f = uAt(i) * (SEG - 1), j = Math.min(SEG - 2, f | 0), w = f - j;
          const a = seg(s, Math.max(0, j - 1)), b = seg(s, j), c = seg(s, j + 1), d = seg(s, Math.min(SEG - 1, j + 2));
          const px = cr(X[a], X[b], X[c], X[d], w), py = cr(Y[a], Y[b], Y[c], Y[d], w), w2 = Math.min(1, w + 0.08), w1 = Math.max(0, w - 0.08);
          let tx = cr(X[a], X[b], X[c], X[d], w1) - cr(X[a], X[b], X[c], X[d], w2), ty = cr(Y[a], Y[b], Y[c], Y[d], w1) - cr(Y[a], Y[b], Y[c], Y[d], w2);
          const l = Math.hypot(tx, ty) || 1;
          tx /= l;
          ty /= l;
          if (i === 5) (hx = px), (hy = py), (tx0 = tx), (ty0 = ty);
          const R = r.r[seg(s, 5)] * 1.12 * thick[i], pz = zb + Math.sin(f * 0.8 + s) * 0.05 + (i < 9 ? 0.09 : 0.09 * Math.max(0, 1 - (i - 8) / 8)), flat = i < 9 ? 0.78 : 1;
          for (let k = 0; k <= SIDES; k++) {
            const an = (k / SIDES) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), o = (s * stride + i * (SIDES + 1) + k) * 3;
            nor[o] = -ty * ca;
            nor[o + 1] = tx * ca;
            nor[o + 2] = sa;
            pos[o] = px + nor[o] * R;
            pos[o + 1] = py + nor[o + 1] * R;
            pos[o + 2] = pz + sa * R * flat;
          }
        }
        const R = r.r[seg(s, 5)], z = zb + 0.09 + R * 0.72, ang = Math.atan2(ty0, tx0);
        q.setFromEuler(e.set(0, 0, ang));
        const flick = Math.sin(t * 13 + s) > 0 && Math.sin(t * 1.1 + s * 2.4) > 0.35 ? 1 : 0.001;
        for (const g2 of [0, 1]) {
          const side = g2 ? 1 : -1;
          v.set(hx - ty0 * side * R * 0.74 + tx0 * 0.02, hy + tx0 * side * R * 0.74 + ty0 * 0.02, z);
          eyes.setMatrixAt(s * 2 + g2, M.compose(v, q, one));
          v.z += 0.026;
          pupils.setMatrixAt(s * 2 + g2, M.compose(v, q, sc.set(1.2, 0.5, 1)));
          q.setFromEuler(e.set(0, 0, ang + side * 0.16));
          tongues.setMatrixAt(s * 2 + g2, M.compose(v.set(hx + tx0 * 0.27, hy + ty0 * 0.27, zb + 0.1), q, sc.set(flick, 1, 1)));
          q.setFromEuler(e.set(0, 0, ang));
        }
      }
      P.needsUpdate = N.needsUpdate = true;
      for (const m of [eyes, pupils, tongues]) m.instanceMatrix.needsUpdate = true;
    },
  };
}
