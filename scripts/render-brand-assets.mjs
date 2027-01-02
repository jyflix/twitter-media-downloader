#!/usr/bin/env node
/**
 * Renders the brand masters in assets/brand/ to the PNGs that app.config.ts uses (assets/images/), then reads each PNG
 * back and checks its size, alpha and safe zone. docs/DESIGN.md section 13 describes the artwork.
 *
 * Usage:
 *   node scripts/render-brand-assets.mjs                  render and check
 *   node scripts/render-brand-assets.mjs --preview <dir>  also write review sheets to <dir>: the icon at small sizes on light
 *                                                         and dark wallpapers, the iOS Default, Dark and Tinted icons, the
 *                                                         adaptive icon through launcher masks and as a themed icon, both
 *                                                         splash screens and the favicon in a tab strip
 *
 * Chromium comes from Playwright: the project's @playwright/test, or else a global install (npm root -g).
 * Icons and splash images are native assets. A change ships in a new build, never in an over-the-air update.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND_DIR = join(ROOT, 'assets/brand');
const IMAGES_DIR = join(ROOT, 'assets/images');

/** An adaptive icon layer is 108 dp square. Launchers show the center 72 dp; content must stay inside the 66 dp circle. */
const ADAPTIVE_LAYER_DP = 108;
const ADAPTIVE_SAFE_RADIUS_DP = 33;
/** Android 12+ draws the splash image on a 288 dp canvas, masked to a circle 192 dp across. */
const SPLASH_MASK_RADIUS_DP = 96;
/** The splash masters are framed for this expo-splash-screen imageWidth: the mark then shows at about 66 × 84 pt. */
const SPLASH_IMAGE_WIDTH = 100;
/**
 * The iOS icons draw the mark at 1.15 about the center: 391 × 492, inside the central 52% of the icon. Its own center
 * is at y 514 on the icon canvas, so it sits 2.3 px below the canvas center.
 */
const ICON_CENTRAL_SHARE = 0.52;
const ICON_MARK_OFFSET_Y = 2.3;

/**
 * Each master and the PNG it becomes. `opaque` PNGs are written as RGB, with no alpha channel; the rest as RGBA.
 * `iconMark` outputs are checked for the iOS icon's mark placement, `grayscale` ones for grays only.
 */
const OUTPUTS = [
  { svg: 'icon.svg', png: 'icon.png', size: 1024, opaque: true },
  { svg: 'icon-dark.svg', png: 'icon-dark.png', size: 1024, iconMark: true },
  { svg: 'icon-tinted.svg', png: 'icon-tinted.png', size: 1024, opaque: true, iconMark: true, grayscale: true },
  { svg: 'adaptive-foreground.svg', png: 'android-icon-foreground.png', size: 512, adaptive: true },
  { svg: 'adaptive-background.svg', png: 'android-icon-background.png', size: 512, opaque: true },
  { svg: 'monochrome.svg', png: 'android-icon-monochrome.png', size: 432, adaptive: true },
  { svg: 'splash.svg', png: 'splash-icon.png', size: 512, splash: true },
  { svg: 'splash-dark.svg', png: 'splash-icon-dark.png', size: 512, splash: true },
  { svg: 'favicon.svg', png: 'favicon.png', size: 48 },
];

const args = process.argv.slice(2);
const previewAt = args.indexOf('--preview');
if (previewAt !== -1 && !args[previewAt + 1]) {
  console.error('Usage: node scripts/render-brand-assets.mjs [--preview <dir>]');
  process.exit(2);
}
const previewDir = previewAt === -1 ? null : resolve(args[previewAt + 1]);
const imageWidth = configuredSplashWidth() ?? SPLASH_IMAGE_WIDTH;

/** Chromium through Playwright: the project's own copy, else a global install. */
function loadPlaywright() {
  const local = createRequire(join(ROOT, 'package.json'));
  for (const name of ['@playwright/test', 'playwright']) {
    try {
      return local(name);
    } catch {}
  }
  const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim();
  return createRequire(join(globalRoot, 'noop.js'))('playwright');
}

