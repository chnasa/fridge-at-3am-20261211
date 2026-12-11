// main.ts — One Image: The Fridge at 3 A.M.
// A program that draws ONE image (1024x1024 PNG) of the inside of a fridge
// at 3 a.m., where the food is living its secret night life:
//   - leftovers holding a meeting (centre, focal point)
//   - milk standing guard, arms crossed (bottom left)
//   - a cake slice pretending it was never touched — one bite, innocent eyes
//     (bottom right)
//   - pickles playing poker (middle shelf, right corner)
//   - a wall clock showing 3:00, warm fridge-bulb glow against the dark
// No text carries the joke: the story is told by the food itself.
// Node stdlib only (fs, zlib). No network, no Date, no Math.random:
// the render is fully deterministic — two runs produce byte-identical PNGs.
// Grader runs `node /bot/main.ts` (node22, no network, CWD=/, repo read-only
// in /bot) and the program writes /output/entry.png (env MAKEFUN_OUTPUT_DIR,
// fallback ./output).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const img = Buffer.alloc(W * H * 3);

type RGB = [number, number, number];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// Alpha-blend one pixel. a = 0..1 (coverage * opacity).
function px(x: number, y: number, r: number, g: number, b: number, a: number): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H || a <= 0) return;
  if (a > 1) a = 1;
  const o = (iy * W + ix) * 3;
  const ia = 1 - a;
  img[o] = Math.round(img[o] * ia + r * a);
  img[o + 1] = Math.round(img[o + 1] * ia + g * a);
  img[o + 2] = Math.round(img[o + 2] * ia + b * a);
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1): void {
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(H - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) px(x, y, c[0], c[1], c[2], a);
  }
}

// Vertical gradient over the whole canvas.
function vgrad(top: RGB, bottom: RGB): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = top[0] + (bottom[0] - top[0]) * t;
    const g = top[1] + (bottom[1] - top[1]) * t;
    const b = top[2] + (bottom[2] - top[2]) * t;
    const o = y * W * 3;
    for (let x = 0; x < W; x++) {
      img[o + x * 3] = Math.round(r);
      img[o + x * 3 + 1] = Math.round(g);
      img[o + x * 3 + 2] = Math.round(b);
    }
  }
}

// Antialiased filled ellipse. Edge feather ~1px.
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rx - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + 1));
  const y0 = Math.max(0, Math.floor(cy - ry - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1.21) continue;
      const cov = clamp((1 - Math.sqrt(d2)) * 3 + 0.5, 0, 1);
      px(x, y, c[0], c[1], c[2], a * cov);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}

// Antialiased filled rounded rect via signed distance.
function rrect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  const x0 = Math.max(0, Math.floor(x - 1));
  const x1 = Math.min(W - 1, Math.ceil(x + w + 1));
  const y0 = Math.max(0, Math.floor(y - 1));
  const y1 = Math.min(H - 1, Math.ceil(y + h + 1));
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const qx = Math.abs(xx + 0.5 - cx) - hx;
      const qy = Math.abs(yy + 0.5 - cy) - hy;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const d = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
      if (d > 1) continue;
      const cov = clamp(1 - d, 0, 1);
      px(xx, yy, c[0], c[1], c[2], a * cov);
    }
  }
}

// Scanline polygon fill (even-odd).
function poly(points: Array<[number, number]>, c: RGB, a = 1): void {
  let minY = H;
  let maxY = 0;
  for (const p of points) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const ys = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1p] = points[i];
      const [x2, y2p] = points[(i + 1) % points.length];
      if ((y1p <= ys && y2p > ys) || (y2p <= ys && y1p > ys)) {
        xs.push(x1 + ((ys - y1p) / (y2p - y1p)) * (x2 - x1));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.ceil(xs[i]));
      const xb = Math.min(W - 1, Math.floor(xs[i + 1]));
      for (let x = xa; x <= xb; x++) px(x, y, c[0], c[1], c[2], a);
    }
  }
}

