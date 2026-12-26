export interface TrimBounds {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const alphaBoundsCache = new WeakMap<HTMLImageElement, TrimBounds>();
const opaqueBoundsCache = new WeakMap<HTMLImageElement, TrimBounds>();
const downsampleCache = new Map<string, HTMLCanvasElement>();

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function roundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacing = 0,
): number {
  const chars = Array.from(text);
  let width = 0;
  for (const ch of chars) {
    width += ctx.measureText(ch).width;
  }
  return width + letterSpacing * Math.max(0, chars.length - 1);
}

export function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing = 0,
  align: "left" | "center" | "right" = "left",
): void {
  if (!letterSpacing) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total =
    widths.reduce((acc, w) => acc + w, 0) +
    letterSpacing * Math.max(0, chars.length - 1);
  let cursor = x;
  if (align === "center") cursor = x - total / 2;
  else if (align === "right") cursor = x - total;
  ctx.textAlign = "left";
  chars.forEach((ch, idx) => {
    ctx.fillText(ch, cursor, y);
    cursor += widths[idx] + letterSpacing;
  });
}

export function getOpaqueBounds(
  img: HTMLImageElement | null,
  stripNearWhite = false,
): TrimBounds {
  if (!img) return { sx: 0, sy: 0, sw: 1, sh: 1 };
  const cache = stripNearWhite ? opaqueBoundsCache : alphaBoundsCache;
  const cached = cache.get(img);
  if (cached) return cached;
  try {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    if (!ctx) return { sx: 0, sy: 0, sw: img.width, sh: img.height };
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, img.width, img.height).data;
    let minX = img.width;
    let minY = img.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const idx = (y * img.width + x) * 4;
        const alpha = data[idx + 3];
        if (alpha <= (stripNearWhite ? 14 : 12)) continue;
        if (
          stripNearWhite &&
          data[idx] > 244 &&
          data[idx + 1] > 244 &&
          data[idx + 2] > 244
        ) {
          continue;
        }
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    const result =
      maxX >= minX && maxY >= minY
        ? { sx: minX, sy: minY, sw: maxX - minX + 1, sh: maxY - minY + 1 }
        : { sx: 0, sy: 0, sw: img.width, sh: img.height };
    cache.set(img, result);
    return result;
  } catch {
    return { sx: 0, sy: 0, sw: img.width, sh: img.height };
  }
}

export function renderCrispResized(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  sharpen = 0.25,
  stripNearWhite = false,
): HTMLCanvasElement {
  const bounds = getOpaqueBounds(img, stripNearWhite);
  const outW = Math.max(1, Math.round(targetW));
  const outH = Math.max(1, Math.round(targetH));
  const key = `${img.src || ""}|${outW}x${outH}|${sharpen}|${stripNearWhite}`;
  const cached = downsampleCache.get(key);
  if (cached) return cached;

  let cur = document.createElement("canvas");
  cur.width = bounds.sw;
  cur.height = bounds.sh;
  const c0 = cur.getContext("2d");
  if (c0) {
    c0.imageSmoothingEnabled = true;
    c0.imageSmoothingQuality = "high";
    c0.drawImage(
      img,
      bounds.sx,
      bounds.sy,
      bounds.sw,
      bounds.sh,
      0,
      0,
      bounds.sw,
      bounds.sh,
    );
  }

  while (cur.width * 0.5 > outW && cur.height * 0.5 > outH) {
    const step = document.createElement("canvas");
    step.width = Math.max(outW, Math.round(cur.width * 0.5));
    step.height = Math.max(outH, Math.round(cur.height * 0.5));
    const sctx = step.getContext("2d");
    if (sctx) {
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(cur, 0, 0, step.width, step.height);
    }
    cur = step;
  }

  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const octx = out.getContext("2d");
  if (octx) {
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(cur, 0, 0, outW, outH);
    if (sharpen > 0 && outW > 16 && outH > 16) {
      const imgData = octx.getImageData(0, 0, outW, outH);
      const src = imgData.data;
      const dst = new Uint8ClampedArray(src);
      const centerWeight = 1 + 4 * sharpen;
      for (let y = 1; y < outH - 1; y++) {
        for (let x = 1; x < outW - 1; x++) {
          const i = (y * outW + x) * 4;
          if (src[i + 3] < 8) continue;
          const top = ((y - 1) * outW + x) * 4;
          const bottom = ((y + 1) * outW + x) * 4;
          const left = (y * outW + x - 1) * 4;
          const right = (y * outW + x + 1) * 4;
          for (let ch = 0; ch < 3; ch++) {
            dst[i + ch] = Math.min(
              255,
              Math.max(
                0,
                src[i + ch] * centerWeight -
                  (src[top + ch] + src[bottom + ch] + src[left + ch] + src[right + ch]) *
                    sharpen,
              ),
            );
          }
        }
      }
      imgData.data.set(dst);
      octx.putImageData(imgData, 0, 0);
    }
  }

  if (downsampleCache.size > 48) downsampleCache.clear();
  downsampleCache.set(key, out);
  return out;
}

