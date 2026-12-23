import * as T from "three";
import type { Garden } from "./garden";

// Source-pixel landmarks in the six prints. Head centers include the beak.
// The temple and pavilion scenes have different neck lengths and garment positions.
type Heads = [number, number, number, number];
const heads: Record<Garden, { sparrows: Heads; peacocks: Heads }[]> = {
  day: [
    { sparrows: [602, 70, 1173, 151], peacocks: [618, 677, 1044, 679] },
    { sparrows: [145, 275, 732, 448], peacocks: [202, 1204, 636, 1213] },
  ],
  night: [
    { sparrows: [596, 71, 1100, 183], peacocks: [676, 687, 997, 684] },
    { sparrows: [140, 291, 747, 443], peacocks: [214, 1165, 609, 1194] },
  ],
  blue: [
    { sparrows: [603, 45, 1090, 179], peacocks: [656, 629, 1016, 633] },
    { sparrows: [139, 280, 736, 440], peacocks: [230, 1040, 612, 1047] },
  ],
};

const enum Part {
  Sparrow,
  Peacock,
  Silk,
  Coat,
  Branch,
  Blossom,
}
// Each relief has a center, half-extents, and a hinge direction. Only the
// articulated regions are drawn. The rest of the print stays on the page.
type Region = [Part, number, number, number, number, number];
function regions(garden: Garden, tall: boolean): Region[] {
  const { sparrows: s, peacocks: p } = heads[garden][Number(tall)];
  const large = garden === "blue";
  const scale = tall ? 1.24 : 1;
  const neck = (large ? 1.25 : 1) * scale;
  const parts: Region[] = [];
  for (const i of [0, 2]) {
    const side = i === 0 ? 1 : -1;
    parts.push(
      [
        Part.Sparrow,
        s[i] - side * 11,
        s[i + 1] + 5,
        52 * scale,
        39 * scale,
        side,
      ],
      [Part.Peacock, p[i], p[i + 1] + 10, 47 * neck, 62 * neck, side]
    );
  }
  if (tall) {
    parts.push(
      [Part.Silk, 318, 1294, 82, 136, -1],
      [Part.Coat, 475, large ? 1213 : 1250, 70, 76, 1]
    );
  } else {
    parts.push(
      [Part.Silk, 752, 825, 63, 103, -1],
      [Part.Coat, 872, 776, 52, 56, 1]
    );
  }

  // The hanging racemes bend from the stem. Leaf clusters on the borders
  // reach up from below and respond a little later than the overhead boughs.
  const flowers = tall
    ? [
        [122, 441],
        [755, 580],
        [103, 101],
        [624, 84],
        [392, 93],
        [72, 747],
        [716, 876],
      ]
    : [
        [81, 324],
        [168, 262],
        [270, 192],
        [410, 406],
        [598, 201],
        [1084, 299],
        [1193, 462],
        [1363, 218],
        [1460, 248],
        [1575, 307],
      ];
  for (const [x, y] of flowers) parts.push([Part.Blossom, x, y, 58, 96, 1]);

  const leaves = tall
    ? [
        [56, 173],
        [290, 228],
        [510, 229],
        [708, 193],
        [793, 353],
        [135, 898],
        [721, 965],
        [59, 1061],
        [781, 1090],
        [738, 1294],
        [105, 1480],
        [771, 1545],
        [117, 1744],
        [720, 1730],
      ]
    : [
        [83, 70],
        [270, 70],
        [444, 68],
        [729, 46],
        [943, 44],
        [1162, 70],
        [1400, 76],
        [1588, 94],
        [477, 321],
        [1205, 337],
        [496, 586],
        [1140, 579],
        [90, 807],
        [1512, 810],
        [539, 872],
        [1120, 863],
        [300, 607],
        [1389, 617],
      ];
  for (const [x, y] of leaves)
    parts.push([Part.Branch, x, y, 110, 96, y < 385 ? 1 : -1]);
  return parts;
}

const vertexShader = /* glsl */ `
  uniform vec2 size;
  uniform float time, gust, lag;
  attribute vec4 bounds;
  attribute vec3 joint;
  varying vec2 sampleUV;
  varying float shade, edge;

  mat2 turn(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c,s,-s,c);
  }
  // A glance has a quick attack, a pause and a slower release.
  float glance(float t) {
    return smoothstep(0.,.28,t) * (1. - smoothstep(.48,1.18,t));
  }
  void main() {
    vec2 q = position.xy;
    vec2 halfSize = bounds.zw;
    vec2 center = bounds.xy;
    float part = joint.x, side = joint.y, phase = joint.z;
    float r = length(q);
    edge = 1. - smoothstep(.85,.99,r);
    float pin = 1. - smoothstep(.43,.91,r);
    vec2 rest = q * halfSize;
    sampleUV = vec2(0.,1.) + (center + rest) * vec2(1.,-1.) / size;
    vec3 local = vec3(rest, halfSize.x * .3 * max(0., 1. - r*r));
    shade = 1.;

    if (part <= ${Part.Peacock}.) {
      bool peacock = part == ${Part.Peacock}.;
      float speed = peacock ? .72 : 1.4;
      float cycle = speed*time + phase;
      float t = mod(cycle, 5.9 + .43*side);
      float look = glance(t) - .65*glance(t-2.3);
      if (!peacock) look += .55 * glance((t-1.)*2.2);
      // Yaw and nod about the upper neck, with feet and wing roots at rest.
      float root = peacock ? .67 : .49;
      float bend = 1. - smoothstep(.07,root,q.y);
      vec3 pivot = vec3(0., root*halfSize.y, 0.);
      local -= pivot;
      local.xz = turn(side*bend*(.36*look + .085*sin(cycle*3.))) * local.xz;
      local.xy = turn(side*bend*((peacock ? .16 : .28)*look + .026*sin(cycle*4.))) * local.xy;
      local += pivot;
      // The flexible crest follows the turn with a short delay.
      if (peacock) local.x += (1.-smoothstep(-.62,-.24,q.y)) * (2.*sin(5.*time + phase) + 2.*lag);
      shade += .07 * look * bend * side * q.x;
    } else if (part <= ${Part.Coat}.) {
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
    } else {
      bool flower = part == ${Part.Blossom}.;
      float reach = smoothstep(-.8,.72,side*q.y);
      float travel = time*1.9 - center.x*.004 + phase*.19;
      float wind = mix(gust,lag,reach) + .45*sin(travel) + .14*sin(travel*2.3);
      float tilt = side*wind*reach*(flower ? .093 : .072);
      vec3 pivot = vec3(0.,-side*halfSize.y*.74,0.);
      local -= pivot;
      local.xy = turn(tilt)*local.xy;
      local.yz = turn(tilt*1.4)*local.yz;
      local += pivot;
      shade += tilt*.84;
    }
    // Pin the outside of every surface to the print with a stationary seam.
    vec2 pixel = center + mix(rest,local.xy,pin);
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
      varying float shade, edge;
      void main() {
        gl_FragColor = vec4(texture2D(art, sampleUV).rgb * shade, edge);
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
    const joints = parts.flatMap(([kind, , , , , side], i) => [
      kind,
      side,
      i * 1.73 + 0.35,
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
      // Damped wind response. The hems and flower tips trail the stems.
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
