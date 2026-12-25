import * as T from "three";
import plate from "../assets/plate.webp";
import gate from "../assets/gate.webp";
import press from "../assets/press.webp";
import g0 from "../assets/gem0.webp";
import g1 from "../assets/gem1.webp";
import g2 from "../assets/gem2.webp";
import g3 from "../assets/gem3.webp";
import g4 from "../assets/gem4.webp";
import chain from "../assets/chain.webp";
import rocket from "../assets/rocket.webp";
import bomb from "../assets/bomb.webp";
import orb from "../assets/orb.webp";
import swarm from "../assets/swarm.webp";
import scale from "../assets/scale.jpg";
import scaleN from "../assets/scale_n.jpg";
import skin from "../assets/skin.jpg";
import skinN from "../assets/skin_n.jpg";
import eye from "../assets/eye.jpg";
import cloth from "../assets/cloth.jpg";
import clothN from "../assets/cloth_n.jpg";
import shoe from "../assets/shoe.jpg";
import shoeN from "../assets/shoe_n.jpg";
import vest from "../assets/vest.webp";
import scuff from "../assets/scuff.jpg";
import stone from "../assets/stone.jpg";
import stoneN from "../assets/stone_n.jpg";
export { default as heroBin } from "../assets/hero.bin";
const urls = { plate, gate, press, g0, g1, g2, g3, g4, chain, rocket, bomb, orb, swarm, scale, scaleN, skin, skinN, eye, cloth, clothN, shoe, shoeN, vest, scuff, stone, stoneN };
export async function loadTextures(maxAniso) {
  const out = {};
  await Promise.all(
    Object.entries(urls).map(async ([k, u]) => {
      const t = await new T.TextureLoader().loadAsync(u);
      if (!k.endsWith("N")) t.colorSpace = T.SRGBColorSpace;
      t.wrapS = t.wrapT = k === "plate" ? T.ClampToEdgeWrapping : T.RepeatWrapping;
      t.anisotropy = Math.min(4, maxAniso);
      out[k] = t;
    }),
  );
  return out;
}
