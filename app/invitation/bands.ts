import * as T from "three";

// Height of the fold, as a fraction of the half-width of the band.
function ridge(a: number) {
  return 0.67 * Math.sin(a) + 0.21 * Math.sin(2 * a);
}

function bandGeometry(radius: number, halfHeight: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  const slices = 160;
  for (let i = 0; i < slices; i++) {
    const a = (i * 2 * Math.PI) / slices;
    const fold = ridge(a);
    const profile: number[][] = [];
    // The two polished faces meet on a rolling diagonal. A narrow bevel on
    // each side of the crease catches a highlight without a hard black seam.
    function outer(v: number) {
      return radius - halfHeight * (0.235 * Math.abs(v - fold) + 0.05 * v * v);
    }
    for (const side of [-1, 1]) {
      const lip = outer(side);
      const bore = radius - 0.102;
      const section = [
        [bore, 0],
        [bore, 0.81],
        [bore + 0.003, 0.93],
        [bore + 0.011, 0.99],
        [lip - 0.009, 1],
        [lip - 0.002, 0.98],
        [outer(0.92 * side), 0.92],
      ];
      for (const u of [0.7, 0.45, 0.22, 0.07, 0.025]) {
        const v = fold + (0.92 * side - fold) * u;
        section.push([outer(v), v * side]);
      }
      if (side > 0) section.reverse();
      for (const [r, v] of section) profile.push([r, v * side]);
      if (side < 0)
        profile.push([radius - halfHeight * 0.05 * fold * fold, fold]);
    }
    profile.pop(); // the bore closes at the first point
    const stride = profile.length;
    profile.forEach(([r, v], j) => {
      positions.push(r * Math.sin(a), v * halfHeight, r * Math.cos(a));
      const k = (j + 1) % stride;
      const current = i * stride;
      const next = ((i + 1) % slices) * stride;
      indices.push(
        current + j,
        next + j,
        current + k,
        next + j,
        next + k,
        current + k
      );
    });
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Sample the sky and foliage in the artwork. Wrap the outer
// trees around the back of the reflection without repeating the moon.
function gardenMap(image: HTMLImageElement) {
  const map = document.createElement("canvas");
  map.width = 512;
  map.height = 256;
  const ctx = map.getContext("2d")!;
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  ctx.drawImage(image, 0, 0, 256, 256);
  ctx.translate(512, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(image, 0, 0, w * 0.22, h, 0, 0, 128, 256);
  ctx.drawImage(image, w * 0.78, 0, w * 0.22, h, 128, 0, 128, 256);
  // Keep the canopy from tinting the gold and stones green.
  ctx.globalCompositeOperation = "saturation";
  ctx.fillStyle = "rgba(128, 128, 128, 0.75)";
  ctx.fillRect(0, 0, 512, 256);
  const env = new T.CanvasTexture(map);
  env.colorSpace = T.SRGBColorSpace;
  env.mapping = T.EquirectangularReflectionMapping;
  return env;
}

export function createBands(
  group: T.Group,
  image: HTMLImageElement,
  daylight: boolean
) {
  const envMap = gardenMap(image);
  const light = new T.DirectionalLight(daylight ? 0xffedca : 0xdbeaff, 2.2);
  if (daylight) light.position.set(-1, 1, -0.5);
  else light.position.set(0, 0.3, -1);
  group.add(light);
  const gold = new T.MeshStandardMaterial({
    color: daylight ? 0xffc77c : 0xffce8f,
    metalness: 1,
    roughness: 0.16,
    envMap,
    envMapIntensity: daylight ? 1.65 : 2.4,
  });
  const diamond = new T.MeshStandardMaterial({
    color: 0xefedff,
    metalness: 0.98,
    roughness: 0.035,
    envMap,
    flatShading: true,
    envMapIntensity: 3.5,
  });
  const pair = new T.Group();
  const left = new T.Mesh(bandGeometry(0.892, 0.135), gold);
  const right = new T.Mesh(bandGeometry(0.795, 0.111), gold);
  // Opposite inclinations thread each band through the other. Rotate the
  // folds about local Y before tilting the bands so the link stays intact.
  left.position.x = -0.49;
  right.position.x = 0.59;
  left.rotation.set(-0.62, 0, -0.24, "ZXY");
  right.rotation.set(0.72, 0, 0.24, "ZXY");
  pair.add(left, right);
  group.add(pair);

  const count = 21;
  const gems = new T.InstancedMesh(
    new T.CylinderGeometry(0.015, 0.029, 0.014, 9),
    diamond,
    count
  );
  const bezels = new T.InstancedMesh(
    new T.TorusGeometry(0.029, 0.004, 6, 16),
    gold,
    count
  );
  const setting = new T.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i - (count - 1) / 2) * 0.084;
    const h = ridge(a);
    setting.position.set(0.79 * Math.sin(a), 0.111 * h, 0.79 * Math.cos(a));
    setting.rotation.set(0, a, 0);
    setting.updateMatrix();
    bezels.setMatrixAt(i, setting.matrix);
    setting.rotateX(Math.PI / 2);
    setting.rotateY(i * 1.7);
    setting.rotateZ(0.12 * Math.sin(i * 3.3));
    setting.translateY(0.008);
    setting.updateMatrix();
    gems.setMatrixAt(i, setting.matrix);
  }
  right.add(bezels, gems);

  // A moving pinpoint of light tracks the individual stones along the seam.
  const flare = document.createElement("canvas");
  flare.width = flare.height = 128;
  const lens = flare.getContext("2d")!;
  lens.translate(64, 64);
  const beam = lens.createRadialGradient(0, 0, 0, 0, 0, 62);
  beam.addColorStop(0, "white");
  beam.addColorStop(0.16, "#fff9cecd");
  beam.addColorStop(1, "#fff2c700");
  lens.fillStyle = beam;
  for (let i = 0; i < 2; i++) {
    lens.beginPath();
    lens.ellipse(0, 0, 62, 3, 0, 0, Math.PI * 2);
    lens.fill();
    lens.rotate(Math.PI / 2);
  }
  lens.scale(0.36, 0.36);
  lens.fillRect(-64, -64, 128, 128);
  const glintMap = new T.CanvasTexture(flare);
  const glint = new T.Sprite(
    new T.SpriteMaterial({
      map: glintMap,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    })
  );
  glint.renderOrder = 2;
  right.add(glint);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  falloff.addColorStop(0, daylight ? "#521a0b99" : "#0a235999");
  falloff.addColorStop(0.6, daylight ? "#65250f44" : "#162a6044");
  falloff.addColorStop(1, "#76290800");
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 128, 128);
  const shade = new T.CanvasTexture(canvas);
  const shadow = new T.MeshBasicMaterial({
    map: shade,
    opacity: 0.5,
    transparent: true,
    depthWrite: false,
  });
  const plane = new T.PlaneGeometry(1, 1);
  const pool = new T.Mesh(plane, shadow);
  pool.position.set(daylight ? 0.12 : 0, -0.8, 0);
  pool.scale.set(2.85, 0.18, 1);
  group.add(pool);
  return {
    update(time: number, x: number, y: number, progress: number) {
      pair.rotation.x =
        y * 0.085 + 0.018 * Math.sin(time * 0.66) + progress * 0.1;
      pair.rotation.z = -0.016 * x;
      left.rotation.y = 0.045 * Math.sin(time * 0.54) + x * 0.15;
      right.rotation.y = 0.045 * Math.sin(time * 0.54 + 0.5) + x * 0.15;
      pair.rotation.y = 0.065 * Math.sin(time * 0.52) + 0.12 * x;
      const phase = T.MathUtils.smoothstep(time % 4.8, 1.2, 2.9);
      const a = (phase - 0.5) * 1.39;
      glint.position.set(
        0.8 * Math.sin(a),
        0.111 * ridge(a),
        0.8 * Math.cos(a)
      );
      glint.material.rotation = 0.18 + 0.43 * phase;
      glint.scale.setScalar(0.38 * Math.sin(Math.PI * phase) ** 2);
    },
    dispose() {
      group.remove(pair, pool, light);
      light.dispose();
      glint.material.dispose();
      glintMap.dispose();
      for (const mesh of [left, right, gems, bezels]) mesh.geometry.dispose();
      gems.dispose();
      bezels.dispose();
      for (const asset of [envMap, gold, diamond, shade, shadow, plane])
        asset.dispose();
    },
  };
}
