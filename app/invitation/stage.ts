import * as T from "three";
import { createBands } from "./bands";

// The rings have their own small, transparent viewport over the sky.
export function createStage(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  daylight: boolean
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(24, 1, 0.1, 20);
  camera.position.z = 8;
  const group = new T.Group();
  scene.add(group);
  const bands = createBands(group, image, daylight);
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov =
      (2 * Math.atan(2.03 / (camera.position.z * camera.aspect)) * 180) /
      Math.PI;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2.5));
    renderer.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    draw(t: number, x: number, y: number, progress: number) {
      bands.update(t, x, y, progress);
      renderer.render(scene, camera);
    },
    dispose() {
      observer.disconnect();
      bands.dispose();
      renderer.dispose();
    },
  };
}
