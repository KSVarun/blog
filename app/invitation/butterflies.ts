import * as T from "three";

// Each butterfly visits a separate flower bed. Paths stay clear of the
// lettering, the temple steps and the peacocks' heads in either crop.
type Flight = [x: number, y: number, reach: number, rise: number, span: number];
const portrait: Flight[] = [
  [145, 1040, 65, 58, 68],
  [706, 942, 49, 62, 57],
  [603, 1317, 37, 52, 57],
];
const landscape: Flight[] = [
  [293, 656, 92, 44, 46],
  [598, 589, 46, 52, 47],
  [1084, 603, 44, 44, 48],
  [1400, 695, 80, 36, 43],
];

// Paint one wing membrane, shared and mirrored about each thorax.
function wingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 168;
  const ctx = canvas.getContext("2d")!;
  const silk = ctx.createLinearGradient(8, 55, 104, 109);
  silk.addColorStop(0, "#ffdb59");
  silk.addColorStop(0.46, "#ff8615");
  silk.addColorStop(1, "#f24b08");
  ctx.fillStyle = silk;
  ctx.strokeStyle = "#24131a";
  ctx.lineJoin = "round";
  for (const path of [
    "M3 81 Q62 51 90 97 C107 127 87 156 59 157 Q16 165 3 90 Z",
    "M3 70 C22 44 111 -9 120 14 Q123 45 88 91 Q66 105 3 84 Z",
  ]) {
    const lobe = new Path2D(path);
    ctx.fill(lobe);
    ctx.lineWidth = 11;
    ctx.stroke(lobe);
  }
  ctx.lineWidth = 3;
  ctx.stroke(
    new Path2D(
      "M2 64 Q8 39 23 32 M4 81 Q46 71 63 36 L81 33 L90 18 M49 59 L99 69 M52 57 L109 46 M4 81 Q46 73 84 94 M5 87 Q45 106 95 119 M30 99 L69 154 M26 95 L33 150"
    )
  );
  ctx.fillStyle = "#fff5c1";
  for (const [x, y] of [
    [116, 18],
    [115, 34],
    [109, 50],
    [101, 66],
    [91, 81],
    [96, 112],
    [94, 129],
    [85, 144],
    [69, 155],
    [48, 157],
    [28, 148],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function createButterflies() {
  const group = new T.Group();
  group.position.set(-1, 1, 0);
  const map = wingTexture();
  const wing = new T.PlaneGeometry(1, 1.31, 8, 4).translate(0.5, 0, 0);
  const points = wing.attributes.position;
  for (let i = 0; i < points.count; i++) {
    points.setZ(i, 0.085 * Math.sin(Math.PI * points.getX(i)));
  }
  const amber = new T.MeshBasicMaterial({
    map,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthTest: false,
    depthWrite: false,
  });
  const body = new T.SphereGeometry(1, 8, 6).scale(0.062, 0.39, 0.065);
  const black = new T.MeshBasicMaterial({
    color: 0x26121a,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const insects = landscape.map(() => {
    const pivot = new T.Group();
    // Draw the entire insect after the transparent river and leaf meshes.
    pivot.renderOrder = 1;
    const left = new T.Mesh(wing, amber);
    left.scale.x = -1;
    const right = new T.Mesh(wing, amber);
    const thorax = new T.Mesh(body, black);
    thorax.renderOrder = 2;
    pivot.add(left, right, thorax);
    return { pivot, left, right };
  });
  let paths = landscape;
  return {
    group,
    fit(width: number, height: number) {
      group.scale.set(2 / width, 2 / height, 1 / 100);
      paths = height > width ? portrait : landscape;
      group.clear();
      paths.forEach(([, , , , span], i) => {
        const { pivot } = insects[i];
        pivot.scale.setScalar(span / 2);
        group.add(pivot);
      });
    },
    draw(time: number) {
      paths.forEach(([x, y, reach, rise], i) => {
        const { pivot, left, right } = insects[i];
        const t = time * (0.86 + i * 0.075) + 2.27 * i;
        const beat = (19.2 + i * 1.76) * time + 2.5 * Math.sin(1.7 * t) + 3 * i;
        const turn = Math.cos(t) + 0.34 * Math.cos(2.32 * t);
        const lift = 0.68 * Math.sin(1.54 * t) + 0.29 * Math.cos(3.31 * t);
        pivot.position.set(
          x + reach * (0.78 * Math.sin(t) + 0.15 * Math.sin(2.32 * t)),
          -y + rise * lift + 1.7 * Math.cos(beat),
          0
        );
        // Bank through turns and interleave flapping with short glides.
        pivot.rotation.set(
          0.58 + 0.19 * lift,
          0.28 * turn,
          -0.74 * turn,
          "ZXY"
        );
        const flutter = T.MathUtils.smoothstep(
          Math.sin(t * 2.16),
          -0.98,
          -0.35
        );
        const angle = 0.23 + flutter * (0.48 + 0.62 * Math.sin(beat));
        left.rotation.y = angle;
        right.rotation.y = -angle;
      });
    },
    dispose() {
      map.dispose();
      wing.dispose();
      body.dispose();
      amber.dispose();
      black.dispose();
    },
  };
}
