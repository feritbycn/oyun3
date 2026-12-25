import assert from "node:assert/strict";
import {
  config,
  moves,
  matches,
  swap,
  settle,
  cleared,
  refresh,
  rewards,
  blast,
  fuse,
} from "./src/rules.mjs";
const board = (rows) => rows.reverse().flatMap((r) => [...r].map((c) => (c === "." ? null : { c: Number(c), hard: false })));
{
  // 4'lü sıra roket, T bomba, 5'li sıra küre
  const kind = (rows) => [...rewards(board([...rows]), matches(board([...rows]))).values()];
  assert.deepEqual(kind(["000012"]), ["v"]);
  assert.deepEqual(kind(["012121", "021212", "012121", "021212"]), ["h"]);
  assert.deepEqual(kind(["000121", "101212", "202121"]), ["bomb"]);
  assert.deepEqual(kind(["000001"]), ["orb"]);
  assert.deepEqual(kind(["000121"]), []);
  const full = () => board(["121212", "212121", "121212", "212121", "121212", "212121", "121212"]);
  let b = full();
  b[14] = { s: "bomb", c: -1 };
  assert.equal(blast(b, [{ i: 14, s: "bomb" }]).hits.size, 9);
  b[15] = { s: "h", c: -1 };
  assert.equal(blast(b, [{ i: 14, s: "bomb" }]).hits.size, 12);
  assert.equal(blast(b, fuse(b, 14, 15)).hits.size, 30);
  b[15] = { s: "orb", c: -1 };
  assert.equal(blast(b, fuse(b, 15, 16)).hits.size, 1 + b.filter((t) => t.c === b[16].c).length);
}
let seed = 99, specials = 0;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let n = 1; n <= 30; n++) {
  let max = 0;
  for (let trial = 0; trial < 20; trial++) {
    let cfg = config(n),
      b = [],
      count = 0;
    refresh(b, cfg, true);
    assert.equal(b.filter((a) => a.hard).length, cfg.armor);
    while (cleared(b).length < cfg.need) {
      assert(!matches(b).size);
      if (!moves(b).length) refresh(b, cfg);
      assert(!matches(b).size);
      let m = moves(b)[0];
      assert(m);
      swap(b, m.i, m.j);
      assert(matches(b).size);
      while (matches(b).size) settle(b, matches(b), rewards(b, matches(b), [m.j, m.i]));
      // doğan güçler tek dokunuşla patlar
      for (let k; (k = b.findIndex((t) => t?.s)) >= 0; ) {
        settle(b, blast(b, [{ i: k, s: b[k].s }]).hits);
        while (matches(b).size) settle(b, matches(b));
        assert(++specials < 99999);
      }
      assert(++count < 100);
    }
    max = Math.max(max, count);
  }
  console.log(n, max);
}
console.log("güç:", specials);