// Thick line drawn as a quad.
function line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB, a = 1): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = (-dy / len) * (w / 2);
  const ny = (dx / len) * (w / 2);
  poly(
    [
      [x0 + nx, y0 + ny],
      [x1 + nx, y1 + ny],
      [x1 - nx, y1 - ny],
      [x0 - nx, y0 - ny],
    ],
    c,
    a,
  );
  circle(x0, y0, w / 2, c, a);
  circle(x1, y1, w / 2, c, a);
}

// Arc (outline) by stamping small circles along the angle range.
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGB, a = 1): void {
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) * r));
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    circle(cx + Math.cos(t) * r, cy + Math.sin(t) * r, w / 2, c, a);
  }
}

// Warm radial glow (light falloff squared).
function glow(cx: number, cy: number, radius: number, c: RGB, peak: number): void {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(W - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(H - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / radius;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1) continue;
      const f = 1 - d2;
      px(x, y, c[0], c[1], c[2], peak * f * f);
    }
  }
}

// Soft dark shadow ellipse under an object.
function shadow(cx: number, cy: number, rx: number, ry: number, a = 0.35): void {
  ellipse(cx, cy, rx, ry, [0, 0, 0], a);
}

// ---- tiny 5x7 bitmap font (only the letters the carton needs) ----
const FONT: Record<string, string[]> = {
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
};

function drawText(str: string, x: number, y: number, s: number, c: RGB): void {
  let cx = x;
  for (const ch of str) {
    const g = FONT[ch];
    if (!g) {
      cx += 6 * s;
      continue;
    }
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '1') fillRect(cx + col * s, y + r * s, cx + (col + 1) * s, y + (r + 1) * s, c);
      }
    }
    cx += 6 * s;
  }
}

// ---- cartoon faces ----
// Eyes: white ellipse + dark pupil. look = pupil offset (dx, dy).
function eyes(cx: number, cy: number, gap: number, r: number, lookX = 0, lookY = 0): void {
  const white: RGB = [255, 255, 255];
  const dark: RGB = [24, 18, 12];
  ellipse(cx - gap, cy, r, r * 1.15, white);
  ellipse(cx + gap, cy, r, r * 1.15, white);
  circle(cx - gap + lookX, cy + lookY, r * 0.45, dark);
  circle(cx + gap + lookX, cy + lookY, r * 0.45, dark);
}

// Small smile arc (mouth). sweep: PI*0.15..PI*0.85 = smile.
function smile(cx: number, cy: number, r: number, c: RGB, w = 4): void {
  arc(cx, cy - r * 0.35, r, Math.PI * 0.2, Math.PI * 0.8, w, c);
}

function frown(cx: number, cy: number, r: number, c: RGB, w = 4): void {
  arc(cx, cy + r * 0.6, r, Math.PI * 1.2, Math.PI * 1.8, w, c);
}

// ===================================================================
// Scene
// ===================================================================
const NAVY: RGB = [13, 23, 48];
const NAVY_DEEP: RGB = [5, 7, 15];
const WALL: RGB = [18, 32, 63];
const WARM: RGB = [255, 211, 122];
const WARM_HOT: RGB = [255, 232, 176];
const INK: RGB = [24, 18, 12];