/** The imageWidth app.config.ts passes to expo-splash-screen, if it can be read. */
function configuredSplashWidth() {
  try {
    const config = readFileSync(join(ROOT, 'app.config.ts'), 'utf8');
    const match = /'expo-splash-screen',\s*\{[\s\S]*?imageWidth:\s*(\d+)/.exec(config);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

/** Rasterizes an SVG at size × size CSS px (1 px each) on a transparent page. */
async function renderSvg(page, svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

/**
 * Gives every pixel that isn't fully opaque the color of the nearest opaque pixel, keeping its alpha. Chromium stores
 * edge pixels un-premultiplied, so their color is noisy at low alpha, and it leaves transparent pixels black. Without
 * sharp, Expo resizes with Jimp, which doesn't premultiply: that black would bleed into the edges as a dark fringe.
 */
function bleedEdges({ width, height, rgba }) {
  const queue = new Int32Array(width * height);
  const reached = new Uint8Array(width * height);
  let tail = 0;
  for (let i = 0; i < width * height; i++) {
    if (rgba[i * 4 + 3] === 255) {
      reached[i] = 1;
      queue[tail++] = i;
    }
  }
  for (let head = 0; head < tail; head++) {
    const from = queue[head];
    const x = from % width;
    for (const to of [from - width, from + width, x > 0 ? from - 1 : -1, x < width - 1 ? from + 1 : -1]) {
      if (to < 0 || to >= width * height || reached[to]) continue;
      reached[to] = 1;
      rgba.copy(rgba, to * 4, from * 4, from * 4 + 3);
      queue[tail++] = to;
    }
  }
}

/** Checks a written PNG against its output entry, prints one line, and returns the problems found. */
function check(buffer, output) {
  const image = decodePng(buffer);
  const { width, height, rgba } = image;
  const problems = [];
  const facts = [`${width}×${height}`];
  if (width !== output.size || height !== output.size) problems.push(`expected ${output.size}×${output.size}`);
  if (output.opaque) {
    facts.push('RGB, opaque');
    if (image.colorType !== 2) problems.push('expected RGB with no alpha channel');
  } else {
    let transparent = 0;
    let farthest = 0;
    const box = { left: width, top: height, right: -1, bottom: -1 };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = rgba[(y * width + x) * 4 + 3];
        if (alpha === 0) {
          transparent++;
          continue;
        }
        farthest = Math.max(farthest, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x + 1);
        box.bottom = Math.max(box.bottom, y + 1);
      }
    }
    facts.push(`RGBA, ${Math.round((transparent / (width * height)) * 100)}% transparent`);
    if (image.colorType !== 6) problems.push('expected RGBA');
    if (transparent === 0) problems.push('expected a transparent background');
    if (output.adaptive) {
      const radius = farthest / (width / ADAPTIVE_LAYER_DP);
      facts.push(`farthest point ${radius.toFixed(1)} dp from the center (safe circle ${ADAPTIVE_SAFE_RADIUS_DP} dp)`);
      if (radius > ADAPTIVE_SAFE_RADIUS_DP) problems.push('artwork leaves the safe zone');
    }
    if (output.splash) {
      const pt = imageWidth / width;
      const offset = Math.hypot((box.left + box.right) / 2 - width / 2, (box.top + box.bottom) / 2 - height / 2) * pt;
      facts.push(
        `at imageWidth ${imageWidth}: mark ${((box.right - box.left) * pt).toFixed(1)} × ${((box.bottom - box.top) * pt).toFixed(1)} pt, ` +
          `${offset.toFixed(1)} pt off center, farthest point ${(farthest * pt).toFixed(1)} dp from the center (Android 12+ circle ${SPLASH_MASK_RADIUS_DP} dp)`,
      );
      if (farthest * pt > SPLASH_MASK_RADIUS_DP) problems.push('Android 12+ would clip the mark');
    }
    if (output.png === 'favicon.png') {
      const alphaAt = (x, y) => rgba[(y * width + x) * 4 + 3];
      if (alphaAt(0, 0) !== 0 || alphaAt(width >> 1, 0) !== 255 || alphaAt(width >> 1, height >> 1) !== 255) {
        problems.push('expected an opaque rounded square with transparent corners');
      }
    }
  }
  if (output.grayscale) {
    let colored = 0;
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i] !== rgba[i + 1] || rgba[i + 1] !== rgba[i + 2]) colored++;
    facts.push(colored === 0 ? 'grays only' : `${colored} colored pixels`);
    if (colored > 0) problems.push('expected grays only: iOS turns the tinted icon to grayscale');
    if (rgba[0] !== 0 || rgba[1] !== 0 || rgba[2] !== 0) problems.push('expected a black background');
  }
  if (output.iconMark) problems.push(...checkIconMark(image, output, facts));
  const status = problems.length > 0 ? `FAIL (${problems.join('; ')})` : 'ok';
  console.log(`${status.padEnd(4)} ${output.png.padEnd(28)} ${facts.join(', ')}`);
  return problems;
}

