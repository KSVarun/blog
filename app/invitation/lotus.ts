import * as T from "three";
import type { Builder } from "./stage";

function petalGeometry() {
  const geo = new T.PlaneGeometry(1, 1, 16, 22);
  const vertices = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < vertices.count; i++) {
    const u = vertices.getX(i) * 2,
      v = vertices.getY(i) + 0.5;
    const w = Math.sin(Math.PI * v) ** 0.76;
    vertices.setXYZ(
      i,
      0.46 * w * u,
      1.36 * v,
      0.25 * w * (1 - u * u) - 0.15 * v * v
    );
    const tint = new T.Color(0xffbd72)
      .lerp(new T.Color(0xce285e), Math.sin(v * Math.PI) * 0.69)
      .lerp(new T.Color(0xffdef6), v ** 2);
    colors.push(tint.r, tint.g, tint.b);
  }
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export const lotus: Builder = (group) => {
  const flower = new T.Group();
  const water = new T.Group();
  group.add(flower, water);
  const geometry = petalGeometry();
  const material = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.65,
  });
  const petals = Array.from({ length: 30 }, (_, i) => {
    const layer = Math.floor(i / 10);
    const pivot = new T.Group();
    pivot.rotation.y = (i * Math.PI) / 5 + layer * 0.31;
    flower.add(pivot);
    const blade = new T.Mesh(geometry, material);
    blade.position.z = 0.06 + layer * 0.1;
    blade.scale.setScalar(0.75 + layer * 0.18);
    pivot.add(blade);
    return { blade, layer };
  });
  const pollen = new T.SphereGeometry(0.044, 8, 6);
  const yellow = new T.MeshBasicMaterial({ color: 0xffeca0 });
  for (let i = 0; i < 72; i++) {
    const bud = new T.Mesh(pollen, yellow);
    const r = Math.sqrt(i / 72) * 0.31;
    bud.position.set(
      Math.sin(i * 2.4) * r,
      0.42 - 0.4 * r,
      Math.cos(i * 2.4) * r
    );
    flower.add(bud);
  }
  const glow = new T.PointLight(0xff9d43, 2.4, 2.6);
  glow.position.y = 0.7;
  flower.add(glow);
  const ripples = Array.from({ length: 10 }, () => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.991, 1, 120),
      new T.MeshBasicMaterial({
        color: 0xa7f3eb,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    water.add(ring);
    return ring;
  });
  const motes = new T.BufferGeometry();
  const coords = new Float32Array(160 * 3);
  for (let i = 0; i < 160; i++) {
    coords.set(
      [
        Math.sin(i * 4.2) * (1 + (i % 9) * 0.22),
        (i % 17) * 0.09,
        Math.cos(i * 4.2) * (1 + (i % 9) * 0.22),
      ],
      i * 3
    );
  }
  motes.setAttribute("position", new T.BufferAttribute(coords, 3));
  const lights = new T.Points(
    motes,
    new T.PointsMaterial({ color: 0xffe096, size: 0.024 })
  );
  group.add(lights);
  return (t, p, x, y) => {
    const unfold = T.MathUtils.smoothstep(p, 0, 1);
    const lift = T.MathUtils.smoothstep(p, 1, 2);
    group.rotation.set(0.32 + lift * 0.75 - y * 0.2, x * 0.4, 0);
    group.position.y = -0.57 + 0.44 * unfold;
    flower.rotation.y = t * 0.23 + x * 0.7;
    flower.position.y = 0.035 * Math.sin(t * 2) + lift * 0.22;
    glow.intensity = 1.25 + unfold * 2 + Math.sin(t * 2) * 0.4;
    petals.forEach(({ blade, layer }, i) => {
      const bloom = T.MathUtils.smoothstep(p, 0.15 * (2 - layer), 1);
      blade.rotation.x =
        0.12 +
        (0.61 + layer * 0.38) * bloom +
        0.13 * lift +
        0.035 * Math.sin(t * 2 + i);
    });
    lights.rotation.y = -t * 0.11;
    lights.position.y = 0.18 * Math.sin(t) + lift * 0.49;
    ripples.forEach((ring, i) => {
      const phase = (t * 0.2 + i * 0.1 + lift * 0.35) % 1;
      ring.scale.setScalar(0.12 + phase * 3.4);
      ring.material.opacity = (1 - phase) ** 2 * (0.48 + 0.44 * lift);
    });
  };
};
