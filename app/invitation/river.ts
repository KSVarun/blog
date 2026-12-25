import * as T from "three";
import type { Garden } from "./garden";
import { portraitWaterline } from "./stairs";

// Trace the banks in print coordinates so the lily pads and rocks stay still.
const shores = {
  night: {
    banks: `
      M1 705 L141 699 L140 692 L190 688 L190 681 L210 678 L210 674
      L233 673 L233 657 L265 657 L265 651 L403 651 L412 665 L416 686
      L389 702 Q374 708 353 743 L378 725 L354 752 L330 750 L306 766
      L318 772 L298 789 L306 795 Q273 791 260 816 Q249 789 216 792
      L237 821 L209 816 L201 804 L210 807 Q175 755 121 792 L119 773
      Q97 749 66 779 Q45 741 57 755 L26 726 L1 726 Z
      M1264 658 L1327 653 L1327 650 L1486 650 L1478 666 L1466 677
      L1504 686 L1551 692 L1601 696 L1672 705 L1672 733 Q1641 734 1631 767
      L1598 779 L1588 772 L1552 811 L1542 806 Q1516 784 1474 798
      L1454 774 Q1422 764 1396 791 Q1371 758 1348 770 L1333 747
      Q1310 718 1269 723 L1273 699 L1252 679 Z`,
    still: [
      [177, 746, 47, 14],
      [254, 736, 35, 12],
      [1480, 745, 46, 16],
    ],
  },
  day: {
    banks: `
      M1 709 L145 698 L144 691 L225 685 L219 674 L244 668 L244 658
      L267 656 L263 646 L414 646 L416 664 L400 683 L412 690 L427 701
      L400 720 L374 726 L350 748 L316 755 L313 762 L293 746 L277 752
      L288 768 L282 781 L259 794 L257 805 L232 795 L235 811 L204 807
      L193 788 L201 790 Q178 763 128 782 Q99 744 67 768 L20 722 L1 724 Z
      M1260 647 L1489 647 L1459 682 L1514 688 L1549 693 L1597 698
      L1672 706 L1671 756 L1637 765 L1617 775 L1585 775 L1545 811
      L1544 825 Q1524 806 1490 809 L1506 793 L1470 787 L1451 762
      L1412 766 L1394 780 L1368 770 L1350 767 L1327 744 L1304 740
      L1320 721 L1281 719 L1281 695 L1264 679 Z`,
    still: [],
  },
  blue: {
    banks: `
      M0 705 L125 698 L125 693 L221 686 L212 675 L239 671 L234 659
      L272 656 L269 648 L413 648 L415 671 L427 687 L394 705 L368 729
      L402 715 L383 741 L367 740 L346 756 L324 750 L313 759 L279 766
      L284 792 L260 812 L225 802 L223 821 L193 810 L181 783 L138 767
      L93 754 L65 764 L40 723 L0 723 Z
      M1261 655 L1300 651 L1486 651 L1453 687 L1540 695 L1591 701
      L1672 706 L1672 723 L1646 729 L1625 763 L1610 778 L1582 764
      L1550 789 L1533 796 L1495 804 L1474 787 L1446 785 L1423 769
      L1393 749 L1378 772 L1347 761 L1325 751 L1295 739 L1313 733
      L1295 706 L1260 690 Z`,
    still: [
      [216, 731, 65, 22],
      [305, 696, 47, 15],
      [366, 671, 29, 11],
      [1376, 686, 48, 15],
      [1497, 738, 64, 20],
    ],
  },
};

// The peacocks' perches change the width of the top of each portrait inlet.
const steps = {
  day: "M235 1440 Q244 1450 264 1467 Q205 1451 176 1516",
  night: "M221 1440 Q231 1455 231 1483 Q178 1465 182 1499 L189 1510",
  blue: "M285 1440 Q289 1451 296 1469 Q199 1460 186 1516",
};
const waterEdge = `Q246 1510 273 1548 Q231 1528 202 1552 Q231 1550 261 1588
  Q225 1576 220 1600 L227 1620 L199 1643 Q248 1652 257 1690
  L244 1716 Q320 1705 334 1774 Q310 1757 277 1766 L299 1819
  Q326 1836 329 1870 L513 1870 Q514 1817 548 1792 Q519 1805 510 1820
  Q534 1759 588 1750 L575 1715 L564 1711 Q583 1664 605 1658
  L590 1621 L615 1598 Q587 1607 578 1616 Q584 1580 614 1569
  L565 1566 L582 1526 L543 1547 Q559 1507 606 1489`;