/**
 * The iOS Dark and Tinted icons must place the mark exactly where icon.png does (13.2): centered, inside the central
 * 52%. The mark is every pixel that isn't background: not transparent (Dark), or not black (Tinted).
 */
function checkIconMark({ width, height, rgba }, output, facts) {
  const box = { left: width, top: height, right: -1, bottom: -1 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const mark = output.opaque ? rgba[i] + rgba[i + 1] + rgba[i + 2] > 0 : rgba[i + 3] > 0;
      if (!mark) continue;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
    }
  }
  if (box.right < 0) return ['expected the mark'];
  const problems = [];
  const margin = (width * (1 - ICON_CENTRAL_SHARE)) / 2;
  const offsetX = (box.left + box.right) / 2 - width / 2;
  const offsetY = (box.top + box.bottom) / 2 - height / 2 - ICON_MARK_OFFSET_Y;
  facts.push(
    `mark ${box.right - box.left} × ${box.bottom - box.top} px (${(((box.bottom - box.top) / height) * 100).toFixed(1)}% of the height), ` +
      `${Math.hypot(offsetX, offsetY).toFixed(1)} px from where icon.png puts it`,
  );
  if (box.left < margin || box.top < margin || box.right > width - margin || box.bottom > height - margin) {
    problems.push(`the mark leaves the central ${ICON_CENTRAL_SHARE * 100}%`);
  }
  if (Math.abs(offsetX) > 1 || Math.abs(offsetY) > 1) problems.push('the mark is off center');
  return problems;
}

// PNG: 8-bit RGB or RGBA, not interlaced. Enough for Chromium's screenshots and for the files written here.

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** The value PNG filter `type` predicts for byte i of a row, from the bytes left of it (a), above (b) and above-left (c). */
function predict(type, row, previous, i, bpp) {
  const a = i >= bpp ? row[i - bpp] : 0;
  const b = previous[i];
  const c = i >= bpp ? previous[i - bpp] : 0;
  if (type === 0) return 0;
  if (type === 1) return a;
  if (type === 2) return b;
  if (type === 3) return (a + b) >> 1;
  return paeth(a, b, c);
}

