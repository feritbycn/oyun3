import * as T from "three";
/** hero.bin -> SkinnedMesh grubu. Kemikler dinlenme halinde dönüşsüzdür. */
export function buildHero(bytes, tex) {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const len = new DataView(ab).getUint32(0, true),
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, len))),
    base = 4 + len;
  const root = new T.Group(),
    bones = {},
    list = meta.bones.map((b) => {
      const o = new T.Bone();
      o.name = b.n;
      o.userData = { head: new T.Vector3(...b.h), tail: new T.Vector3(...b.t) };
      bones[b.n] = o;
      return o;
    });
  meta.bones.forEach((b, i) => {
    const o = list[i];
    if (b.p < 0) {
      root.add(o);
      o.position.copy(o.userData.head);
    } else {
      list[b.p].add(o);
      o.position.copy(o.userData.head).sub(list[b.p].userData.head);
    }
  });
  root.updateMatrixWorld(true);
  const skel = new T.Skeleton(list);
  const M = {
    skin: new T.MeshPhysicalMaterial({
      map: tex.skin, normalMap: tex.skinN, normalScale: new T.Vector2(0.6, 0.6),
      roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new T.Color(0.55, 0.16, 0.08),
    }),
    glove: new T.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.82 }),
    eye: new T.MeshPhysicalMaterial({ map: tex.eye, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    cloth: new T.MeshStandardMaterial({ map: tex.cloth, normalMap: tex.clothN, normalScale: new T.Vector2(1.5, 1.5), roughness: 0.93 }),
    shoe: new T.MeshStandardMaterial({ map: tex.shoe, normalMap: tex.shoeN, roughness: 0.62, color: 0x8a7a70 }),
    vest: new T.MeshStandardMaterial({ map: tex.vest, normalMap: tex.clothN, normalScale: new T.Vector2(1.1, 1.1), roughness: 0.74, alphaTest: 0.5, side: T.DoubleSide }),
    hair: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: T.DoubleSide }),
    helmet: new T.MeshPhysicalMaterial({ color: 0xf0a312, roughness: 0.42, roughnessMap: tex.scuff, map: tex.scuff, clearcoat: 0.45, clearcoatRoughness: 0.35, side: T.DoubleSide }),
  };
  const meshes = {};
  for (const [k, p] of Object.entries(meta.parts)) {
    const g = new T.BufferGeometry(),
      view = (C, [o, n]) => new C(ab, base + o, n);
    const q = view(Uint16Array, p.p), pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) pos[i] = p.lo[i % 3] + (q[i] / 65535) * p.sc[i % 3];
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.BufferAttribute(view(Int8Array, p.n), 3, true));
    g.setAttribute("skinIndex", new T.BufferAttribute(view(Uint8Array, p.si), 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(view(Uint8Array, p.sw), 4, true));
    if (p.uv) g.setAttribute("uv", new T.BufferAttribute(view(Float32Array, p.uv), 2));
    if (p.c) {
      const c = view(Uint8Array, p.c), f = new Float32Array(c.length);
      for (let i = 0; i < c.length; i++) f[i] = (c[i] / 255) ** 2;
      g.setAttribute("color", new T.BufferAttribute(f, 3));
    }
    g.setIndex(new T.BufferAttribute(view(p.big ? Uint32Array : Uint16Array, p.i), 1));
    const m = new T.SkinnedMesh(g, M[k]);
    m.bind(skel, new T.Matrix4());
    m.frustumCulled = false;
    m.castShadow = k !== "eye";
    m.receiveShadow = true;
    m.name = k;
    root.add(m);
    meshes[k] = m;
  }
  // baş lambası ve çene kayışı
  const [hc, hr] = meta.helmet, headAt = new T.Vector3(...meta.bones.find((b) => b.n === "Head").h);
  const lamp = new T.Group();
  lamp.position.set(0, hc[1] + 0.33, hc[2] + hr[2] + 0.02).sub(headAt);
  lamp.rotation.x = -0.12;
  const blk = new T.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55 }),
    glass = new T.MeshBasicMaterial({ color: 0xfff3d2, toneMapped: false }),
    ring = new T.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 1, roughness: 0.25 });
  const add = (geo, mat, z, rx = 0) => {
    const o = new T.Mesh(geo, mat);
    o.position.z = z;
    o.rotation.x = rx;
    o.castShadow = true;
    lamp.add(o);
    return o;
  };
  add(new T.CylinderGeometry(0.2, 0.235, 0.2, 28), blk, 0.04, Math.PI / 2);
  add(new T.TorusGeometry(0.19, 0.026, 10, 32), ring, 0.15);
  add(new T.CircleGeometry(0.175, 28), glass, 0.146);
  bones.Head.add(lamp);
  const band = new T.Mesh(new T.TorusGeometry(1, 0.035, 8, 60), blk);
  band.scale.set(hr[0] * 1.012, hr[2] * 1.012, 1.6);
  band.rotation.x = Math.PI / 2;
  band.position.set(...hc).sub(headAt).y += 0.12;
  bones.Head.add(band);
  return { root, lamp, band, bones, meta, meshes, materials: M };
}
