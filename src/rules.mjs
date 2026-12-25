export const W = 6,
  H = 7;
export function config(n) {
  const ramp = (from, a, b, to) => Math.round(a + ((b - a) * (n - from)) / (to - from));
  return {
    colors: n <= 2 ? 3 : n <= 12 ? 4 : 5,
    time: n <= 2 ? 70 : n <= 5 ? 75 : n <= 12 ? ramp(6, 78, 68, 12) : n <= 22 ? ramp(13, 80, 70, 22) : ramp(23, 84, 74, 30),
    need: n === 1 ? 1 : n <= 5 ? 2 : n <= 22 ? 3 : 4,
    armor: n < 6 ? 0 : Math.min(12, 2 + Math.floor((n - 6) / 2)),
  };
}
export function matches(b) {
  let hits = new Set();
  for (let i = 0; i < b.length; i++)
    if (b[i] && !b[i].s)
      for (let s of [1, W]) {
        if (s === 1 && i % W >= W - 2) continue;
        if (b[i].c === b[i + s]?.c && b[i].c === b[i + 2 * s]?.c)
          [i, i + s, i + 2 * s].forEach((k) => hits.add(k));
      }
  return hits;
}
export function swap(b, i, j) {
  [b[i], b[j]] = [b[j], b[i]];
}
export function moves(b) {
  let out = [];
  for (let i = 0; i < b.length; i++)
    for (let j of [i + 1, i + W]) {
      if (!b[i] || !b[j] || b[i].s || b[j].s || (j === i + 1 && j % W === 0) || b[i].c === b[j].c)
        continue;
      swap(b, i, j);
      let m = matches(b);
      swap(b, i, j);
      if (m.size)
        out.push({
          i,
          j,
          score: [...m].reduce((v, k) => v + (k % W >= 3 ? 2 : 1), 0),
        });
    }
  return out.sort((a, b) => b.score - a.score);
}
export function settle(b, hits, made = new Map()) {
  for (let k of hits)
    if (made.has(k)) b[k] = { s: made.get(k), c: -1, hard: false };
    else if (!b[k]) continue;
    else if (b[k].hard) b[k].hard = false;
    else b[k] = null;
  for (let x = 0; x < W; x++) {
    let a = b.filter((t, i) => t && i % W === x);
    for (let y = 0; y < H; y++) b[x + y * W] = a[y] || null;
  }
}
/**
 * Eşleşmeden doğan güçler: 5'li sıra renk küresi, L/T bomba, 4'lü sıra roket.
 * prefer: oyuncunun oynattığı hücreler; güç mümkünse orada belirir.
 */
export function rewards(b, hits, prefer = []) {
  const made = new Map(), seen = new Set();
  const same = (i, j) => hits.has(j) && b[j]?.c === b[i].c;
  for (const start of hits) {
    if (seen.has(start)) continue;
    const group = [start];
    seen.add(start);
    for (const i of group)
      for (const [d, ok] of [[1, i % W < W - 1], [-1, i % W > 0], [W, true], [-W, true]])
        if (ok && same(i, i + d) && !seen.has(i + d)) {
          seen.add(i + d);
          group.push(i + d);
        }
    let across = 1, up = 1;
    for (const i of group) {
      let a = 1, u = 1;
      while ((i + a) % W && same(i, i + a)) a++;
      while (same(i, i + u * W)) u++;
      across = Math.max(across, a);
      up = Math.max(up, u);
    }
    const s = Math.max(across, up) >= 5 ? "orb" : across >= 3 && up >= 3 ? "bomb" : across === 4 ? "v" : up === 4 ? "h" : null;
    if (s) made.set(prefer.find((i) => group.includes(i)) ?? group[group.length >> 1], s);
  }
  return made;
}
/**
 * Güçleri patlatır; vurduğu diğer güçleri de zincirler.
 * seeds: [{ i, s, c?, r? }]. Dönen delay, dalganın hücreye varış sırasıdır.
 */
