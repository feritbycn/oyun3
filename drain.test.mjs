// Açılan sütundan her tehdidin takılmadan akıp gittiğini doğrular.
import assert from "node:assert/strict";
import { Rubble } from "./src/rubble.mjs";
let seed = 5;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const shapes = { "tek sütun": [7, 7, 7, 0, 7, 7], "kenar sütun": [7, 7, 7, 7, 7, 0], "iki sütun, arada direk": [5, 5, 0, 5, 0, 5], basamak: [6, 5, 4, 3, 0, 4], "hepsi açık": [0, 0, 0, 0, 0, 0] };
let bad = 0;
for (const kind of ["rock", "snake", "beast", "spider"])
  for (const [name, h] of Object.entries(shapes)) {
    const r = new Rubble();
    r.heights.fill(7);
    r.reset(kind);
    r.feed = false;
    r.heights.set(h);
    const count = () => r.on.reduce((a, v) => a + v, 0), all = count();
    let t = 0;
    while (count() > 0 && t < 20) r.step(1 / 120), (t += 1 / 120);
    const left = count();
    if (left) bad++;
    console.log(kind, "|", name, "|", all, "->", left, "|", t.toFixed(1) + " sn");
  }
if (!process.env.OLC) assert.equal(bad, 0);