export function downscaleCanvas(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
): HTMLCanvasElement {
  const outW = Math.max(1, Math.round(targetW));
  const outH = Math.max(1, Math.round(targetH));
  let cur = source;
  while (cur.width * 0.5 > outW && cur.height * 0.5 > outH) {
    const next = document.createElement("canvas");
    next.width = Math.max(outW, Math.round(cur.width * 0.5));
    next.height = Math.max(outH, Math.round(cur.height * 0.5));
    const ctx = next.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(cur, 0, 0, next.width, next.height);
    }
    cur = next;
  }
  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cur, 0, 0, outW, outH);
  }
  return out;
}

export function drawAlignmentMarks(
  ctx: CanvasRenderingContext2D,
  width: number,
  slotY: number,
  strokeColor: string,
): void {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, slotY - 14);
  ctx.lineTo(64, slotY + 14);
  ctx.moveTo(50, slotY);
  ctx.lineTo(78, slotY);
  ctx.moveTo(width - 64, slotY - 14);
  ctx.lineTo(width - 64, slotY + 14);
  ctx.moveTo(width - 64 - 14, slotY);
  ctx.lineTo(width - 64 + 14, slotY);
  ctx.stroke();
  ctx.restore();
}

export function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seedText: string,
  color: string,
): void {
  let seed = 0x811c9dc5;
  const str = seedText || "HT-S1-0001";
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 0x1000193) >>> 0;
  }
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };

  ctx.save();
  ctx.fillStyle = color;
  const guard = [2, 1, 2, 1, 2];
  let cx = x;
  const drawGuard = (bars: number[]) => {
    bars.forEach((b, idx) => {
      if (idx % 2 === 0) ctx.fillRect(cx, y, 2.2 * b, h);
      cx += 2.2 * b;
    });
  };
  drawGuard(guard);
  cx += 4;
  const end = x + w - 22;
  while (cx < end) {
    const barW = (Math.floor(3 * rand()) + 1) * 2.6;
    const gapW = (Math.floor(3 * rand()) + 1) * 2.2;
    if (cx + barW > end) break;
    ctx.fillRect(cx, y, barW, h);
    cx += barW + gapW;
  }
  cx = end + 3;
  drawGuard(guard);
  ctx.restore();
}

export function drawNfcWaves(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(0, size / 2, (size * i) / 3.4, -0.34 * Math.PI, 0.34 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHandSignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 280, h / 76);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(6, 54);
  ctx.bezierCurveTo(18, 28, 30, 8, 36, 12);
  ctx.bezierCurveTo(42, 16, 26, 48, 24, 58);
  ctx.bezierCurveTo(36, 42, 50, 14, 56, 14);
  ctx.bezierCurveTo(60, 14, 50, 52, 54, 54);
  ctx.bezierCurveTo(60, 56, 70, 34, 78, 36);
  ctx.bezierCurveTo(84, 38, 76, 52, 86, 50);
  ctx.bezierCurveTo(96, 48, 102, 24, 108, 24);
  ctx.bezierCurveTo(112, 24, 104, 58, 98, 66);
  ctx.bezierCurveTo(92, 72, 106, 44, 126, 42);
  ctx.bezierCurveTo(140, 40, 144, 18, 148, 16);
  ctx.bezierCurveTo(152, 14, 142, 50, 150, 50);
  ctx.bezierCurveTo(160, 50, 174, 36, 182, 40);
  ctx.bezierCurveTo(190, 44, 182, 52, 198, 48);
  ctx.bezierCurveTo(222, 42, 248, 38, 270, 36);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(116, 62);
  ctx.bezierCurveTo(168, 56, 218, 52, 260, 50);
  ctx.stroke();
  ctx.restore();
}

export function loadImageAsync(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function parseCssColorRgb(
  color: string,
  fallback: [number, number, number] = [1, 1, 1],
): [number, number, number] {
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = color;
    const val = ctx.fillStyle;
    if (val.startsWith("#")) {
      const n = parseInt(val.slice(1), 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    const nums = val.match(/[\d.]+/g);
    if (!nums || nums.length < 3) return fallback;
    return [Number(nums[0]) / 255, Number(nums[1]) / 255, Number(nums[2]) / 255];
  } catch {
    return fallback;
  }
}

export function rgbTupleToRgba(rgb: [number, number, number], alpha = 1): string {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha})`;
}
