import * as T from "three";
const V = (x, y, z) => new T.Vector3(x, y, z),
  Q = () => new T.Quaternion(),
  UP = V(0, 1, 0);
/** Kemikleri dünya yönleriyle yöneten duruş sistemi (yerel birim: desimetre, yüz +z). */
export function poser(h) {
  const B = h.bones, rest = {}, wq = {};
  for (const n in B) rest[n] = B[n].userData;
  const basis = (d, n) => {
    const y = d.clone().normalize(), x = V().crossVectors(y, n).normalize(), z = V().crossVectors(x, y);
    return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
  };
  const palm = {};
  for (const s of ["Left", "Right"]) {
    const o = rest[s + "Hand"].head, sg = s === "Left" ? 1 : -1,
      a = rest[s + "HandIndex1"].head.clone().sub(o), b = rest[s + "HandPinky1"].head.clone().sub(o),
      n = V().crossVectors(a, b).normalize(), d = rest[s + "HandMiddle1"].head.clone().sub(o).normalize();
    if (n.dot(V(-sg, -1, 0)) < 0) n.negate();
    palm[s] = { d, n, q: basis(d, n).invert(), ax: V().crossVectors(d, n).normalize() };
    const th = rest[s + "HandThumb3"].head.clone().sub(rest[s + "HandThumb1"].head);
    palm[s].thumb = d.clone().multiplyScalar(Math.sign(V().crossVectors(d, th).dot(n)) || 1);
  }
  const setW = (n, q) => {
    wq[n] = q;
    const p = B[n].parent, pq = (p && wq[p.name]) || Q();
    B[n].quaternion.copy(pq.clone().invert().multiply(q));
  };
  const eul = (x, y, z) => Q().setFromEuler(new T.Euler(x, y, z, "YXZ"));
  const jointPos = (n) => {
    // kemiğin yerel uzaydaki güncel konumu
    const chain = [];
    for (let o = B[n]; o && o.isBone; o = o.parent) chain.unshift(o);
    const p = V(), q = Q();
    for (const o of chain) {
      p.add(o.position.clone().applyQuaternion(q));
      q.multiply(o.quaternion);
    }
    return p;
  };
  const from = (a, b, twist) => {
    const q = Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
    return twist ? Q().setFromAxisAngle(b.clone().normalize(), twist).multiply(q) : q;
  };
  function ik(up, lo, end, target, pole, hinge) {
    const a = jointPos(up), l1 = rest[lo].head.distanceTo(rest[up].head), l2 = rest[end].head.distanceTo(rest[lo].head);
    const d = target.clone().sub(a);
    const len = Math.min(d.length(), (l1 + l2) * 0.995);
    d.normalize();
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), k = Math.acos(Math.max(-1, Math.min(1, c)));
    const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const u = d.clone().multiplyScalar(Math.cos(k)).addScaledVector(side, Math.sin(k));
    const elbow = a.clone().addScaledVector(u, l1), f = a.clone().addScaledVector(d, len).sub(elbow).normalize();
    // menteşe yönü: dinlenme halindeki "ön" ekseni kutba bakar
    const orient = (n, dirRest, dir) => basis(dir, side).multiply(basis(dirRest, hinge).invert());
    setW(up, orient(up, rest[lo].head.clone().sub(rest[up].head), u));
    setW(lo, orient(lo, rest[end].head.clone().sub(rest[lo].head), f));
  }
  const hand = (s, d, n) => setW(s + "Hand", basis(d, n).multiply(palm[s].q));
  function fingers(s, curl, thumb = curl * 0.5, spread = 0) {
    const ax = palm[s].ax;
    ["Index", "Middle", "Ring", "Pinky"].forEach((f, k) => {
      for (let j = 1; j < 4; j++) {
        const q = Q().setFromAxisAngle(ax, curl * (j === 1 ? 0.8 : 1));
        if (j === 1 && spread) q.premultiply(Q().setFromAxisAngle(palm[s].n, (k - 1.4) * spread * (s === "Left" ? 1 : -1)));
        B[`${s}Hand${f}${j}`].quaternion.copy(q);
      }
    });
    for (let j = 1; j < 4; j++) B[`${s}HandThumb${j}`].quaternion.setFromAxisAngle(palm[s].thumb, thumb * (j === 1 ? 0.9 : 0.5));
  }
  const foot = (s, pitch, yaw = 0) => {
    setW(s + "Foot", eul(pitch, yaw, 0));
    if (B[s + "ToeBase"]) setW(s + "ToeBase", eul(Math.min(pitch, 0.15) * 0.6, yaw, 0));
  };
  const hips = rest.Hips.head, ank = rest.LeftFoot.head.y;
  function trunk(pos, lean, twist = 0, roll = 0, neck = 0, headQ = [0, 0, 0]) {
    B.Hips.position.copy(hips).add(pos);
    setW("Hips", eul(lean * 0.45, twist * -0.3, roll));
    setW("Spine", eul(lean * 0.7, 0, roll * 0.4));
    setW("Spine1", eul(lean * 0.9, twist * 0.4, 0));
    setW("Spine2", eul(lean, twist * 0.8, -roll * 0.4));
    setW("Neck", eul(lean * 0.6 + neck, headQ[1] * 0.4, 0));
    setW("Head", eul(...headQ));
    for (const s of ["Left", "Right"]) setW(s + "Shoulder", wq.Spine2.clone());
  }
  const FWD = V(0, 0, 1);
  const api = {
    /** Kapıya yaslanıp itme. D: kapı yüzeyinin dünyadaki +x uzaklığı (dm), yaw: gövde dönüşü */
    push(t, D = 6.6, yaw = 1.22, strain = 0.5, look = 0, gap = 12) {
      const rear = Math.min(10.6, gap - 0.9), near = (10.6 - rear) / 4;
      const cs = Math.cos(yaw), sn = Math.sin(yaw), at = (x, d) => (D - d - x * cs) / sn;
      const w = Math.sin(t * 1.9) * 0.5 + Math.sin(t * 5.3) * 0.12 * strain, tr = Math.sin(t * 31) * 0.012 * strain;
      trunk(V(0.1, -1.1 + w * 0.1, at(0, 5.9 - near * 1.5) + w * 0.16), 0.46 - near * 0.2 + w * 0.03, 0.12, 0.02, -0.1,
        [0.14 + 0.05 * Math.sin(t * 1.3) - look * 0.12, -0.08 - look * 0.72, tr]);
      ik("LeftUpLeg", "LeftLeg", "LeftFoot", V(1.05, ank, at(1.05, 3.6 - near * 0.9)), V(0.12, 0.1, 1), FWD);
      foot("Left", 0, 0.12);
      ik("RightUpLeg", "RightLeg", "RightFoot", V(-1.15, ank + 0.42, at(-1.15, rear)), V(-0.1, 0, 1), FWD);
      foot("Right", 0.52, -0.2);
      const y = [5.6, 4.1];
      ["Left", "Right"].forEach((s, i) => {
        const g = i ? -1 : 1, x = g * 1.6;
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(x, y[i] + w * 0.04, at(x, 0.5)), V(g, -0.9, -0.25), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(-g * 0.12, 0.99, 0.1), V(cs, -0.05, sn));
        fingers(s, 0.1, 0.25, 0.12);
      });
    },
    /** Pres ile kapı arasında sıkışma. gl/gr: gövdeden kapıya ve prese uzaklık (dm), k: 0..1 baskı */
    brace(t, gl, gr, yaw = 0.22, k = 0.5) {
      const cs = Math.cos(yaw), sn = Math.sin(yaw), sway = Math.sin(t * 3.1) * 0.16 + Math.sin(t * 17) * 0.035 * k, feet = Math.max(0.55, 1.5 - k * 0.9);
      const look = Math.sin(t * 1.15), bend = 0.55 + k * 0.65 + 0.12 * Math.sin(t * 3.1);
      trunk(V(sway * 0.7, -bend, -0.2), 0.05 + k * 0.05, look * 0.1, -sway * 0.12, 0.05,
        [0.06 + 0.06 * Math.sin(t * 2.3), look > 0 ? 0.55 * look : 0.85 * look, sway * 0.35 + Math.sin(t * 29) * 0.015 * k]);
      ik("LeftUpLeg", "LeftLeg", "LeftFoot", V(feet, ank, 0.35), V(0.55, 0, 1), FWD);
      ik("RightUpLeg", "RightLeg", "RightFoot", V(-feet, ank, -0.3), V(-0.55, 0, 1), FWD);
      foot("Left", 0, 0.45);
      foot("Right", 0, -0.45);
      [["Left", 1, gl], ["Right", -1, gr]].forEach(([s, g, d]) => {
        const z = 1.7, x = (g * (d - 0.45) - z * sn) / cs, y = 5.1 - bend * 0.5 + g * sway * 0.7;
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(x, y, z), V(g * 0.25, -1, -0.1), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(0, 0.98, 0.18), V(g * cs, 0, g * sn));
        fingers(s, 0.12, 0.2, 0.16);
      });
    },
    /** Ezilme anı: gövde pres ile kapı arasında kasılır, baş geriye savrulur */
    crushed(t) {
      const j = Math.sin(t * 60) * 0.05;
      trunk(V(j, -0.5, 0), -0.06, 0, j, 0, [-0.5, 0.35, 0.12]);
      ik("LeftUpLeg", "LeftLeg", "LeftFoot", V(0.75, ank, 0.2), V(0.2, 0, 1), FWD);
      ik("RightUpLeg", "RightLeg", "RightFoot", V(-0.75, ank, -0.2), V(-0.2, 0, 1), FWD);
      foot("Left", 0, 0.1);
      foot("Right", 0, -0.1);
      [["Left", 1], ["Right", -1]].forEach(([s, g]) => {
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(g * 2.1, 6.9, 0.9), V(g, -1, -0.2), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(0, 1, 0.1), V(0, 0, 1));
        fingers(s, 0.5, 0.3, 0.2);
      });
    },
    /** Can verme: dizlerinin üstüne yığılır, öne kapanır */
    fallen() {
      trunk(V(0.1, ank + 1.75 - hips.y, -1.5), 1.12, 0.12, 0.1, 0.25, [1.62, 0.3, 0.25]);
      [["Left", 1], ["Right", -1]].forEach(([s, g]) => {
        ik(s + "UpLeg", s + "Leg", s + "Foot", V(g * 1.05, ank + 0.15, -2.7), V(g * 0.18, -0.22, 1), FWD);
        foot(s, 1.35, 0);
        const sh = jointPos(s + "Arm");
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(sh.x + g * 0.9, ank - 0.35, sh.z + 0.5 + g * 0.5), V(g, 0.2, -0.3), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(g * 0.25, -0.12, 1), V(0, 1, 0.1));
        fingers(s, 0.4, 0.3);
      });
    },
    /** Yüzükoyun, hareketsiz; yüzü kameraya dönük */
    lying() {
      const floor = ank - 0.75, zh = -5.4, flat = (p, r = 0) => Q().setFromAxisAngle(V(1, 0, 0), p).multiply(Q().setFromAxisAngle(UP, r));
      B.Hips.position.set(0.1, floor + 1.25, zh);
      setW("Hips", flat(1.5, 0.12));
      setW("Spine", flat(1.52, 0.06));
      setW("Spine1", flat(1.56));
      setW("Spine2", flat(1.62, -0.08));
      for (const s of ["Left", "Right"]) setW(s + "Shoulder", wq.Spine2.clone());
      setW("Neck", flat(1.66, -0.5));
      setW("Head", flat(1.62, -1.2));
      ik("LeftUpLeg", "LeftLeg", "LeftFoot", V(1.7, floor + 0.7, zh - 5.6), V(1, -0.2, 0.3), FWD);
      ik("RightUpLeg", "RightLeg", "RightFoot", V(-1.5, floor + 0.7, zh - 4.4), V(-1, -0.15, 0.5), FWD);
      foot("Left", 1.45, 0.5);
      foot("Right", 1.45, -0.7);
      [["Left", 1, 3.6], ["Right", -1, 1.2]].forEach(([s, g, z]) => {
        const sh = jointPos(s + "Arm");
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(g * 3.0, floor + 0.35, sh.z + z), V(g, -0.1, -0.4), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(-g * 0.2, 0, 1), V(0, -1, 0));
        fingers(s, 0.35, 0.3);
      });
    },
    /** Rahat duruş; cheer 0..1 yumruk kaldırır */
    stand(t, cheer = 0) {
      const b = Math.sin(t * 1.8);
      trunk(V(0.15, -0.12 + b * 0.02 + cheer * Math.abs(Math.sin(t * 5)) * 0.12, 0), 0.03 - cheer * 0.06, 0.1, 0.03, 0, [0.02 - cheer * 0.12, -0.12 + 0.1 * Math.sin(t * 0.7), 0.03]);
      ik("LeftUpLeg", "LeftLeg", "LeftFoot", V(1.25, ank, 0.25), V(0.25, 0, 1), FWD);
      ik("RightUpLeg", "RightLeg", "RightFoot", V(-1.15, ank, -0.35), V(-0.3, 0, 1), FWD);
      foot("Left", 0, 0.3);
      foot("Right", 0, -0.35);
      const down = (s, g) => {
        ik(s + "Arm", s + "ForeArm", s + "Hand", V(g * 2.75, 0.75 + b * 0.04, 1.0), V(g * 0.7, 0, -1), V(g * 0.3, 0.2, -1).normalize());
        hand(s, V(-0.1 * g, -1, 0.25), V(-g, 0, 0.1));
        fingers(s, 0.45, 0.3);
      };
      down("Left", 1);
      if (cheer > 0) {
        const sh = jointPos("RightArm"), k = Math.sin(t * 5) * 0.25;
        ik("RightArm", "RightForeArm", "RightHand", V(sh.x - 1.9, sh.y + 3.3 + k, sh.z + 1.3), V(-1, -0.7, 0.1), V(-0.3, 0.2, -1).normalize());
        hand("Right", V(0.15, 1, 0.05), V(0.2, 0, 1));
        fingers("Right", 1.4, 1.1);
      } else down("Right", -1);
    },
  };
  return api;
}
