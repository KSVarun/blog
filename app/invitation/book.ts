import * as T from "three";
import type { Builder } from "./stage";

function page(lines: string[], cover = false, image?: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 960;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = cover ? "#233e34" : "#fff3cf";
  ctx.fillRect(0, 0, 640, 960);
  if (image) ctx.drawImage(image, 0, 0, 640, 960);
  const ink = cover ? "#f8d494" : "#744323";
  if (!image) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 22, 596, 916);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(32, 32, 576, 896);
    for (const [x, y] of [
      [74, 74],
      [566, 74],
      [74, 886],
      [566, 886],
      [320, 200],
      [320, 760],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      if (x === 320) ctx.scale(1.85, 1.85);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath();
        ctx.ellipse(0, 17, 6, 21, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.textAlign = "center";
  ctx.fillStyle = ink;
  lines.forEach((line, i) => {
    ctx.font = i === 1 ? "italic 76px Georgia, serif" : "49px Georgia, serif";
    ctx.fillText(line, 320, (image ? 215 : 365) + i * 116, 525);
  });
  const shade = ctx.createLinearGradient(0, 0, 640, 0);
  shade.addColorStop(0, "#250f114d");
  shade.addColorStop(0.09, "#250f1100");
  shade.addColorStop(0.91, "#250f1100");
  shade.addColorStop(1, "#250f1126");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 640, 960);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map });
}

export const book: Builder = (group, image) => {
  const binding = new T.Group();
  group.add(binding);
  const block = new T.Mesh(
    new T.BoxGeometry(1.68, 2.52, 0.14),
    new T.MeshStandardMaterial({ color: 0xf7d8a0 })
  );
  block.position.set(0.84, 0, -0.09);
  binding.add(block);
  const base = new T.Mesh(
    new T.PlaneGeometry(1.68, 2.52),
    page(["15 · 02 · 2027", "12 noon", "Vismay Party Hall"], false, image)
  );
  base.position.set(0.84, 0, 0);
  binding.add(base);
  const leaves = [
    [
      page(["THE ENGAGEMENT", "V  &  S", "15 · 02 · 2027"], true),
      page(["ವರುಣ್", "&", "ಸುಷ್ಮಾ"]),
    ],
    [page([], false, image), page(["JOIN US IN", "Bengaluru", "Vijayanagar"])],
  ].map(([front, back], i) => {
    const pivot = new T.Group();
    pivot.position.z = 0.035 - i * 0.018;
    binding.add(pivot);
    const sheets = [front, back].map((material, side) => {
      const mesh = new T.Mesh(new T.PlaneGeometry(1.68, 2.52, 36, 1), material);
      mesh.rotation.y = side * Math.PI;
      mesh.position.x = 0.84;
      pivot.add(mesh);
      return mesh;
    });
    return { pivot, sheets };
  });
  return (t, p, x, y) => {
    binding.position.x = -0.84 * (1 - T.MathUtils.smoothstep(p, 0, 1));
    group.scale.setScalar(1.34 - 0.34 * T.MathUtils.smoothstep(p, 0, 1));
    group.rotation.set(
      -0.1 - 0.09 * y,
      0.2 * x + 0.075 * Math.sin(t * 0.7),
      -0.025 + 0.035 * Math.sin(t * 0.6)
    );
    leaves.forEach(({ pivot, sheets }, i) => {
      const turn = T.MathUtils.smoothstep(p, i, i + 1);
      pivot.rotation.y = -Math.PI * turn;
      pivot.position.z = 0.035 - i * 0.018 * (1 - 2 * turn);
      // Lift the middle of the sheet and keep its spine fixed as the leaf turns.
      sheets.forEach((sheet, side) => {
        const vertices = sheet.geometry.attributes.position;
        for (let j = 0; j < vertices.count; j++) {
          const u = (j % 37) / 36;
          const curl =
            0.27 * i * Math.sin(Math.PI * u) * Math.sin(Math.PI * turn);
          vertices.setZ(j, (side ? -1 : 1) * curl + 0.002);
        }
        vertices.needsUpdate = true;
      });
    });
  };
};