function drawScene(): void {
  // --- fridge interior: dark blue night gradient ---
  vgrad(NAVY, NAVY_DEEP);

  // Back wall: a slightly lighter panel in the middle.
  fillRect(70, 0, 954, 1024, WALL, 0.55);

  // Side walls: darker strips + a thin rim-light edge where wall meets back.
  fillRect(0, 0, 70, 1024, [7, 11, 26]);
  fillRect(954, 0, 1024, 1024, [7, 11, 26]);
  fillRect(70, 0, 76, 1024, [64, 92, 140], 0.5);
  fillRect(948, 0, 954, 1024, [64, 92, 140], 0.5);

  // Floor: darker band at the bottom.
  fillRect(70, 890, 954, 1024, [4, 6, 13], 0.6);

  // --- wall clock, hands at 3:00 (establishes 3 a.m. with no words) ---
  const ccx = 185;
  const ccy = 165;
  circle(ccx, ccy, 52, [8, 12, 24]);
  circle(ccx, ccy, 47, [245, 234, 208]); // cream face
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 38 : 42;
    line(ccx + Math.cos(t) * r1, ccy + Math.sin(t) * r1, ccx + Math.cos(t) * 44, ccy + Math.sin(t) * 44, i % 3 === 0 ? 4 : 2, INK);
  }
  // Hour hand -> 3 o'clock (right), minute hand -> 12 (up).
  line(ccx, ccy, ccx + 26, ccy, 6, INK);
  line(ccx, ccy, ccx, ccy - 36, 5, INK);
  circle(ccx, ccy, 5, INK);

  // --- top shelf silhouettes (dark, out of the light) ---
  // Jam jar, left.
  rrect(112, 218, 76, 82, 10, [30, 44, 74]);
  rrect(128, 204, 44, 18, 6, [52, 66, 102]);
  ellipse(150, 252, 26, 14, [120, 60, 60], 0.7);
  // Bottle, right.
  rrect(856, 196, 52, 104, 10, [28, 42, 70]);
  rrect(872, 168, 20, 30, 6, [28, 42, 70]);
  rrect(868, 160, 28, 12, 4, [52, 66, 102]);

  // --- bulb + warm glow ---
  // Fixture + bulb at top centre.
  rrect(478, 18, 68, 16, 6, [40, 48, 66]);
  circle(512, 62, 26, WARM_HOT);
  circle(512, 62, 17, [255, 246, 214]);
  // Big warm halo.
  glow(512, 62, 470, WARM, 0.34);
  glow(512, 62, 200, WARM_HOT, 0.35);
  // Light cone down to the meeting.
  poly([[492, 84], [532, 84], [742, 640], [282, 640]], [255, 205, 110], 0.07);
  poly([[502, 84], [522, 84], [648, 620], [376, 620]], [255, 215, 130], 0.08);

  // --- glass shelves ---
  function shelf(y: number): void {
    fillRect(70, y, 954, y + 7, [190, 210, 235], 0.85);
    fillRect(70, y + 7, 954, y + 16, [255, 255, 255], 0.07);
    fillRect(70, y + 16, 954, y + 26, [0, 0, 0], 0.22);
  }
  shelf(300);
  shelf(600);
  shelf(890);

  // =================================================================
  // THE MEETING — three leftover containers in a circle, centre shelf
  // =================================================================
  // Warm pool of light behind the meeting.
  glow(545, 520, 240, WARM, 0.16);

  // --- Tub A (left): orange pasta tub, lid ajar, spoon sticking out ---
  shadow(430, 598, 62, 12);
  // Spoon handle poking out, tilted.
  line(398, 470, 372, 428, 9, [210, 214, 220]);
  ellipse(368, 422, 12, 16, [210, 214, 220]);
  // Tub body.
  rrect(372, 512, 118, 86, 16, [232, 130, 58]);
  rrect(372, 512, 118, 22, 16, [244, 158, 92]);
  // Lid, ajar (tilted rounded rect, sitting on the tub's rim).
  poly([[368, 512], [494, 500], [498, 514], [372, 526]], [250, 196, 120]);
  // Pasta peeking out.
  ellipse(430, 506, 34, 9, [255, 214, 130]);
  ellipse(452, 503, 18, 7, [255, 196, 100]);
  // Face: looking right at the presenter, mid-sentence.
  eyes(424, 552, 20, 10, 3, 0);
  arc(424, 548, 12, Math.PI * 0.15, Math.PI * 0.85, 4, INK); // open talking mouth
  circle(424, 560, 5, [90, 30, 30]);

  // --- Presenter (centre): green tub standing, arm raised at the cracker ---
  shadow(545, 598, 58, 12);
  // Cracker "chart board" leaning on a little stand, behind/above presenter.
  // Stand.
  line(545, 462, 545, 478, 7, [120, 96, 60]);
  line(528, 478, 562, 478, 7, [120, 96, 60]);
  // Cracker, tilted -10 degrees.
  const cr: Array<[number, number]> = [
    [508, 410],
    [576, 396],
    [590, 460],
    [522, 474],
  ];
  poly(cr, [222, 178, 110]);
  poly(
    [
      [514, 416],
      [572, 404],
      [584, 456],
      [526, 468],
    ],
    [236, 194, 126],
  );
  // Chart on the cracker: three dots + a rising line.
  circle(528, 450, 4, [120, 70, 30]);
  circle(548, 438, 4, [120, 70, 30]);
  circle(568, 424, 4, [120, 70, 30]);
  line(528, 450, 568, 424, 4, [120, 70, 30]);
  // Presenter body.
  rrect(492, 500, 106, 98, 14, [127, 176, 105]);
  rrect(492, 500, 106, 20, 14, [158, 202, 136]);
  // Raised arm pointing at the cracker.
  line(596, 540, 632, 496, 10, [110, 152, 90]);
  circle(634, 492, 7, [110, 152, 90]);
  // Face: confident, looking up at the cracker.
  eyes(545, 548, 19, 10, 1, -2);
  smile(545, 566, 11, INK);

  // --- Bowl C (right): red bowl, listening, hand on chin ---
  shadow(668, 598, 60, 12);
  // Bowl: wide rounded body.
  ellipse(668, 560, 62, 46, [198, 90, 78]);
  rrect(606, 522, 124, 22, 11, [216, 118, 100]);
  ellipse(668, 528, 58, 12, [232, 150, 120]); // food surface
  ellipse(650, 526, 12, 5, [120, 160, 90]);
  ellipse(682, 529, 10, 4, [240, 200, 90]);
  // Face on the bowl.
  eyes(668, 566, 20, 10, -3, -1);
  smile(668, 582, 10, INK);
  // Little hand on chin (a small circle + line).
  line(712, 580, 700, 592, 7, [176, 76, 64]);
  circle(700, 594, 6, [176, 76, 64]);

  // --- Sleepy yogurt cup, far left of the meeting (audience) ---
  shadow(296, 598, 44, 10);
  rrect(262, 540, 66, 58, 10, [238, 236, 228]);
  rrect(258, 532, 74, 16, 8, [150, 110, 190]);
  // Half-closed sleepy eyes.
  line(282, 566, 298, 566, 4, INK);
  line(314, 566, 330, 566, 4, INK);
  arc(306, 578, 8, Math.PI * 0.15, Math.PI * 0.85, 3, INK);

  // --- Crumbs / tiny plate between the containers ---
  ellipse(545, 596, 26, 6, [240, 240, 235], 0.8);
  circle(528, 594, 3, [200, 160, 90]);
  circle(556, 596, 3, [200, 160, 90]);
  circle(544, 592, 2, [200, 160, 90]);

  // =================================================================
  // PICKLES' POKER GAME — middle shelf, right corner
  // =================================================================
  shadow(880, 598, 92, 11);
  // Felt mat.
  ellipse(880, 588, 96, 16, [36, 110, 72], 0.95);
  // Pickle 1 (left): smug grin.
  ellipse(818, 556, 26, 38, [96, 160, 70]);
  circle(810, 528, 5, [120, 185, 90]);
  circle(828, 540, 4, [120, 185, 90]);
  circle(814, 570, 4, [120, 185, 90]);
  eyes(818, 548, 11, 6, 3, 0);
  arc(818, 556, 10, Math.PI * 0.15, Math.PI * 0.85, 3, INK);
  // Pickle 2 (right): worried.
  ellipse(930, 556, 26, 38, [88, 148, 64]);
  circle(922, 530, 5, [112, 172, 84]);
  circle(938, 544, 4, [112, 172, 84]);
  circle(924, 572, 4, [112, 172, 84]);
  eyes(930, 548, 11, 6, -3, 0);
  arc(930, 566, 9, Math.PI * 1.15, Math.PI * 1.85, 3, INK);
  // Cards on the mat (white, one with a red diamond pip).
  rrect(846, 566, 26, 36, 4, [245, 245, 240]);
  poly([[859, 578], [864, 584], [859, 590], [854, 584]], [200, 40, 40]);
  rrect(882, 570, 26, 36, 4, [245, 245, 240]);
  poly([[895, 582], [900, 588], [895, 594], [890, 588]], [200, 40, 40]);
  // Chip stacks between them.
  circle(868, 596, 9, [200, 60, 60]);
  circle(868, 590, 9, [240, 240, 235]);
  circle(868, 584, 9, [60, 110, 200]);
  circle(892, 596, 9, [240, 240, 235]);
  circle(892, 590, 9, [200, 60, 60]);

  // =================================================================
  // MILK ON GUARD — bottom shelf, left, arms crossed, stern
  // =================================================================
  shadow(200, 888, 82, 12);
  // Feet.
  rrect(148, 872, 34, 16, 6, [40, 52, 90]);
  rrect(218, 872, 34, 16, 6, [40, 52, 90]);
  // Carton body (gable-top carton).
  poly([[130, 880], [130, 700], [158, 648], [242, 648], [270, 700], [270, 880]], [244, 240, 226]);
  // Gable ridge / cap.
  poly([[158, 648], [242, 648], [228, 624], [172, 624]], [214, 226, 240]);
  fillRect(186, 614, 214, 626, [52, 90, 160]);
  // Blue band + label.
  fillRect(130, 742, 270, 786, [52, 90, 160]);
  drawText('MILK', 158, 754, 4, [255, 255, 255]);
  // Shading: right side slightly darker, warm rim on the left (bulb side).
  poly([[242, 648], [270, 700], [270, 880], [242, 880]], [0, 0, 0], 0.12);
  line(136, 692, 136, 876, 8, [255, 220, 140], 0.35);
  // Stern face.
  eyes(200, 700, 26, 13, 0, 1);
  // Angled eyebrows (the guard glare).
  line(168, 676, 192, 684, 5, INK);
  line(232, 676, 208, 684, 5, INK);
  // Flat unimpressed mouth.
  line(188, 726, 212, 726, 5, INK);
  // Crossed arms: two thick lines across the chest + hands.
  line(138, 800, 262, 838, 13, [226, 222, 208]);
  line(262, 800, 138, 838, 13, [226, 222, 208]);
  circle(138, 800, 8, [226, 222, 208]);
  circle(262, 800, 8, [226, 222, 208]);
  circle(262, 838, 8, [226, 222, 208]);
  circle(138, 838, 8, [226, 222, 208]);
  // Little guard badge on the chest.
  circle(200, 820, 10, [255, 210, 90]);
  circle(200, 820, 5, [200, 140, 20]);

  // =================================================================
  // CAKE PRETENDING IT WAS NEVER TOUCHED — bottom shelf, right
  // =================================================================
  shadow(800, 888, 96, 12);
  // Plate.
  ellipse(800, 882, 108, 16, [232, 234, 238]);
  ellipse(800, 878, 92, 12, [248, 248, 250]);
  // Cake slice: triangular wedge, frosting top, one BIG bite out of the top.
  // Wedge outline with a deep semicircular bite notch on the top edge.
  const wedge: Array<[number, number]> = [
    [712, 876],
    [712, 788],
    [806, 788],
    [816, 800], // bite notch: deep scoop down
    [824, 816],
    [842, 820],
    [858, 812],
    [866, 796],
    [872, 788],
    [888, 876],
  ];
  poly(wedge, [247, 168, 184]); // pink frosting body
  // Bitten interior: cream arc inside the notch so the bite reads as a bite.
  arc(840, 792, 24, Math.PI * 0.15, Math.PI * 0.85, 5, [250, 240, 214]);
  // Cream layers.
  poly([[712, 830], [888, 830], [888, 848], [712, 848]], [250, 240, 214]);
  poly([[712, 858], [888, 858], [888, 872], [712, 872]], [250, 240, 214]);
  // Frosting drip on the front face.
  ellipse(740, 800, 12, 16, [247, 168, 184]);
  ellipse(800, 800, 10, 14, [247, 168, 184]);
  ellipse(856, 800, 12, 16, [247, 168, 184]);
  // Cherry on top.
  circle(800, 776, 12, [200, 40, 60]);
  line(800, 764, 812, 752, 3, [60, 140, 70]);
  // Crumbs flying out of the bite + a few that fell on the shelf.
  circle(814, 772, 3, [220, 150, 160]);
  circle(852, 762, 2, [220, 150, 160]);
  circle(838, 752, 2, [220, 150, 160]);
  circle(730, 888, 3, [232, 170, 178]);
  circle(880, 890, 3, [232, 170, 178]);
  circle(760, 890, 2, [232, 170, 178]);
  // Innocent wide eyes on the frosting, looking straight at the viewer.
  eyes(800, 812, 26, 12, 0, 0);
  // Tiny "who, me?" mouth.
  circle(800, 844, 4, INK);

  // --- vignette: darken the corners so the bulb-lit centre pops ---
  const vx = W / 2;
  const vy = H / 2;
  for (let y = 0; y < H; y++) {
    const dy = (y + 0.5 - vy) / (H * 0.62);
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - vx) / (W * 0.62);
      const d2 = dx * dx + dy * dy;
      if (d2 <= 0.55) continue;
      const a = clamp((d2 - 0.55) * 0.55, 0, 0.42);
      px(x, y, 0, 0, 0, a);
    }
  }
}

