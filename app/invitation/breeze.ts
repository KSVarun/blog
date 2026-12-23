import * as T from "three";
import type { Garden } from "./garden";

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
  [1165, 620, 1122, 673],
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
  if (tall) {
    return [
      [Part.Silk, 318, 1294, 82, 136, 0],
      [Part.Coat, 475, garden === "blue" ? 1213 : 1250, 70, 76, 0],
      ...portrait.map(leaf),
    ];
  }
  // Only the wide print has open water. Keep ripples inside the banks,
  // clear of the lilies and butterflies in each of the three scenes.
  const water =
    garden === "day"
      ? [
          [194, 727, 117, 27],
          [218, 764, 64, 15],
          [288, 669, 62, 17],
          [1520, 732, 108, 26],
          [1490, 768, 70, 15],
          [1402, 670, 59, 17],
        ]
      : [
          [115, 720, 65, 14],
          [229, 765, 64, 15],
          [341, 714, 43, 10],
          [1375, 716, 66, 17],
          [1494, 775, 39, 14],
          [1576, 716, 74, 13],
        ];
  return [
    [Part.Silk, 752, 825, 63, 103, 0],
    [Part.Coat, 872, 776, 52, 56, 0],
    ...landscape.map(leaf),
    ...water.map(([x, y, rx, ry]): Region => [Part.Water, x, y, rx, ry, 0]),
  ];
}

const vertexShader = /* glsl */ `
  uniform vec2 size;
  uniform float time, gust, lag;
  attribute vec4 bounds;
  attribute vec3 joint;
  varying vec2 sampleUV;
  varying float shade, edge, glint;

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
    glint = 0.;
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
    } else {
      // Two slow crossing waves. Shift only the reflection, by less than
      // one source pixel, and catch a trace of light at the crests.
      vec2 p = center + rest;
      float a = p.y*.84 + p.x*.042 + time*1.28;
      float b = p.y*1.33 - p.x*.065 - time*.83;
      float slope = .58*sin(a) + .42*cos(b);
      float fade = 1.-smoothstep(.32,.94,r);
      sampleUV.y += slope*.82*fade/size.y;
      glint = .095*fade*smoothstep(.32,1.,slope);
    }
    vec2 pixel = center + axis * mix(rest,local.xy,pin);
    shade = mix(1.,shade,pin);
    gl_Position = vec4(pixel/size*vec2(2.,-2.) + vec2(-1.,1.),0.,1.);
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
      varying vec2 sampleUV;
      varying float shade, edge, glint;
      void main() {
        gl_FragColor = vec4(texture2D(art, sampleUV).rgb * shade + glint, edge);
      }
    `,
  });
  const plane = new T.PlaneGeometry(2, 2, 24, 28);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const camera = new T.Camera();

  function fit() {
    const { naturalWidth: w, naturalHeight: h } = image;
    const parts = regions(garden, h > w);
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
    // A picture source change can also change the texture dimensions.
    // WebGL storage cannot be resized in place.
    uniforms.art.value?.dispose();
    const texture = new T.Texture(image);
    texture.generateMipmaps = false;
    texture.minFilter = T.LinearFilter;
    texture.needsUpdate = true;
    uniforms.art.value = texture;
    canvas.dataset.crop = h > w ? "portrait" : "wide";
    renderer.setSize(w, h, false);
  }
  fit();
  image.addEventListener("load", fit);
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
      uniforms.time.value = time;
      renderer.render(mesh, camera);
    },
    dispose() {
      image.removeEventListener("load", fit);
      geometry.dispose();
      plane.dispose();
      uniforms.art.value?.dispose();
      material.dispose();
      renderer.dispose();
      canvas.width = 0;
    },
  };
}
