// Vertical position, left and right bowl centers, and diameter in artwork pixels.
// The two staircases narrow differently around the flowers and the sari.
type Tread = readonly [
  y: number,
  left: number,
  right: number,
  diameter: number
];

// The portrait print continues down the staircase where WebGL draws the river.
export const portraitWaterline = 1440;

// Keep the last step above the water lit. Continue the same spacing on the
// extra steps that appear when the animated river is turned off.
export function litSteps(steps: Tread[]) {
  const bank = steps.findIndex(([y]) => y >= portraitWaterline);
  const last = (bank === -1 ? steps.length : bank) - 1;
  const lit: Tread[] = [];
  for (let i = last % 2; i < steps.length; i += 2) lit.push(steps[i]);
  return lit;
}

export const stairs = {
  wide: {
    width: 1672,
    height: 941,
    day: [
      [697, 751, 903, 8],
      [705, 749, 905, 8],
      [715, 747, 907, 9],
      [726, 744, 908, 10],
      [738, 742, 912, 11],
      [751, 739, 915, 12],
      [763, 734, 918, 13],
      [777, 727, 921, 14],
      [790, 720, 925, 15],
      [807, 711, 929, 16],
      [823, 702, 933, 17],
      [844, 693, 937, 18],
      [863, 690, 940, 18],
      [882, 693, 941, 18],
      [906, 708, 940, 17],
      [926, 728, 938, 21],
    ],
    night: [
      [692, 752, 902, 6],
      [698, 750, 904, 6],
      [704, 748, 906, 7],
      [716, 746, 907, 9],
      [728, 744, 909, 10],
      [739, 742, 912, 11],
      [752, 740, 914, 12],
      [764, 735, 916, 13],
      [777, 728, 921, 14],
      [792, 721, 925, 15],
      [808, 711, 928, 16],
      [825, 702, 929, 17],
      [844, 696, 931, 18],
      [864, 689, 932, 18],
      [885, 698, 932, 18],
      [905, 716, 930, 15],
      [926, 726, 928, 21],
    ],
  },
  portrait: {
    width: 841,
    height: 1870,
    day: [
      [1144, 318, 513, 8],
      [1152, 315, 514, 9],
      [1163, 311, 515, 10],
      [1175, 307, 516, 11],
      [1190, 302, 517, 13],
      [1209, 295, 519, 15],
      [1229, 286, 521, 17],
      [1250, 276, 523, 18],
      [1274, 266, 525, 19],
      [1301, 257, 527, 20],
      [1332, 251, 529, 19],
      [1366, 249, 531, 20],
      [1398, 248, 533, 23],
      [1429, 248, 536, 25],
      [1465, 266, 565, 26],
      [1503, 295, 571, 28],
      [1544, 302, 524, 29],
      [1590, 298, 502, 30],
      [1641, 288, 503, 32],
      [1693, 294, 552, 32],
      [1742, 300, 542, 34],
      [1802, 319, 460, 36],
      [1861, 365, 452, 37],
    ],
    night: [
      [1150, 316, 511, 10],
      [1162, 311, 513, 11],
      [1175, 306, 515, 12],
      [1189, 298, 518, 13],
      [1208, 290, 521, 15],
      [1229, 281, 525, 17],
      [1250, 270, 529, 18],
      [1275, 258, 533, 20],
      [1302, 247, 537, 21],
      [1331, 238, 542, 22],
      [1361, 235, 546, 23],
      [1392, 240, 551, 24],
      [1426, 250, 555, 25],
      [1463, 267, 562, 26],
      [1502, 301, 555, 28],
      [1544, 304, 511, 29],
      [1588, 299, 501, 30],
      [1641, 291, 504, 32],
      [1693, 298, 551, 32],
      [1745, 301, 542, 34],
      [1803, 319, 459, 36],
      [1861, 365, 452, 37],
    ],
  },
} satisfies Record<
  "wide" | "portrait",
  { width: number; height: number; day: Tread[]; night: Tread[] }
>;