// ===================================================================
// PNG encode (filter-per-row, smallest sum of absolute values)
// ===================================================================
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function encodePNG(): Buffer {
  const stride = W * 3;
  const raw = Buffer.alloc(H * (stride + 1));
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < H; y++) {
    const rowStart = y * stride;
    const row = img.subarray(rowStart, rowStart + stride);
    // Try filters 0,1,2,4; keep the one with the smallest signed-byte cost.
    let bestF = 0;
    let bestCost = Infinity;
    let best: Buffer | null = null;
    for (let f = 0; f <= 4; f++) {
      if (f === 3) continue;
      const out = Buffer.alloc(stride);
      let cost = 0;
      for (let i = 0; i < stride; i++) {
        let v = row[i];
        if (f === 1) v = (v - (i >= 3 ? row[i - 3] : 0)) & 0xff;
        else if (f === 2) v = (v - prev[i]) & 0xff;
        else if (f === 4) {
          const a = i >= 3 ? row[i - 3] : 0;
          const b = prev[i];
          const c = i >= 3 ? prev[i - 3] : 0;
          v = (v - paeth(a, b, c)) & 0xff;
        }
        out[i] = v;
        cost += v < 128 ? v : 256 - v;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestF = f;
        best = out;
      }
    }
    raw[y * (stride + 1)] = bestF;
    (best as Buffer).copy(raw, y * (stride + 1) + 1);
    row.copy(prev);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ===================================================================
function main(): void {
  drawScene();
  const png = encodePNG();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? './output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/entry.png`, png);
  console.log(`wrote ${outDir}/entry.png (${png.length} bytes, ${W}x${H})`);
}

main();
