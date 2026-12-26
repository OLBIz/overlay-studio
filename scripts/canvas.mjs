// A layered original landscape for the desktop preview only.
import sharp from "sharp";
let seed = 302;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let art =
  '<svg width="1680" height="780" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="sky" x2="0" y2="100%"><stop stop-color="#759cc9"/><stop offset=".39" stop-color="#d6cee0"/><stop offset=".62" stop-color="#ffd6aa"/></linearGradient><linearGradient id="water" x2="0" y2="100%"><stop stop-color="#ffcead"/><stop offset=".45" stop-color="#a8afc8"/><stop offset="1" stop-color="#738dae"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#sky)"/><circle cx="1176" cy="210" r="95" fill="#fff3cd"/>';
for (let i = 0; i < 32; i++) {
  const x = rand() * 1700 - 100,
    y = rand() * 220 + 65,
    w = rand() * 200 + 35;
  art +=
    '<path d="M' +
    x +
    " " +
    y +
    "q" +
    w / 3 +
    " -7 " +
    w +
    ' -2l-32 3z" fill="#ffeee7" opacity=".36"/>';
}
function ridge(color, points, noise, trees = 0) {
  let path = "",
    forest = "";
  for (let x = 0; x <= 1680; x += 2) {
    const pos = (x / 1680) * (points.length - 1),
      k = Math.floor(pos),
      y =
        points[k] +
        ((points[k + 1] ?? points[k]) - points[k]) * (pos - k) +
        noise *
          (Math.sin(x * 0.027) +
            Math.sin(x * 0.061) * 0.46 +
            Math.sin(x * 0.18) * 0.23 +
            rand() * 0.28);
    path += (x ? "L" : "M") + x + " " + y.toFixed(1);
    if (trees && rand() < 0.39 && y < 850) {
      const h = trees * (0.12 + rand() ** 3),
        w = h * 0.15;
      forest +=
        "M" +
        x +
        " " +
        (y + 6) +
        " l" +
        w +
        " 0 -" +
        w * 0.35 +
        " -" +
        h * 0.23 +
        " " +
        w * 0.14 +
        " 0 -" +
        w * 0.32 +
        " -" +
        h * 0.21 +
        " " +
        w * 0.14 +
        " 0 -" +
        w * 0.61 +
        " -" +
        h * 0.63 +
        " -" +
        w * 0.52 +
        " " +
        h * 0.62 +
        " " +
        w * 0.12 +
        " 0 -" +
        w * 0.38 +
        " " +
        h * 0.22 +
        " " +
        w * 0.15 +
        " 0 -" +
        w * 0.38 +
        " " +
        h * 0.23 +
        "z";
    }
  }
  art +=
    '<path fill="' +
    color +
    '" d="' +
    path +
    'V780H0Z"/><path fill="' +
    color +
    '" d="' +
    forest +
    '"/>';
}
ridge(
  "#c3acbc",
  [300, 230, 282, 222, 308, 265, 341, 309, 372, 278, 339, 290, 320, 251, 240],
  12,
);
ridge(
  "#9699b4",
  [295, 342, 274, 321, 387, 348, 396, 406, 357, 382, 346, 363, 297, 224, 266],
  9,
);
ridge(
  "#777f9e",
  [318, 345, 383, 358, 402, 419, 454, 437, 431, 378, 408, 357, 345, 299, 273],
  7,
  14,
);
art += '<path fill="url(#water)" d="M0 465H1680V780H0Z"/>';
for (let i = 0; i < 490; i++) {
  const x = rand() * 1680,
    y = 470 + rand() * 300;
  art +=
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    (5 + rand() * 95) +
    '" height="' +
    (rand() * 2 + 1) +
    '" fill="' +
    (Math.abs(x - 1140) < 150 * rand() ? "#fff0c1" : "#fff") +
    '" opacity="' +
    (Math.abs(x - 1140) < 112 ? ".55" : ".16") +
    '"/>';
}
ridge(
  "#526683",
  [279, 344, 426, 438, 501, 532, 595, 815, 876, 910, 553, 501, 398, 350, 285],
  5,
  33,
);
ridge(
  "#324960",
  [354, 416, 454, 552, 563, 627, 715, 816, 876, 800, 643, 558, 549, 442, 358],
  6,
  73,
);
ridge(
  "#1a3248",
  [407, 508, 579, 617, 712, 770, 845, 850, 858, 842, 755, 710, 633, 589, 472],
  5,
  152,
);
art +=
  '<path stroke="#344664" stroke-linecap="round" fill="none" stroke-width="4" d="M386 183q13 -4 23 9q6 -15 20 -15 M441 136q19 -2 29 9q9 -16 25 -15 M521 165q10 -1 16 6q6 -9 15 -10"/></svg>';
const raw = await sharp(Buffer.from(art)).removeAlpha().raw().toBuffer();
for (let i = 0; i < raw.length; i += 3) {
  const grain = (rand() - 0.5) * 12;
  for (let j = i; j < i + 3; j++)
    raw[j] = Math.min(255, Math.max(0, raw[j] + grain));
}
await sharp(raw, { raw: { width: 1680, height: 780, channels: 3 } })
  .webp({ quality: 90 })
  .toFile("public/canvas.webp");
