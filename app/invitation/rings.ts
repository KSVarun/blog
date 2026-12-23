import * as T from "three";
import type { Builder } from "./stage";

// Alternating softboxes and dark flags give the polished bands their reflections.
function studio() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#260d15";
  ctx.fillRect(0, 0, 512, 256);
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  [
    "#38141f",
    "#fffaf2",
    "#743936",
    "#ffefd2",
    "#270f25",
    "#fff8f1",
    "#926a4b",
  ].forEach((c, i) => gradient.addColorStop(i / 6, c));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 256);
  for (const x of [16, 100, 174, 295, 412, 465]) {
    ctx.fillStyle = "#16080a";
    ctx.fillRect(x, 24, 14, 215);
    ctx.fillStyle = "white";
    ctx.fillRect(x + 15, 42, 23, 180);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.mapping = T.EquirectangularReflectionMapping;
  return texture;
}
export const rings: Builder = (group) => {
  const envMap = studio();
  const gold = new T.MeshStandardMaterial({
    color: 0xffcb79,
    metalness: 0.95,
    roughness: 0.14,
    envMap,
    envMapIntensity: 1.6,
  });
  const crystal = new T.MeshStandardMaterial({
    color: 0xfff9fe,
    flatShading: true,
    metalness: 0.55,
    roughness: 0.06,
    envMap,
    envMapIntensity: 1.9,
  });
  const band = new T.TorusGeometry(0.78, 0.088, 28, 112);
  const edge = new T.TorusGeometry(0.84, 0.016, 10, 112);
  const stone = new T.OctahedronGeometry(0.044);
  const pair = [-1, 1].map((side) => {
    const ring = new T.Group();
    group.add(ring);
    ring.add(new T.Mesh(band, gold));
    for (const z of [-0.061, 0.061]) {
      const trim = new T.Mesh(edge, gold);
      trim.position.z = z;
      ring.add(trim);
    }
    if (side === 1) {
      const cut = new T.LatheGeometry(
        [
          [0, 0],
          [0.17, 0.16],
          [0.17, 0.18],
          [0.105, 0.25],
          [0, 0.25],
        ].map(([x, y]) => new T.Vector2(x, y)),
        10
      );
      const jewel = new T.Mesh(cut, crystal);
      jewel.position.y = 0.79;
      ring.add(jewel);
      for (let i = -10; i <= 10; i++) {
        const gem = new T.Mesh(stone, crystal);
        gem.position.set(
          0.875 * Math.sin(i * 0.105),
          0.875 * Math.cos(i * 0.105),
          0
        );
        ring.add(gem);
      }
    }
    return ring;
  });
  return (t, p, x, y) => {
    const join = T.MathUtils.smoothstep(p, 0, 1);
    const close = T.MathUtils.smoothstep(p, 1, 2);
    group.rotation.set(
      -0.22 + y * 0.32 + 0.12 * Math.sin(t * 0.8),
      x * 0.65 + close * 0.39,
      0.13 * Math.sin(t * 0.6) + close * 1.1
    );
    group.scale.setScalar(0.94 + 0.21 * join + 0.18 * close);
    pair.forEach((r, i) => {
      const side = i === 0 ? -1 : 1;
      r.position.set(
        side * (0.96 - 0.54 * join),
        0.1 * Math.sin(t * 1.5 + i * Math.PI),
        side * 0.09
      );
      r.rotation.set(
        side * (0.28 + 0.27 * join),
        side * (0.52 + 0.1 * Math.sin(t) - 0.18 * join),
        -side * (0.45 + 0.22 * Math.cos(t * 0.7))
      );
    });
  };
};