export function blast(b, seeds) {
  const delay = new Map(), fx = [], queue = seeds.map((q) => ({ at: 0, ...q })), used = new Set(seeds.map((q) => q.i));
  for (const q of queue) {
    const x = q.i % W, y = Math.floor(q.i / W), cells = [];
    if (q.s === "orb") {
      let c = q.c;
      if (c === undefined) {
        const count = {};
        for (const t of b) if (t && !t.s) count[t.c] = (count[t.c] || 0) + 1;
        c = Number(Object.keys(count).sort((p, o) => count[o] - count[p])[0] ?? -2);
      }
      b.forEach((t, k) => t && (c === "all" || (!t.s && t.c === c)) && cells.push([k, 2 + (cells.length % 7)]));
      cells.push([q.i, 0]);
    } else
      for (let k = 0; k < W * H; k++) {
        const dx = Math.abs((k % W) - x), dy = Math.abs(Math.floor(k / W) - y), wide = q.r || 0;
        if (q.s === "bomb" ? Math.max(dx, dy) <= 1 + wide : q.s === "h" ? dy <= wide : dx <= wide) cells.push([k, q.s === "bomb" ? Math.max(dx, dy) : dx + dy]);
      }
    fx.push({ ...q, cells: cells.map((a) => a[0]) });
    for (const [k, d] of cells) {
      if (!b[k]) continue;
      const at = q.at + d;
      if (!delay.has(k) || delay.get(k) > at) delay.set(k, at);
      if (b[k].s && !used.has(k)) {
        used.add(k);
        queue.push({ i: k, s: b[k].s, at });
      }
    }
  }
  return { hits: new Set(delay.keys()), delay, fx };
}
/** Yan yana iki güç takas edilince oluşan birleşik etki. */
export function fuse(b, i, j) {
  const p = b[i].s, q = b[j].s, rocket = (s) => s === "h" || s === "v";
  if (p === "orb" && q === "orb") return [{ i: j, s: "orb", c: "all" }];
  if (p === "orb" || q === "orb") {
    const o = p === "orb" ? i : j, other = p === "orb" ? j : i;
    if (!b[other].s) return [{ i: o, s: "orb", c: b[other].c }];
    const count = {};
    for (const t of b) if (t && !t.s) count[t.c] = (count[t.c] || 0) + 1;
    const c = Number(Object.keys(count).sort((x, y) => count[y] - count[x])[0]);
    return [{ i: o, s: "orb", c }, ...b.flatMap((t, k) => (t && t.c === c ? [{ i: k, s: b[other].s, at: 3 }] : [])), { i: other, s: b[other].s }];
  }
  if (p === "bomb" && q === "bomb") return [{ i: j, s: "bomb", r: 1 }, { i, s: "bomb" }];
  if (rocket(p) && rocket(q)) return [{ i: j, s: "h" }, { i, s: "v" }];
  if (p && q) return [{ i: j, s: "h", r: 1 }, { i, s: "v", r: 1 }];
  return [{ i: p ? i : j, s: p || q }];
}
export function cleared(b) {
  return [2, 3, 4, 5].filter((x) => !b[x]);
}
export function refresh(b, cfg, initial = false) {
  for (let attempt = 0; attempt < 21; attempt++) {
    if (initial) {
      for (let i = 0; i < W * H; i++) b[i] ??= { hard: false };
    }
    for (let i = 0; i < W * H; i++)
      if (b[i] && !b[i].s) {
        let choices = Array.from({ length: cfg.colors }, (_, c) => c).filter(
          (c) =>
            !(i % W > 1 && b[i - 1]?.c === c && b[i - 2]?.c === c) &&
            !(b[i - W]?.c === c && b[i - 2 * W]?.c === c),
        );
        b[i].c = choices[Math.floor(Math.random() * choices.length)];
      }
    if (moves(b).length) break;
    // When only scattered pieces remain, guarantee a vertical swap in an open shaft.
    if (attempt === 19) {
      let k = [2, 3, 4, 5]
        .filter((x) => b[x])
        .sort(
          (x, y) =>
            b.filter((v, i) => v && i % 6 === y).length -
            b.filter((v, i) => v && i % 6 === x).length,
        )[0];
      for (let i = 0; i < 6; i++) b[k + i * W] ??= { hard: false };
      for (let i = 0; i < b.length; i++)
        if (b[i] && !b[i].s) b[i].c = ((i % W) + Math.floor(i / W)) % cfg.colors;
      for (let i = 0; i < 6; i++)
        b[k + i * W].c = (k + [0, 0, 1, 0, 1, 1][i]) % cfg.colors;
      if (b[k + 36]) b[k + 36].c = k % cfg.colors;
      if (!matches(b).size && moves(b).length) break;
    }
  }
  if (initial) {
    let ids = b.map((_, i) => i);
    for (let n = 0; n < cfg.armor; n++)
      b[ids.splice(Math.floor(Math.random() * ids.length), 1)[0]].hard = true;
  }
}