const opposite = {
  day: "Q605 1463 621 1440 Z",
  night: "Q591 1450 624 1440 Z",
  blue: "L574 1487 Q563 1462 574 1440 Z",
};

export const waterline = { tall: portraitWaterline, wide: 640 };
// On tablets both side channels fall outside the crop. Extend the reflection
// below the last stair of the wide print instead.
export const foregroundDepth = 128;

export function riverMask(garden: Garden, tall: boolean) {
  const canvas = document.createElement("canvas");
  const top = tall ? waterline.tall : waterline.wide;
  canvas.width = tall ? 841 : 1672;
  canvas.height = (tall ? 1870 : 941) - top;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(0, -top);
  const { banks, still } = shores[garden];
  const shoreline = new Path2D(
    tall ? steps[garden] + waterEdge + opposite[garden] : banks
  );
  ctx.fill(shoreline);
  if (!tall) {
    ctx.globalCompositeOperation = "destination-out";
    const islands = new Path2D();
    for (const [x, y, rx, ry] of still) {
      islands.moveTo(x + rx, y);
      islands.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    }
    ctx.fill(islands);
    // Gradually calm the surface as waves approach the banks and lily pads.
    ctx.lineJoin = "round";
    ctx.globalAlpha = 0.24;
    for (let width = 28; width > 0; width -= 3) {
      ctx.lineWidth = width;
      ctx.stroke(shoreline);
      ctx.stroke(islands);
    }
  }
  const mask = new T.CanvasTexture(canvas);
  mask.flipY = false;
  mask.generateMipmaps = false;
  mask.minFilter = T.LinearFilter;
  return mask;
}

