import * as T from "three";
import type { Builder } from "./stage";

export const stars: Builder = (group) => {
  const count = 4000;
  const geo = new T.BufferGeometry();
  const xyz = new Float32Array(count * 3);
  const orbit = new Float32Array(count * 3);
  const heart = new Float32Array(count * 3);
  const moon = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996323,
      radius = Math.sqrt(i / count);
    const side = i % 2 === 0 ? -1 : 1;
    const theta = a + radius * 5;
    orbit.set(
      [
        0.73 * side + Math.cos(theta) * radius * 0.92,
        Math.sin(theta) * radius * 0.9,
        Math.sin(i * 73) * 0.3,
      ],
      i * 3
    );
    const size = 0.072 + 0.018 * Math.sin(i * 14);
    heart.set(
      [
        16 * Math.sin(a) ** 3 * size,
        (13 * Math.cos(a) -
          5 * Math.cos(2 * a) -
          2 * Math.cos(3 * a) -
          Math.cos(4 * a)) *
          size +
          0.2,
        0.23 * Math.cos(i * 13),
      ],
      i * 3
    );
    const v = (2 * i) / count - 1;
    moon.set(
      [
        1.2 * Math.sqrt(1 - v * v) * Math.cos(a),
        v * 1.2,
        1.2 * Math.sqrt(1 - v * v) * Math.sin(a),
      ],
      i * 3
    );
    const color = new T.Color(side === 1 ? 0x85ecff : 0xffbc84);
    if (i % 3 === 0) color.set(0xffffff);
    colors.set(color.toArray(), i * 3);
  }
  geo.setAttribute("position", new T.BufferAttribute(xyz, 3));
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  const cluster = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 0.019,
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
  );
  cluster.frustumCulled = false;
  group.add(cluster);
  const ellipses = [-1, 1].map((side) => {
    const band = new T.Mesh(
      new T.TorusGeometry(1.65, 0.003, 4, 160),
      new T.MeshBasicMaterial({
        color: side === 1 ? 0x84dfff : 0xffb88a,
        transparent: true,
        opacity: 0.62,
      })
    );
    band.rotation.x = 1.26;
    band.rotation.y = 0.26 * side;
    const star = new T.Mesh(
      new T.SphereGeometry(0.044),
      new T.MeshBasicMaterial({ color: 0xffffdf })
    );
    band.add(star);
    group.add(band);
    return { band, star, side };
  });
  return (t, p, x, y) => {
    const join = T.MathUtils.smoothstep(p, 0, 1);
    const sphere = T.MathUtils.smoothstep(p, 1, 2);
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const angle = t * (i % 2 === 0 ? 1 : -1) * 0.55;
      const center = i % 2 === 0 ? -0.73 : 0.73;
      const a = orbit[k] - center,
        b = orbit[k + 1];
      const u = a * Math.cos(angle) - b * Math.sin(angle) + center;
      const v = a * Math.sin(angle) + b * Math.cos(angle);
      const pulse = 1 + 0.03 * Math.sin(t * 3);
      for (let j = 0; j < 3; j++) {
        const source = j === 0 ? u : j === 1 ? v : orbit[k + 2];
        xyz[k + j] = T.MathUtils.lerp(
          T.MathUtils.lerp(source, heart[k + j] * pulse, join),
          moon[k + j],
          sphere
        );
      }
    }
    geo.attributes.position.needsUpdate = true;
    group.rotation.set(
      -0.16 * y + 0.12 * Math.sin(t),
      0.46 * x + 0.23 * Math.sin(t * 0.45),
      0
    );
    cluster.rotation.y = sphere * t * 0.22;
    ellipses.forEach(({ star, band, side }) => {
      const a = t * 0.87 * side;
      star.position.set(1.65 * Math.cos(a), 1.65 * Math.sin(a), 0);
      band.rotation.z = t * 0.15;
      band.rotation.x = 1.15 + 0.3 * Math.cos(t * 0.45) * side;
    });
  };
};
