import assert from "node:assert/strict";
import {
  config,
  moves,
  matches,
  swap,
  settle,
  cleared,
  refresh,
} from "./src/rules.mjs";
let seed = 99;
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
      while (matches(b).size) settle(b, matches(b));
      assert(++count < 100);
    }
    max = Math.max(max, count);
  }
  console.log(n, max);
}