/** Decodes to { width, height, colorType, rgba }, with 4 bytes per pixel whatever the file's color type. */
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const idat = [];
  let header;
  for (let at = 8; at < buffer.length; ) {
    const length = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    const data = buffer.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colorType: data[9], interlace: data[12] };
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    at += 12 + length;
  }
  const { width, height, depth, colorType, interlace } = header;
  if (depth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported PNG (bit depth ${depth}, color type ${colorType}, interlace ${interlace})`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = Buffer.alloc(width * height * 4);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const type = raw[start];
    const row = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) row[i] = (row[i] + predict(type, row, previous, i, bpp)) & 0xff;
    for (let x = 0; x < width; x++) {
      row.copy(rgba, (y * width + x) * 4, x * bpp, x * bpp + 3);
      rgba[(y * width + x) * 4 + 3] = bpp === 4 ? row[x * 4 + 3] : 255;
    }
    previous = row;
  }
  return { width, height, colorType, rgba };
}

/** Encodes RGBA pixels as an RGBA PNG, or as RGB when `alpha` is false. Each row gets the filter that packs it best. */
function encodePng({ width, height, rgba }, alpha) {
  const bpp = alpha ? 4 : 3;
  const stride = width * bpp;
  const raw = Buffer.alloc((stride + 1) * height);
  const candidates = Array.from({ length: 5 }, () => Buffer.alloc(stride));
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(stride);
    for (let x = 0; x < width; x++) rgba.copy(row, x * bpp, (y * width + x) * 4, (y * width + x) * 4 + bpp);
    let best = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let type = 0; type < 5; type++) {
      let cost = 0;
      for (let i = 0; i < stride; i++) {
        const value = (row[i] - predict(type, row, previous, i, bpp)) & 0xff;
        candidates[type][i] = value;
        cost += value < 128 ? value : 256 - value;
      }
      if (cost < bestCost) [best, bestCost] = [type, cost];
    }
    raw[y * (stride + 1)] = best;
    candidates[best].copy(raw, y * (stride + 1) + 1);
    previous = row;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, alpha ? 6 : 2, 0, 0, 0], 8);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Review sheets (--preview).

async function writePreviews(page, dir, written) {
  mkdirSync(dir, { recursive: true });
  const url = (png) => `data:image/png;base64,${written[png].toString('base64')}`;
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent('<!doctype html><body></body>');
  const sheets = await page.evaluate(drawPreviews, {
    icon: url('icon.png'),
    iconDark: url('icon-dark.png'),
    iconTinted: url('icon-tinted.png'),
    foreground: url('android-icon-foreground.png'),
    background: url('android-icon-background.png'),
    monochrome: url('android-icon-monochrome.png'),
    splash: url('splash-icon.png'),
    splashDark: url('splash-icon-dark.png'),
    favicon: url('favicon.png'),
    imageWidth,
  });
  for (const [name, data] of Object.entries(sheets)) {
    writeFileSync(join(dir, name), Buffer.from(data, 'base64'));
  }
  console.log(`preview: ${Object.keys(sheets).join(', ')} in ${dir}`);
}

/** Runs in the page. Returns { fileName: base64 PNG }. */
async function drawPreviews(input) {
  const load = (src) =>
    new Promise((done, fail) => {
      const image = new Image();
      image.onload = () => done(image);
      image.onerror = fail;
      image.src = src;
    });
  const [icon, iconDark, iconTinted, foreground, background, monochrome, splash, splashDark, favicon] = await Promise.all(
    [
      input.icon,
      input.iconDark,
      input.iconTinted,
      input.foreground,
      input.background,
      input.monochrome,
      input.splash,
      input.splashDark,
      input.favicon,
    ].map(load),
  );
  const canvas = (width, height = width) => {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    const context = element.getContext('2d');
    context.imageSmoothingQuality = 'high';
    return [element, context];
  };
  /** Halves with smoothing until near the target, as an icon pipeline's area resampling would, then draws at size. */
  const downscale = (source, size, crop = [0, 0, source.width, source.height]) => {
    let [current, context] = canvas(Math.round(crop[2]));
    context.drawImage(source, ...crop, 0, 0, current.width, current.height);
    while (current.width / 2 >= size) {
      const [half, halfContext] = canvas(Math.max(size, Math.round(current.width / 2)));
      halfContext.drawImage(current, 0, 0, half.width, half.height);
      current = half;
    }
    [, context] = canvas(size);
    context.drawImage(current, 0, 0, size, size);
    return context.canvas;
  };
  const label = (context, text, x, y, color) => {
    context.font = '12px system-ui, sans-serif';
    context.fillStyle = color;
    context.fillText(text, x, y);
  };
  const vertical = (context, x, y, width, height, top, bottom) => {
    const gradient = context.createLinearGradient(0, y, 0, y + height);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    context.fillStyle = gradient;
    context.fillRect(x, y, width, height);
  };
  const WALLPAPERS = [
    { name: 'light wallpaper', top: '#F1ECE4', bottom: '#D3DAEA', ink: '#3A3D44' },
    { name: 'dark wallpaper', top: '#151726', bottom: '#2A2233', ink: '#C9CDD4' },
  ];
  const sheets = {};
  const save = (name, element) => {
    sheets[name] = element.toDataURL('image/png').split(',')[1];
  };

  // The icon itself at 64 and 29 px.
  save('icon-64.png', downscale(icon, 64));
  save('icon-29.png', downscale(icon, 29));

  // iOS home screen: the icon through a superellipse mask at the sizes iOS generates, on both wallpapers.
  const iosSizes = [180, 120, 87, 64, 58, 40, 29];
  const superellipse = (context, x, y, size) => {
    context.beginPath();
    for (let step = 0; step <= 240; step++) {
      const t = (step / 240) * 2 * Math.PI;
      const px = x + (size / 2) * (1 + Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.4);
      const py = y + (size / 2) * (1 + Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.4);
      if (step === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  };
  {
    const width = iosSizes.reduce((sum, size) => sum + size + 24, 24);
    const [sheet, context] = canvas(width, 2 * 232);
    WALLPAPERS.forEach((wallpaper, row) => {
      const top = row * 232;
      vertical(context, 0, top, width, 232, wallpaper.top, wallpaper.bottom);
      label(context, `iOS, ${wallpaper.name}: 180 / 120 / 87 / 64 / 58 / 40 / 29 px`, 24, top + 20, wallpaper.ink);
      let x = 24;
      for (const size of iosSizes) {
        context.save();
        superellipse(context, x, top + 32 + 180 - size, size);
        context.clip();
        context.drawImage(downscale(icon, size), x, top + 32 + 180 - size);
        context.restore();
        x += size + 24;
      }
    });
    save('icon-wallpapers.png', sheet);
  }

  // iOS 18+ appearances, approximated: Default (icon.png), Dark (icon-dark.png over the dark background iOS draws behind
  // it) and Tinted (icon-tinted.png's lightness as the strength of a sample tint), on the wallpapers each mode is used
  // with. The tinted row must show no white box and the dark row a centered, unclipped mark.
  {
    const IOS_DARK_BACKGROUND = { top: '#2C2C2E', bottom: '#111113' };
    const TINT = [240, 163, 58];
    const onDarkBackground = (layer) => {
      const [tile, context] = canvas(layer.width);
      vertical(context, 0, 0, layer.width, layer.height, IOS_DARK_BACKGROUND.top, IOS_DARK_BACKGROUND.bottom);
      context.drawImage(layer, 0, 0);
      return tile;
    };
    const tinted = (layer) => {
      const [tile, context] = canvas(layer.width);
      context.drawImage(layer, 0, 0);
      const pixels = context.getImageData(0, 0, layer.width, layer.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const lightness = (0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2]) / 255;
        // Black becomes a near-black shade of the tint, white the tint itself.
        for (let c = 0; c < 3; c++) pixels.data[i + c] = Math.round(TINT[c] * (0.12 + 0.88 * lightness));
      }
      context.putImageData(pixels, 0, 0);
      return tile;
    };
    const MODES = [
      { name: 'Default', wallpaper: WALLPAPERS[0], draw: (size) => downscale(icon, size) },
      { name: 'Dark (iOS background approximated)', wallpaper: WALLPAPERS[1], draw: (size) => onDarkBackground(downscale(iconDark, size)) },
      { name: 'Tinted (sample tint, approximated)', wallpaper: WALLPAPERS[1], draw: (size) => tinted(downscale(iconTinted, size)) },
    ];
    const sizes = [180, 120, 87, 60, 40, 29];
    const width = sizes.reduce((sum, size) => sum + size + 24, 24);
    const [sheet, context] = canvas(width, MODES.length * 232);
    MODES.forEach((mode, row) => {
      const top = row * 232;
      vertical(context, 0, top, width, 232, mode.wallpaper.top, mode.wallpaper.bottom);
      label(context, `iOS ${mode.name}: ${sizes.join(' / ')} px`, 24, top + 20, mode.wallpaper.ink);
      let x = 24;
      for (const size of sizes) {
        context.save();
        superellipse(context, x, top + 32 + 180 - size, size);
        context.clip();
        context.drawImage(mode.draw(size), x, top + 32 + 180 - size);
        context.restore();
        x += size + 24;
      }
    });
    save('icon-appearances.png', sheet);
  }

  // The 29 and 64 px icons, pixel for pixel.
  {
    const [sheet, context] = canvas(29 * 10 + 64 * 5 + 72, 64 * 5 + 48);
    context.fillStyle = '#808080';
    context.fillRect(0, 0, sheet.width, sheet.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(downscale(icon, 29), 24, 24, 290, 290);
    context.drawImage(downscale(icon, 64), 24 + 290 + 24, 24, 320, 320);
    save('icon-pixels.png', sheet);
  }

  // Android: the adaptive layers through the launcher masks (AOSP paths on a 100-unit box over the visible 72 dp), and
  // the monochrome layer as a themed icon. Launchers show the center 72 dp of the 108 dp layers.
  const MASKS = {
    circle: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
    squircle: 'M50,0 C10,0 0,10 0,50 0,90 10,100 50,100 90,100 100,90 100,50 100,10 90,0 50,0 Z',
    'rounded square':
      'M50,0L92,0C96.42,0,100,4.58,100,8L100,92C100,96.42,96.42,100,92,100L8,100C3.58,100,0,96.42,0,92L0,8C0,4.42,4.42,0,8,0L50,0Z',
    teardrop: 'M50,0A50,50,0,0,1,100,50L100,85A15,15,0,0,1,85,100L50,100A50,50,0,0,1,0,50A50,50,0,0,1,50,0Z',
  };
  const visible = (layer) => [layer.width / 6, layer.height / 6, (layer.width * 2) / 3, (layer.height * 2) / 3];
  const [layers, layersContext] = canvas(foreground.width);
  layersContext.drawImage(background, 0, 0, layers.width, layers.height);
  layersContext.drawImage(foreground, 0, 0, layers.width, layers.height);
  const THEMED = [
    { name: 'themed, light', background: '#D6E3FF', tint: '#1F3C6E' },
    { name: 'themed, dark', background: '#2A2F3A', tint: '#C9D7F5' },
  ];
  const themed = (theme, size) => {
    const [tile, context] = canvas(size);
    context.fillStyle = theme.background;
    context.fillRect(0, 0, size, size);
    const [glyph, glyphContext] = canvas(size);
    glyphContext.drawImage(downscale(monochrome, size, visible(monochrome)), 0, 0);
    glyphContext.globalCompositeOperation = 'source-in';
    glyphContext.fillStyle = theme.tint;
    glyphContext.fillRect(0, 0, size, size);
    context.drawImage(glyph, 0, 0);
    return tile;
  };
  {
    const androidSizes = [144, 72, 48];
    const cell = androidSizes.reduce((sum, size) => sum + size + 16, 16);
    const columns = [
      ...Object.entries(MASKS).map(([name, path]) => ({ name, path })),
      ...THEMED.map((theme) => ({ ...theme, path: MASKS.circle })),
    ];
    const [sheet, context] = canvas(cell * columns.length, 2 * 196);
    WALLPAPERS.forEach((wallpaper, row) => {
      const top = row * 196;
      vertical(context, 0, top, sheet.width, 196, wallpaper.top, wallpaper.bottom);
      columns.forEach((column, index) => {
        label(context, column.name, index * cell + 16, top + 20, wallpaper.ink);
        let x = index * cell + 16;
        for (const size of androidSizes) {
          const y = top + 36 + 144 - size;
          context.save();
          context.translate(x, y);
          context.scale(size / 100, size / 100);
          context.clip(new Path2D(column.path));
          context.setTransform(1, 0, 0, 1, 0, 0);
          context.drawImage(column.tint ? themed(column, size) : downscale(layers, size, visible(layers)), x, y);
          context.restore();
          x += size + 16;
        }
      });
    });
    save('adaptive.png', sheet);
  }

  // Splash: both phones at 1 pt = 1 px (393 × 852), and Android 12+'s 288 dp canvas with its 192 dp circle.
  {
    const phones = [
      { image: splash, color: '#F4F5F7', ink: '#3A3D44' },
      { image: splashDark, color: '#0A0B0D', ink: '#C9CDD4' },
    ];
    const [sheet, context] = canvas(393 * 2 + 288 + 4 * 24, 852 + 48);
    context.fillStyle = '#5B6069';
    context.fillRect(0, 0, sheet.width, sheet.height);
    const size = input.imageWidth;
    phones.forEach((phone, index) => {
      const x = 24 + index * (393 + 24);
      context.fillStyle = phone.color;
      context.fillRect(x, 24, 393, 852);
      context.drawImage(downscale(phone.image, size), x + (393 - size) / 2, 24 + (852 - size) / 2);
      label(context, `imageWidth ${size}`, x + 12, 44, phone.ink);
      const canvasX = 24 + 2 * (393 + 24);
      const canvasY = 24 + index * (288 + 24);
      context.fillStyle = phone.color;
      context.fillRect(canvasX, canvasY, 288, 288);
      context.drawImage(downscale(phone.image, size), canvasX + (288 - size) / 2, canvasY + (288 - size) / 2);
      context.setLineDash([4, 4]);
      context.strokeStyle = '#E5484D';
      context.beginPath();
      context.arc(canvasX + 144, canvasY + 144, 96, 0, 2 * Math.PI);
      context.stroke();
      context.setLineDash([]);
      label(context, 'Android 12+ 288 dp, 192 dp circle', canvasX + 8, canvasY + 18, phone.ink);
    });
    save('splash.png', sheet);
  }

  // Favicon: 16, 32 and 48 px in light and dark tab strips, then the 16 and 32 px versions enlarged 8 and 4 times.
  {
    const [sheet, context] = canvas(588, 2 * 96);
    const STRIPS = [
      { strip: '#DFE1E5', tab: '#FFFFFF', ink: '#3A3D44' },
      { strip: '#202124', tab: '#35363A', ink: '#C9CDD4' },
    ];
    STRIPS.forEach((strip, row) => {
      const top = row * 96;
      context.fillStyle = strip.strip;
      context.fillRect(0, top, 300, 96);
      context.fillStyle = strip.tab;
      context.fillRect(16, top + 16, 268, 64);
      context.drawImage(downscale(favicon, 16), 32, top + 24);
      label(context, 'X Downloader', 56, top + 36, strip.ink);
      context.drawImage(downscale(favicon, 32), 32, top + 44);
      context.drawImage(favicon, 120, top + 24);
    });
    context.fillStyle = '#808080';
    context.fillRect(300, 0, 288, 192);
    context.imageSmoothingEnabled = false;
    context.drawImage(downscale(favicon, 16), 316, 32, 128, 128);
    context.drawImage(downscale(favicon, 32), 452, 32, 128, 128);
    save('favicon-sheet.png', sheet);
  }
  return sheets;
}

// Render, write and check every output (runs last, so every constant above is initialized).

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage();
  const written = {};
  for (const output of OUTPUTS) {
    const image = decodePng(await renderSvg(page, readFileSync(join(BRAND_DIR, output.svg), 'utf8'), output.size));
    if (output.opaque && image.rgba.some((value, i) => i % 4 === 3 && value !== 255)) {
      throw new Error(`${output.svg} leaves pixels uncovered, so ${output.png} can't be opaque`);
    }
    if (!output.opaque) bleedEdges(image);
    const file = join(IMAGES_DIR, output.png);
    writeFileSync(file, encodePng(image, !output.opaque));
    written[output.png] = readFileSync(file);
    const problems = check(written[output.png], output);
    if (problems.length > 0) process.exitCode = 1;
  }
  if (imageWidth !== SPLASH_IMAGE_WIDTH) {
    console.warn(
      `note: app.config.ts sets the splash imageWidth to ${imageWidth}; the splash masters are framed for ${SPLASH_IMAGE_WIDTH}.`,
    );
  }
  if (previewDir) await writePreviews(page, previewDir, written);
} finally {
  await browser.close();
}
