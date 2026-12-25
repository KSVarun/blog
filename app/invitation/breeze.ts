import * as T from "three";
import { createButterflies } from "./butterflies";
import type { Garden } from "./garden";
import { foregroundDepth, riverMask, riverShader, waterline } from "./river";

const enum Part {
  Silk,
  Coat,
  Leaf,
  Water,
}
type Region = [
  kind: Part,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number
];

// Each segment follows one blade, from the end of its stem to the tip.
// The narrow moving portion stops well short of the supporting branch.
type Blade = [number, number, number, number];
const portrait: Blade[] = [
  [321, 286, 323, 340],
  [375, 257, 377, 307],
  [406, 278, 409, 327],
  [568, 282, 541, 329],
  [586, 283, 591, 336],
  [705, 352, 688, 408],
  [83, 517, 111, 581],
  [692, 496, 646, 542],
  [716, 493, 693, 544],
];
const landscape: Blade[] = [
  [44, 95, 68, 176],
  [199, 39, 217, 121],
  [422, 12, 431, 87],
  [452, 319, 463, 391],
  [562, 246, 594, 291],
  [1215, 319, 1222, 376],
  [1277, 109, 1275, 170],
  [1489, 81, 1456, 142],
  [1072, 223, 1049, 263],
  [1165, 620, 1128, 665],
];

function leaf([x, y, tipX, tipY]: Blade): Region {
  const dx = tipX - x,
    dy = tipY - y;
  const length = Math.hypot(dx, dy);
  return [
    Part.Leaf,
    x + dx * 0.69,
    y + dy * 0.69,
    length * 0.36,
    length * 0.58,
    Math.atan2(-dx, dy),
  ];
}

function regions(garden: Garden, tall: boolean): Region[] {
  // Keep the whole animated patch inside the back panel, clear of both hands
  // and the trousers. The pavilion print has a higher hem in portrait.
  if (tall) {
    return [
      [Part.Silk, 318, 1294, 82, 136, 0],
      [Part.Coat, 460, garden === "blue" ? 1205 : 1233, 33, 41, 0],
      ...portrait.map(leaf),
      [Part.Water, 420, waterline.tall + 215, 250, 215, 0],
    ];
  }
  return [
    [Part.Silk, 752, 825, 63, 103, 0],
    [Part.Coat, 868, 772, 27, 31, 0],
    ...landscape.map(leaf),
    [Part.Water, 220, waterline.wide + 96, 220, 96, 0],
    [Part.Water, 1452, waterline.wide + 96, 220, 96, 0],
  ];
}

const vertexShader = /* glsl */ `
  uniform vec2 size;
  uniform float time, gust, lag, frameHeight;
  attribute vec4 bounds;
  attribute vec3 joint;
  varying vec2 sampleUV;
  varying float shade, edge, isWater;

  mat2 turn(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c,s,-s,c);
  }
  void main() {
    vec2 q = position.xy;
    vec2 halfSize = bounds.zw;
    vec2 center = bounds.xy;
    float part = joint.x, phase = joint.z;
    mat2 axis = turn(joint.y);
    isWater = part == ${Part.Water}. ? 1. : 0.;
    float r = length(q);
    edge = 1. - smoothstep(.85,.99,r);
    float pin = 1. - smoothstep(.43,.91,r);
    vec2 rest = q * halfSize;
    sampleUV = vec2(0.,1.) + (center + axis * rest) * vec2(1.,-1.) / size;
    vec3 local = vec3(rest, halfSize.x * .3 * max(0., 1. - r*r));
    shade = 1.;

    if (part <= ${Part.Coat}.) {
      bool sari = part == ${Part.Silk}.;
      float drop = smoothstep(-.84,.43,q.y);
      float wave = time * 3.6 - 3.*q.y + phase;
      float fold = 10.*q.x + (sari ? 5. : 1.)*q.y;
      float wind = mix(gust,lag,drop) + .13*sin(wave);
      // Silk hangs from the left shoulder. The heavier coat moves less.
      // Folds roll in depth, lifting the free edge as the wind strengthens.
      float flex = drop * (sari ? 1. : .66);
      local.z += halfSize.x*.15*sin(fold + wind);
      local.yz = turn(.28*wind*flex) * local.yz;
      local.x += halfSize.x*flex*(wind*.175 + .035*sin(wave+fold*.28));
      local.y -= flex*wind*wind*3.;
      shade += flex*.14*(cos(fold+wind)-cos(fold));
    } else if (part == ${Part.Leaf}.) {
      // Turn the blade about its own stem, with a small twist near the tip.
      float freeEnd = smoothstep(-.72,.5,q.y);
      float sway = mix(gust,lag,freeEnd) + .28*sin(time*1.58+phase);
      float tilt = .052*sway*freeEnd;
      local.y += halfSize.y*1.19;
      local.xy = turn(tilt)*local.xy;
      local.xz = turn(tilt*1.7)*local.xz;
      local.y -= halfSize.y*1.19;
      shade += tilt*.72;
    }
    vec2 pixel = center + axis * mix(rest,local.xy,pin);
    // Keep the exposed stone below the portrait sari completely still.
    if (part == ${Part.Silk}. && size.y > size.x) {
      edge *= 1. - smoothstep(1396.,1405.,pixel.y);
    }
    shade = mix(1.,shade,pin);
    gl_Position = vec4(pixel/vec2(size.x,frameHeight)*vec2(2.,-2.) + vec2(-1.,1.),0.,1.);
  }
`;

