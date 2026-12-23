import * as T from "three";
import type { Story } from "./chapters";
import { rings } from "./rings";
import { lotus } from "./lotus";
import { stars } from "./stars";
import { book } from "./book";

export type Update = (
  time: number,
  chapter: number,
  x: number,
  y: number
) => void;
export type Builder = (group: T.Group, image: HTMLImageElement) => Update;

export function createStory(
  host: HTMLElement,
  image: HTMLImageElement,
  story: Story
) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  const camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
  const scene = new T.Scene();
  const group = new T.Group();
  scene.add(group, new T.HemisphereLight(0xfff1eb, 0xb0a2df, 1.7));
  const lamp = new T.DirectionalLight(0xffead1, 2.3);
  lamp.position.set(3, 5, 4);
  scene.add(lamp);
  const rim = new T.DirectionalLight(0xffc88a, 3);
  rim.position.set(-5, 1, -3);
  scene.add(rim);
  const build: Builder = { rings, lotus, stars, book }[story];
  const update = build(group, image);
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.z = Math.max(7.8, 5.95 / camera.aspect);
    renderer.setSize(w, h);
  }
  resize();
  host.append(renderer.domElement);
  let position = 0,
    previous = 0;
  function draw(time: number, x: number, y: number, chapter: number) {
    if (time < previous) position = 0;
    const dt = Math.min(0.1, Math.max(0, time - previous));
    previous = time;
    position = T.MathUtils.damp(
      position,
      chapter,
      Number.isInteger(chapter) ? 4.5 : 12,
      dt
    );
    update(time, position, x, y);
    renderer.render(scene, camera);
  }
  function dispose() {
    const resources = new Set<T.Material | T.BufferGeometry | T.Texture>();
    scene.traverse((obj) => {
      if (
        obj instanceof T.Mesh ||
        obj instanceof T.Points ||
        obj instanceof T.Line ||
        obj instanceof T.Sprite
      ) {
        resources.add(obj.geometry);
        for (const material of [obj.material].flat()) {
          resources.add(material);
          for (const value of Object.values(material))
            if (value instanceof T.Texture) resources.add(value);
        }
      }
    });
    resources.forEach((item) => item.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { draw, resize, dispose };
}
