import sharp from "sharp";
import ico from "png-to-ico";
import { writeFileSync } from "node:fs";
let seed = 257;
const rnd = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t));
const lut = Array.from({ length: 65536 }, rnd);
const hash = (x, y) => lut[(x + 331 * y) & 65535];
const ease = (x) => x * x * (3 - 2 * x);
function noise(x, y = 0) {
  const a = Math.floor(x),
    b = Math.floor(y),
    u = ease(x - a),
    v = ease(y - b);
  return (
    ((1 - u) * hash(a, b) + u * hash(a + 1, b)) * (1 - v) +
    v * ((1 - u) * hash(a, b + 1) + u * hash(a + 1, b + 1))
  );
}
function fbm(x, y = 0) {
  let s = 0;
  for (let i = 1; i <= 128; i *= 2)
    s += (noise(x * i, y * i) - 0.5) / i ** 0.84;
  return s;
}
async function landscape(name, sky, mid, sun, ink) {
  const wide = name === "scene",
    w = wide ? 2400 : 512,
    h = wide ? 900 : 512;
  const buf = Buffer.alloc(w * h * 3);
  const cx = wide ? 0.763 : 0.53,
    cy = wide ? 0.375 : 0.38,
    r = wide ? 0.066 : 0.189;
  const set = (x, y, c, g = 0) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    let k = 3 * (Math.floor(y) * w + Math.floor(x));
    for (const v of c) buf[k++] = Math.min(255, Math.max(0, v + g));
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i / w,
        y = j / h,
        d = Math.hypot(((x - cx) * w) / h, y - cy);
      const cloud = fbm(x * 4 + y * 1.7, y * 13 + 62);
      let color = mix(sky, mid, y * 1.38 + cloud * 0.13);
      color = mix(
        color,
        sun,
        0.55 * Math.exp(-d * 3.1) + 0.46 * Math.exp(-(((y - 0.59) * 6) ** 2)),
      );
      color = mix(
        color,
        [255, 240, 215],
        clamp((r - d) * h) + 0.23 * Math.exp(-Math.abs(d - r) * 27),
      );
      const star = rnd() > 0.9989 && y < 0.47 ? rnd() * 145 : 0;
      set(i, j, color, (rnd() - 0.5) * 8 + star + cloud * 7);
    }
  for (let n = 0; n < 6; n++) {
    const color = mix(mid, ink, 0.23 + n * 0.16);
    for (let i = 0; i < w; i++) {
      const x = i / w;
      const valley = Math.abs(x - 0.54) * 2;
      const top =
        h *
        ((wide ? 0.615 : 0.53) +
          n * 0.075 -
          (wide ? 0.27 : 0.12) * valley ** 1.5 +
          fbm(x * (wide ? 8 : 3) + n * 22, 18 + n) * 0.147 +
          0.04 * Math.sin(x * 10 + n * 4));
      const tree = n >= 3;
      for (let j = Math.floor(top); j < h; j++) {
        const fog = clamp((j - top) / (0.2 * h)) * (n === 5 ? 0 : 0.32);
        const c = mix(color, mid, fog);
        set(i, j, c, (rnd() - 0.5) * 7 + fbm(i / 75 + n * 21, j / 42) * 7);
      }
      if (tree && rnd() < 0.39) {
        const height =
          (0.004 + rnd() ** 2 * 0.008) *
          h *
          (n - 2) ** 1.85 *
          (0.35 + valley ** 2);
        for (let k = 0; k < height; k++) {
          const width = k * (0.055 + 0.12 * rnd());
          for (let z = -width; z <= width; z++)
            set(i + z, top - height + k + Math.abs(z) * 0.4, color, rnd() * 5);
        }
      }
    }
  }
  if (wide) {
    for (let i = 0; i < 320; i++) {
      const x = rnd() * w,
        y = rnd() * h * 0.41;
      for (let k = -2; k <= 2; k++)
        for (let l = -2; l <= 2; l++)
          if (Math.hypot(k, l) < 1.36)
            set(x + k, y + l, [225, 202, 242], rnd() * 22 - 39);
    }
  }
  await sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 91 })
    .toFile("public/" + name + ".webp");
}
await landscape(
  "scene",
  [33, 30, 68],
  [165, 128, 192],
  [255, 176, 145],
  [14, 14, 32],
);
await landscape(
  "violet",
  [47, 23, 106],
  [199, 125, 236],
  [255, 141, 111],
  [12, 7, 32],
);
await landscape(
  "solar",
  [155, 43, 59],
  [254, 157, 72],
  [255, 225, 172],
  [48, 12, 30],
);
await landscape(
  "tides",
  [12, 40, 67],
  [68, 185, 173],
  [202, 245, 219],
  [5, 18, 37],
);
const png = await sharp("public/mark.svg").resize(256).png().toBuffer();
writeFileSync("public/icon.ico", await ico(png));