export const riverShader = /* glsl */ `
  uniform sampler2D shore;
  uniform bool day;
  uniform float time;
  uniform vec2 size;
  uniform float frameHeight;

  float grain(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float stoneNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3. - 2.*f);
    return mix(mix(grain(i), grain(i + vec2(1,0)), f.x),
               mix(grain(i + vec2(0,1)), grain(i+1.), f.x), f.y);
  }

  // The path approaches the last tread in perspective. Each row gives the
  // offset from the center, depth from the bank and two radii in print pixels.
  vec3 crossing(vec3 water, vec2 p, vec3 sky, float flow, float slope) {
    if (abs(p.x) > 165.) return water;
    vec4 slab = p.y < 41. ? vec4(-16, 18, 52, 10) :
                p.y < 84. ? vec4( 47, 57, 55, 12) :
                p.y < 140. ? vec4(-12, 105, 64, 14) :
                p.y < 213. ? vec4(-57, 168, 69, 17) :
                             vec4( 23, 245, 79, 20);
    vec2 q = (p - slab.xy) / slab.zw;
    // Let each wake fade before the next stone's row begins.
    float range = max(abs(q.x)/1.5, max(-q.y/1.33, q.y/2.25));
    if (range >= 1.) return water;

    // Weathered top, chipped bevel and dark wet face. Keep all grain and
    // geometry in print coordinates, even when the water changes slope.
    float grit = grain(p);
    float flecks = stoneNoise(p * vec2(.22,.51));
    float strata = stoneNoise(p * vec2(.057,.21));
    float wear = stoneNoise(p * vec2(.028,.041));
    q.y += .2 * q.x * sin(slab.y) + .08 * (strata - .5);
    q.x += .14 * clamp(q.y,-1.,1.) * cos(slab.y);
    float radius = .97 + .34*(wear-.5) + .075*(flecks-.5);
    vec2 a = abs(q);
    vec2 b = vec2(a.x, abs(q.y - clamp(q.y, 0., .68)));
    float bevel = .33 + .22*cos(slab.y);
    float top = mix(length(a), max(a.x,a.y), bevel) - radius;
    float edge = mix(length(b), max(b.x,b.y), bevel) - radius;
    vec3 granite = day ? vec3(.64,.55,.47) : vec3(.44,.49,.57);
    float textureLight = .53 + .47*strata + .24*flecks + .13*grit;
    float glint = smoothstep(.56,.82,wear + .16*strata) * .43;
    vec3 cap = granite * textureLight * (.83 - .19*q.y - .1*q.x);
    cap += sky * (glint + .42 * smoothstep(-.14,0.,top) * (.8 - .45*q.y));
    vec3 side = granite * textureLight * (.39 - .15*q.x + .13*wear);
    side *= .5 + .5*smoothstep(0.,.38,-edge);
    vec3 rock = mix(cap, side, smoothstep(-.03,.12,top));

    // The foot casts a short broken reflection. Only the thin slivers of
    // light on the water around it move.
    float gap = edge + .075*flow + .04*slope;
    float shadow = 1. - smoothstep(0.,.32 + .44*smoothstep(.3,1.6,q.y),gap);
    vec3 wake = water * (1. - .68*shadow);
    float rim = 1. - smoothstep(.01,.09,abs(gap-.09));
    float swirl = 1. - smoothstep(.01,.08,abs(gap-.34-.09*flow));
    wake += sky * (rim + .44*swirl) * smoothstep(-.38,.65,slope) * .78;
    wake = mix(wake, water, smoothstep(.87,1.,range));
    return mix(rock, wake, smoothstep(-.04,.04,edge));
  }

  vec4 river() {
    vec2 p = vec2(gl_FragCoord.x, frameHeight - gl_FragCoord.y);
    bool tall = size.y > size.x;
    bool extension = !tall && p.y >= size.y - 20.;
    bool mirror = tall || extension;
    float depth = p.y - (tall ? ${waterline.tall}. : ${waterline.wide}.);
    if (extension) {
      float plants = smoothstep(105.,145.,abs(p.x - size.x*.5));
      float edge = size.y - 10. + plants*(5.*sin(p.x*.046) + 3.*sin(p.x*.13));
      if (p.y < edge) discard;
      // Leaves interrupt the shoreline, but the reflecting plane stays level.
      depth = max(0., p.y - (size.y - 10.));
    }
    vec2 maskUV = vec2(p.x / size.x, depth / float(textureSize(shore, 0).y));
    float coverage = extension ? 1. : texture2D(shore, maskUV).a;
    if (coverage == 0.) discard;

    // Ripples are shorter at the far bank. Two crossing swells redirect
    // the fine wavelets and break the sky's reflection into moving streaks.
    float x = p.x;
    float y = 235. * log(1. + depth * (tall ? .0026 : .0043));
    float swell = sin(x*.026 + y*.21 - time*1.28);
    float crossWave = sin(x*.056 - y*.36 + time*1.6 + swell*.7);
    float a = sin(x*.033 + y*.71 - time*1.98 + 1.2*crossWave);
    float b = sin(x*.069 - y*1.18 + time*2.24 + 1.6*swell);
    float c = sin(x*.117 + y*1.46 + time*1.85 + .8*a);
    float slope = .42*a + .33*b + .15*c + .10*crossWave;
    float flow = .43*swell + .27*crossWave + .30*slope;
    float reach = smoothstep(0., 32., depth) * coverage;
    vec2 uv = p;
    if (mirror) {
      uv.y -= depth * (tall ? 2.18 : 2.55);
      uv += vec2(flow*17., 14.*slope + 8.*swell)*reach;
    } else {
      uv += vec2(5.*flow, 5.*slope + 2.5*crossWave)*reach;
    }
    uv = vec2(uv.x, size.y-uv.y)/size;
    vec3 color = texture2D(art, uv).rgb;
    vec3 sky = day ? vec3(1.,.91,.56) : vec3(.53,.81,1.);
    vec3 deep = day ? vec3(.045,.25,.22) : vec3(.01,.12,.21);
    if (mirror) {
      // Sub-pixel ripples soften fine detail in the reflection.
      vec2 spread = vec2(1.7, 3.)*reach/size;
      color = .4*color + .3*(texture2D(art, uv+spread).rgb + texture2D(art, uv-spread).rgb);
      color = mix(deep, color, .55 - .22*smoothstep(0.,360.,depth));
      color *= .76 + .24*smoothstep(0.,12., depth);
    } else if (!day) {
      color += deep*.27;
    }
    float light = mirror ? x-size.x*.5 : (x < 836. ? x-250. : x-1440.);
    float path = exp(-pow(abs(light+flow*55.)/94.,2.));
    float crest = smoothstep(.29,.94,slope);
    float sparkle = smoothstep(.69,.94,slope);
    float gloss = (.15 + .61*path)*crest + .35*sparkle;
    color *= .97 + .18*flow + .1*slope;
    color += sky*(gloss + .065*(swell+.95)*path) * (day ? .67 : 1.) * (.2 + .8*reach);
    if (mirror) {
      vec2 pathPos = vec2(light, depth) / (tall ? 1. : .84);
      color = crossing(color, pathPos, sky, flow, slope);
    }
    return vec4(color, coverage);
  }
`;