export function createBreeze(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  garden: Garden
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    powerPreference: "low-power",
  });
  const uniforms = {
    shore: { value: null as T.Texture | null },
    day: { value: garden === "day" },
    frameHeight: { value: 0 },
    art: { value: null as T.Texture | null },
    size: { value: new T.Vector2() },
    time: { value: 0 },
    gust: { value: 0 },
    lag: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    transparent: true,
    depthTest: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    fragmentShader: `
      uniform sampler2D art;
      ${riverShader}
      varying vec2 sampleUV;
      varying float shade, edge, isWater;
      void main() {
        if (isWater > .5) gl_FragColor = river();
        else gl_FragColor = vec4(texture2D(art, sampleUV).rgb * shade, edge);
      }
    `,
  });
  const plane = new T.PlaneGeometry(2, 2, 24, 28);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new T.Scene();
  scene.add(mesh);
  const butterflies = garden === "day" ? createButterflies() : undefined;
  if (butterflies) scene.add(butterflies.group);
  const camera = new T.Camera();
  const narrow = matchMedia("(max-aspect-ratio: 6/5)");

  let lamps: HTMLElement[] = [];
  function resetLamps() {
    for (const lamp of lamps) {
      lamp.style.removeProperty("--lean");
      lamp.style.removeProperty("--flicker");
    }
  }

  function fit() {
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h) return;
    const parts = regions(garden, h > w);
    const extra = w > h && narrow.matches ? foregroundDepth : 0;
    if (extra) {
      // Overlap the last 20px so the bank can follow the plants at the edges.
      const radius = (extra + 20) / 2;
      parts.push([Part.Water, w / 2, h + extra - radius, w / 2, radius, 0]);
    }
    const bounds = parts.flatMap(([, x, y, rx, ry]) => [x, y, rx, ry]);
    const joints = parts.flatMap(([kind, , , , , angle], i) => [
      kind,
      angle,
      7.27 + i * 1.73, // Keep the original timing of the two garments.
    ]);
    geometry.dispose();
    geometry.setAttribute(
      "bounds",
      new T.InstancedBufferAttribute(new Float32Array(bounds), 4)
    );
    geometry.setAttribute(
      "joint",
      new T.InstancedBufferAttribute(new Float32Array(joints), 3)
    );
    geometry.instanceCount = parts.length;
    uniforms.size.value.set(w, h);
    uniforms.frameHeight.value = h + extra;
    butterflies?.fit(w, h + extra);
    // A picture source change can also change the texture dimensions.
    // WebGL storage cannot be resized in place.
    uniforms.art.value?.dispose();
    uniforms.shore.value?.dispose();
    uniforms.shore.value = riverMask(garden, h > w);
    const texture = new T.Texture(image);
    texture.generateMipmaps = false;
    texture.minFilter = T.LinearFilter;
    texture.needsUpdate = true;
    uniforms.art.value = texture;
    canvas.dataset.crop = h > w ? "portrait" : "wide";
    resetLamps();
    lamps = Array.from(
      canvas.parentElement!.querySelectorAll<HTMLElement>(
        `.step-lamps[data-crop="${canvas.dataset.crop}"] .tread:not([data-below-water]) .diya`
      )
    );
    canvas.toggleAttribute("data-foreground", extra > 0);
    renderer.setSize(w, h + extra, false);
  }
  fit();
  image.addEventListener("load", fit);
  narrow.addEventListener("change", fit);
  let last = -1,
    next = 0,
    target = 0,
    speed = 0;
  return {
    draw(time: number) {
      if (time - last < 1 / 30 - 0.001) return;
      const dt = Math.min(0.08, time - last);
      last = time;
      if (time >= next) {
        target = Math.random() * 1.9 - 0.95;
        next = time + 1.1 + Math.random() * 2.2;
      }
      // Damped wind response. The hems and leaf tips trail the gust.
      speed += (18 * (target - uniforms.gust.value) - 6 * speed) * dt;
      uniforms.gust.value += speed * dt;
      uniforms.lag.value += (uniforms.gust.value - uniforms.lag.value) * dt * 4;
      // The wick responds to the gust before the fabric catches up. Small
      // variations in the flame tips keep adjacent lamps from moving in unison.
      lamps.forEach((lamp, i) => {
        const phase = i * 2.4;
        const ripple = Math.sin(time * 4.7 + phase);
        const flicker = 0.65 * Math.sin(time * 9 + phase * 1.7) + 0.35 * ripple;
        const lean = uniforms.gust.value + 0.14 * ripple + 0.08 * flicker;
        lamp.style.setProperty("--lean", lean.toFixed(3));
        lamp.style.setProperty("--flicker", flicker.toFixed(3));
      });
      uniforms.time.value = time;
      butterflies?.draw(time);
      renderer.render(scene, camera);
    },
    dispose() {
      resetLamps();
      image.removeEventListener("load", fit);
      narrow.removeEventListener("change", fit);
      canvas.removeAttribute("data-foreground");
      canvas.removeAttribute("data-crop");
      geometry.dispose();
      plane.dispose();
      uniforms.art.value?.dispose();
      uniforms.shore.value?.dispose();
      butterflies?.dispose();
      material.dispose();
      renderer.dispose();
      canvas.width = 0;
    },
  };
}
