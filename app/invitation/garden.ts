import * as T from "three";

export function createGarden(host: HTMLElement, images: HTMLImageElement[]) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 30);
  const distance = 1.5 / Math.tan(Math.PI / 8);
  const plane = new T.PlaneGeometry(2, 3);
  const layers = images.map((image, i) => {
    const map = new T.Texture(image);
    map.colorSpace = T.SRGBColorSpace;
    map.needsUpdate = true;
    const mesh = new T.Mesh(
      plane,
      new T.MeshBasicMaterial({ map, transparent: true })
    );
    mesh.renderOrder = i;
    scene.add(mesh);
    return mesh;
  });

  // Cup each petal along its midrib so its highlights turn with the breeze.
  const geometry = new T.SphereGeometry(1, 12, 8);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i);
    pos.setXYZ(
      i,
      x * (0.68 + 0.24 * y),
      y,
      pos.getZ(i) * 0.055 + x * x * 0.4 + y * y * 0.23
    );
  }
  geometry.computeVertexNormals();
  scene.add(new T.HemisphereLight(0xffebd9, 0x9e83f4, 1.9));
  const key = new T.DirectionalLight(0xffe1bb, 2.4);
  key.position.set(-2, 4, 3);
  scene.add(key);
  const petals = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial(),
    96
  );
  petals.renderOrder = 2;
  petals.material.transparent = true;
  petals.material.opacity = 0.9;
  petals.frustumCulled = false;
  scene.add(petals);
  const glow = document.createElement("canvas");
  glow.width = glow.height = 64;
  const ctx = glow.getContext("2d")!;
  const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  ["#fffde3", "#ffdd87", "#ff9b363d", "#ff992000"].forEach((c, i) =>
    light.addColorStop([0, 0.09, 0.3, 1][i], c)
  );
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 64, 64);
  const sparks = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(glow),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    185
  );
  sparks.frustumCulled = false;
  sparks.renderOrder = 3;
  scene.add(sparks, camera);
  let seed = 310;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items = Array.from({ length: petals.count + sparks.count }, (_, i) => {
    if (i < petals.count)
      petals.setColorAt(i, new T.Color([0xf981a9, 0xdba0ff, 0xffbbc4][i % 3]));
    return {
      x: random() - 0.5,
      y: random(),
      z: random(),
      speed: random(),
      phase: random() * 6.28,
    };
  });
  const dummy = new T.Object3D();
  let aspect: number;
  function resize() {
    const width = host.clientWidth;
    const height = host.clientHeight;
    camera.aspect = aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }
  resize();
  host.append(renderer.domElement);
  function draw(elapsed: number, pointer: number, tilt: number) {
    const progress = T.MathUtils.smoothstep(elapsed, 0.55, 3);
    host.style.setProperty("--angle", progress * 112 + "deg");
    host.classList.toggle("opened", progress === 1);
    const time = Math.max(0, elapsed - 0.8);
    const reveal = T.MathUtils.smootherstep(time, 0, 3.5);
    const lettering = T.MathUtils.smoothstep(time, 2.1, 3.9);
    const fit = Math.max(1, 2 / (3 * aspect));
    const zoom = 1 + (2.34 * fit - 1) * (1 - reveal);
    camera.position.set(0, -0.82 * (1 - reveal), (distance * fit) / zoom);
    layers[1].material.opacity = lettering;
    // Hand the final, scannable card back to the browser at native resolution.
    for (const layer of layers) layer.visible = lettering < 1;
    host.classList.toggle("settled", lettering === 1);
    const span = Math.max(2, 3 * aspect);
    items.forEach(({ x, y, z, speed, phase }, i) => {
      const petal = i < petals.count;
      const batch = petal ? petals : sparks;
      const index = petal ? i : i - petals.count;
      const t = time * (0.45 + speed) + phase;
      const depth = 0.12 + z * 1.34;
      const px = x * span * 1.3 + 0.12 * Math.sin(t) + pointer * depth * 0.13;
      const py =
        tilt * depth * 0.12 +
        (petal
          ? fit * (1.8 - 3.6 * ((y + time * (0.035 + 0.055 * speed)) % 1))
          : (y - 0.5) * 3.4 * fit + 0.09 * Math.sin(t));
      const scale = camera.position.z / (camera.position.z - depth);
      const moon = T.MathUtils.smoothstep(
        Math.hypot(px * scale, py * scale - 0.65),
        0.78,
        0.94
      );
      // Leave the printed map code and its quiet zone unobstructed.
      const qr = T.MathUtils.smoothstep(
        Math.max(
          Math.abs(px * scale - 0.7) - 0.23,
          Math.abs(py * scale + 1.16) - 0.26
        ),
        0,
        0.12
      );
      const clearance = Math.min(moon, qr);
      const size = petal
        ? 0.016 + 0.027 * z
        : 0.045 + 0.064 * (0.5 + 0.5 * Math.sin(3 * t));
      dummy.position.set(px, py, depth);
      dummy.rotation.set(petal ? t : 0, petal ? 2 * t : 0, t);
      dummy.scale.setScalar(size * (1 - lettering * (1 - clearance)));
      dummy.updateMatrix();
      batch.setMatrixAt(index, dummy.matrix);
    });
    sparks.instanceMatrix.needsUpdate = petals.instanceMatrix.needsUpdate =
      true;
    renderer.render(scene, camera);
  }
  function dispose() {
    for (const mesh of [...layers, petals, sparks]) {
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
      if (mesh instanceof T.InstancedMesh) mesh.dispose();
    }
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { draw, resize, dispose };
}
