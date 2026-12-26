import {
  CARD_THEMES,
  CardData,
  FinishId,
  HackathonBrandConfig,
  LanyardSettings,
  MetalId,
  ThemePalette,
} from "../config/hackathonConfig";
import {
  downscaleCanvas,
  drawTrackedText,
  getOpaqueBounds,
  loadImageAsync,
  renderCrispResized,
  roundedRectPath,
  roundedRectSubpath,
} from "./canvasHelpers";
import {
  BrandImages,
  drawCardBack,
  drawCardFront,
  drawEventMark,
  drawMiniSponsorSquare,
  drawStrapTexture,
} from "./cardRenderer";
import { GifEncoder, buildMedianCutPalette } from "./gifEncoder";

const FONT_SANS =
  '"Geist", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
const FONT_MONO =
  '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

let matteGrainCanvas: HTMLCanvasElement | null = null;
let brushedMetalCanvas: HTMLCanvasElement | null = null;

function getMatteGrainCanvas(): HTMLCanvasElement {
  if (matteGrainCanvas) return matteGrainCanvas;
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(96, 96);
    let seed = 1337;
    const rand = () =>
      ((seed = (Math.imul(seed, 1664525) + 0x3c6ef35f) >>> 0) / 0x100000000);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (rand() - 0.5) * 60;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    ctx.putImageData(img, 0, 0);
  }
  matteGrainCanvas = c;
  return c;
}

function getBrushedMetalCanvas(): HTMLCanvasElement {
  if (brushedMetalCanvas) return brushedMetalCanvas;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    let seed = 4242;
    const rand = () =>
      ((seed = (Math.imul(seed, 1664525) + 0x3c6ef35f) >>> 0) / 0x100000000);
    for (let y = 0; y < 128; y++) {
      const bright = rand() > 0.5;
      const alpha = 0.025 + 0.06 * rand();
      ctx.fillStyle = bright
        ? `rgba(255,255,255,${alpha})`
        : `rgba(15,23,42,${alpha})`;
      ctx.fillRect(0, y, 256, 1);
      if (rand() > 0.65) {
        const sx = Math.floor(256 * rand());
        const sw = 30 + Math.floor(140 * rand());
        ctx.fillStyle = bright ? "rgba(255,255,255,0.09)" : "rgba(15,23,42,0.08)";
        ctx.fillRect(sx, y, sw, 1);
      }
    }
  }
  brushedMetalCanvas = c;
  return c;
}

const METAL_SHADES: Record<
  MetalId,
  { base: string; light: string; mid: string; dark: string; edge: string }
> = {
  silver: {
    base: "#cfd4dc",
    light: "#f5f7fa",
    mid: "#9aa2af",
    dark: "#4f5561",
    edge: "rgba(255, 255, 255, 0.55)",
  },
  gold: {
    base: "#ddb15c",
    light: "#f8e3ab",
    mid: "#b68534",
    dark: "#634315",
    edge: "rgba(255, 238, 188, 0.55)",
  },
  graphite: {
    base: "#4e525c",
    light: "#868b96",
    mid: "#383b43",
    dark: "#191b20",
    edge: "rgba(210, 216, 228, 0.35)",
  },
};

function drawFinishOverlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  finish: FinishId,
  phase = 0,
): void {
  if (!finish || finish === "default") return;
  const shift = phase * w * 0.16;

  if (finish === "holographic") {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    const g = ctx.createLinearGradient(x - 0.1 * w + shift, y, x + 1.1 * w + shift, y + h);
    g.addColorStop(0, "rgba(116, 224, 255, 0.42)");
    g.addColorStop(0.18, "rgba(148, 178, 255, 0.36)");
    g.addColorStop(0.36, "rgba(232, 146, 255, 0.38)");
    g.addColorStop(0.52, "rgba(255, 168, 206, 0.36)");
    g.addColorStop(0.68, "rgba(255, 232, 152, 0.32)");
    g.addColorStop(0.84, "rgba(138, 248, 212, 0.38)");
    g.addColorStop(1, "rgba(116, 224, 255, 0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const g2 = ctx.createLinearGradient(
      x - 0.25 * w + 1.6 * shift,
      y + 0.1 * h,
      x + 0.95 * w + 1.6 * shift,
      y + 0.9 * h,
    );
    g2.addColorStop(0, "rgba(0,0,0,0)");
    g2.addColorStop(0.24, "rgba(90, 220, 255, 0.22)");
    g2.addColorStop(0.34, "rgba(255, 150, 230, 0.28)");
    g2.addColorStop(0.42, "rgba(255, 245, 170, 0.22)");
    g2.addColorStop(0.52, "rgba(120, 255, 215, 0.20)");
    g2.addColorStop(0.66, "rgba(0,0,0,0)");
    g2.addColorStop(0.78, "rgba(180, 140, 255, 0.20)");
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    ctx.save();
    const cw = w / 6;
    const ch = h / 9;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 6; c++) {
        const raw = 43758.5453 * Math.sin(12.9898 * r + 78.233 * c);
        const rnd = raw - Math.floor(raw);
        if (rnd < 0.45) continue;
        const px = x + c * cw + rnd * cw * 0.5;
        const py = y + r * ch + ((7 * rnd) % 1) * ch * 0.5;
        const alpha = 0.06 + (rnd - 0.45) * 0.2;
        ctx.fillStyle =
          rnd > 0.8
            ? `rgba(255,255,255,${alpha + 0.08})`
            : rnd > 0.68
              ? `rgba(255,140,235,${alpha})`
              : `rgba(100,230,255,${alpha})`;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 0.65 * cw, py - 0.22 * ch);
        ctx.lineTo(px + 0.28 * cw, py + 0.48 * ch);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    const stars: [number, number, number][] = [
      [0.18, 0.24, 9],
      [0.78, 0.16, 7],
      [0.84, 0.56, 10],
      [0.26, 0.68, 8],
      [0.64, 0.82, 7],
    ];
    for (const [fx, fy, sr] of stars) {
      const sx = x + fx * w + 0.25 * shift;
      const sy = y + fy * h;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.quadraticCurveTo(sx, sy, sx + sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + sr);
      ctx.quadraticCurveTo(sx, sy, sx - sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - sr);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (finish === "metallic") {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    const g = ctx.createLinearGradient(x + 0.9 * shift, y, x + w + 0.9 * shift, y + h);
    g.addColorStop(0, "rgba(176, 185, 198, 0.88)");
    g.addColorStop(0.24, "rgba(232, 237, 244, 0.96)");
    g.addColorStop(0.46, "rgba(162, 172, 186, 0.86)");
    g.addColorStop(0.68, "rgba(224, 230, 238, 0.95)");
    g.addColorStop(1, "rgba(154, 164, 178, 0.84)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    ctx.save();
    const pat = ctx.createPattern(getBrushedMetalCanvas(), "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const spec = ctx.createLinearGradient(
      x - 0.15 * w + 1.4 * shift,
      y,
      x + 0.85 * w + 1.4 * shift,
      y + 0.7 * h,
    );
    spec.addColorStop(0, "rgba(255, 255, 255, 0)");
    spec.addColorStop(0.32, "rgba(255, 255, 255, 0.22)");
    spec.addColorStop(0.44, "rgba(255, 255, 255, 0.04)");
    spec.addColorStop(0.62, "rgba(220, 232, 248, 0.18)");
    spec.addColorStop(0.76, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = spec;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }

  if (finish === "matte") {
    ctx.save();
    const mg = ctx.createLinearGradient(x, y, x, y + h);
    mg.addColorStop(0, "rgba(255, 255, 255, 0.05)");
    mg.addColorStop(0.55, "rgba(15, 23, 42, 0.03)");
    mg.addColorStop(1, "rgba(15, 23, 42, 0.09)");
    ctx.fillStyle = mg;
    ctx.fillRect(x, y, w, h);
    const pat = ctx.createPattern(getMatteGrainCanvas(), "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
    return;
  }

  // Glossy
  ctx.save();
  const gl = ctx.createLinearGradient(x + 1.2 * shift, y, x + 0.95 * w + 1.2 * shift, y + 0.72 * h);
  gl.addColorStop(0, "rgba(255, 255, 255, 0.24)");
  gl.addColorStop(0.26, "rgba(255, 255, 255, 0.08)");
  gl.addColorStop(0.285, "rgba(255, 255, 255, 0.42)");
  gl.addColorStop(0.42, "rgba(255, 255, 255, 0.14)");
  gl.addColorStop(0.45, "rgba(255, 255, 255, 0)");
  gl.addColorStop(0.84, "rgba(15, 23, 42, 0.04)");
  gl.addColorStop(1, "rgba(15, 23, 42, 0.09)");
  ctx.fillStyle = gl;
  ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = "multiply";
  const mult = ctx.createLinearGradient(x, y, x + w, y + h);
  mult.addColorStop(0, "rgba(255, 255, 255, 1)");
  mult.addColorStop(0.7, "rgba(246, 248, 252, 0.98)");
  mult.addColorStop(1, "rgba(226, 232, 244, 0.94)");
  ctx.fillStyle = mult;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawHangingCard(
  ctx: CanvasRenderingContext2D,
  cardCanvas: HTMLCanvasElement,
  strapCanvas: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  topLimit: number,
  orientation: "portrait" | "landscape",
  settings: LanyardSettings,
  strapPhaseY = topLimit,
  finishPhase = 0,
): void {
  const unitW = orientation === "landscape" ? 2.25 : 1.6;
  const unitH = orientation === "landscape" ? 1.6 : 2.25;
  const scale = w / unitW;
  const strapW = 0.36 * Math.min(1.4, Math.max(0.55, settings.strapWidth ?? 0.84)) * scale;
  const ringRX = 0.095 * scale * 0.62;
  const ringRY = 0.095 * scale;
  const ringStroke = Math.max(5, 0.014 * scale * 2);
  const collarR = 0.036 * scale;
  const claspH = 0.15 * scale;
  const claspW = 1.16 * strapW;

  const centerX = x + w / 2;
  const slotCenterY = y + (0.13 / unitH) * h;
  const ringCenterY = y + (0.055 / unitH) * h;
  const collarY = ringCenterY - ringRY;
  const claspCenterY = collarY - (collarR + claspH / 2 - 0.004 * scale);
  const claspTop = claspCenterY - claspH / 2;
  const claspBottom = claspCenterY + claspH / 2;
  const strapEndY = claspCenterY + 0.12 * claspH;
  const strapLeft = centerX - strapW / 2;
  const strapSpan = Math.max(20, strapEndY - topLimit);
  const metal = METAL_SHADES[settings.metal] || METAL_SHADES.silver;

  // Back arc of split ring
  ctx.save();
  ctx.strokeStyle = metal.dark;
  ctx.lineWidth = ringStroke;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(centerX, ringCenterY, ringRX, ringRY, 0, 0.52 * Math.PI, 1.48 * Math.PI);
  ctx.stroke();
  ctx.restore();

  // Card body + shadows + bevel + finish
  const cornerR =
    ((0.03 + (0.2 * Math.min(unitW, unitH) - 0.03) * Math.min(1, Math.max(0, settings.cornerRadius ?? 0.3))) /
      unitW) *
    w;
  const slotW = (0.34 / unitW) * w;
  const slotH = (0.07 / unitH) * h;
  const slotX = x + (w - slotW) / 2;
  const slotTop = y + (0.13 / unitH) * h - slotH / 2;
  const slotR = slotH / 2;

  const cardShapePath = () => {
    ctx.beginPath();
    roundedRectSubpath(ctx, x, y, w, h, cornerR);
    roundedRectSubpath(ctx, slotX, slotTop, slotW, slotH, slotR);
  };

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
  ctx.shadowBlur = 92;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 48;
  ctx.fillStyle = "#000000";
  cardShapePath();
  ctx.fill("evenodd");
  ctx.restore();

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "#000000";
  cardShapePath();
  ctx.fill("evenodd");
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  roundedRectSubpath(ctx, x, y + 3, w, h, cornerR);
  roundedRectSubpath(ctx, slotX, slotTop + 3, slotW, slotH, slotR);
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fill("evenodd");
  ctx.restore();

  ctx.save();
  cardShapePath();
  ctx.clip("evenodd");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cardCanvas, x, y, w, h);
  drawFinishOverlay(ctx, x, y, w, h, settings.finish, finishPhase);
  ctx.restore();

  ctx.save();
  const rimGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  if (settings.finish === "holographic") {
    rimGrad.addColorStop(0, "rgba(150, 235, 255, 0.78)");
    rimGrad.addColorStop(0.45, "rgba(255, 170, 240, 0.6)");
    rimGrad.addColorStop(1, "rgba(150, 255, 220, 0.66)");
  } else if (settings.finish === "metallic") {
    rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.74)");
    rimGrad.addColorStop(0.5, "rgba(180, 192, 208, 0.34)");
    rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.56)");
  } else if (settings.finish === "matte") {
    rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.08)");
  } else if (settings.finish === "default") {
    rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
    rimGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.08)");
    rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.14)");
  } else {
    rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.62)");
    rimGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.16)");
    rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.34)");
  }
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = settings.finish === "matte" || settings.finish === "default" ? 1.5 : 2.2;
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, cornerR);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.38)";
  ctx.lineWidth = 2;
  roundedRectPath(ctx, slotX, slotTop, slotW, slotH, slotR);
  ctx.stroke();
  ctx.restore();

  // Ring inside slot
  ctx.save();
  roundedRectPath(ctx, x + (w - slotW) / 2, slotCenterY - slotH / 2, slotW, slotH, slotR);
  ctx.clip();
  ctx.strokeStyle = metal.mid;
  ctx.lineWidth = ringStroke;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(centerX, ringCenterY, ringRX, ringRY, 0, 0.52 * Math.PI, 1.48 * Math.PI);
  ctx.stroke();
  ctx.restore();

  // Strap drop shadow + tiled strap texture
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.56)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#000000";
  ctx.fillRect(strapLeft, topLimit, strapW, strapSpan);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(strapLeft, topLimit, strapW, strapSpan);
  ctx.clip();
  const tileH = strapW * (strapCanvas.width / Math.max(1, strapCanvas.height));
  let sy = strapPhaseY + (claspTop - strapPhaseY) * 0.52 - 0.25 * tileH;
  while (sy > topLimit) sy -= tileH;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  while (sy < strapEndY) {
    ctx.save();
    ctx.translate(strapLeft + strapW, sy);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(strapCanvas, 0, 0, tileH + 0.5, strapW);
    ctx.restore();
    sy += tileH;
  }

  const strapShade = ctx.createLinearGradient(strapLeft, 0, strapLeft + strapW, 0);
  strapShade.addColorStop(0, "rgba(0,0,0,0.24)");
  strapShade.addColorStop(0.14, "rgba(255,255,255,0.14)");
  strapShade.addColorStop(0.42, "rgba(255,255,255,0.03)");
  strapShade.addColorStop(0.74, "rgba(0,0,0,0.03)");
  strapShade.addColorStop(0.92, "rgba(255,255,255,0.08)");
  strapShade.addColorStop(1, "rgba(0,0,0,0.26)");
  ctx.fillStyle = strapShade;
  ctx.fillRect(strapLeft, topLimit, strapW, strapSpan);

  const topVignette = ctx.createLinearGradient(0, topLimit, 0, topLimit + 58);
  topVignette.addColorStop(0, "rgba(0,0,0,0.48)");
  topVignette.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topVignette;
  ctx.fillRect(strapLeft, topLimit, strapW, 58);

  const bottomShadow = ctx.createLinearGradient(0, claspTop - 26, 0, claspTop + 2);
  bottomShadow.addColorStop(0, "rgba(0,0,0,0)");
  bottomShadow.addColorStop(1, "rgba(0,0,0,0.34)");
  ctx.fillStyle = bottomShadow;
  ctx.fillRect(strapLeft, claspTop - 26, strapW, 28);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(strapLeft + 0.5, topLimit);
  ctx.lineTo(strapLeft + 0.5, claspTop);
  ctx.moveTo(strapLeft + strapW - 0.5, topLimit);
  ctx.lineTo(strapLeft + strapW - 0.5, claspTop);
  ctx.stroke();
  ctx.restore();

  // Front half of split ring
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.42)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  const ringGrad = ctx.createLinearGradient(
    centerX - ringRX,
    ringCenterY - ringRY,
    centerX + ringRX,
    ringCenterY + ringRY,
  );
  ringGrad.addColorStop(0, metal.light);
  ringGrad.addColorStop(0.32, metal.base);
  ringGrad.addColorStop(0.6, metal.dark);
  ringGrad.addColorStop(0.85, metal.light);
  ringGrad.addColorStop(1, metal.mid);
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = ringStroke;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(centerX, ringCenterY, ringRX, ringRY, 0, -0.52 * Math.PI, 0.56 * Math.PI);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = metal.edge;
  ctx.lineWidth = Math.max(1.5, 0.24 * ringStroke);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(centerX, ringCenterY, ringRX, ringRY, 0, -0.36 * Math.PI, 0.32 * Math.PI);
  ctx.stroke();
  ctx.restore();

  // Collar + Clasp
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.38)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  const colGrad = ctx.createLinearGradient(
    centerX - collarR,
    collarY - collarR,
    centerX + collarR,
    collarY + collarR,
  );
  colGrad.addColorStop(0, metal.light);
  colGrad.addColorStop(0.45, metal.base);
  colGrad.addColorStop(1, metal.dark);
  ctx.strokeStyle = colGrad;
  ctx.lineWidth = Math.max(5, 0.011 * scale * 2);
  ctx.beginPath();
  ctx.arc(centerX, collarY, collarR, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();

  const claspLeft = centerX - claspW / 2;
  const claspRadius = Math.min(12, 0.2 * claspH);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.54)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  roundedRectPath(ctx, claspLeft, claspTop, claspW, claspH, claspRadius);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, claspLeft, claspTop, claspW, claspH, claspRadius);
  const cxGrad = ctx.createLinearGradient(claspLeft, 0, claspLeft + claspW, 0);
  cxGrad.addColorStop(0, metal.dark);
  cxGrad.addColorStop(0.14, metal.light);
  cxGrad.addColorStop(0.32, metal.base);
  cxGrad.addColorStop(0.55, metal.light);
  cxGrad.addColorStop(0.76, metal.mid);
  cxGrad.addColorStop(0.92, metal.light);
  cxGrad.addColorStop(1, metal.dark);
  ctx.fillStyle = cxGrad;
  ctx.fill();
  const cyGrad = ctx.createLinearGradient(0, claspTop, 0, claspBottom);
  cyGrad.addColorStop(0, "rgba(255,255,255,0.34)");
  cyGrad.addColorStop(0.2, "rgba(255,255,255,0.04)");
  cyGrad.addColorStop(0.72, "rgba(0,0,0,0.14)");
  cyGrad.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = cyGrad;
  ctx.fill();

  const grooveY = claspTop + 0.24 * claspH;
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(claspLeft + 6, grooveY, claspW - 12, 2);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(claspLeft + 6, grooveY + 2, claspW - 12, 1.5);
  ctx.strokeStyle = metal.edge;
  ctx.lineWidth = 1.5;
  roundedRectPath(ctx, claspLeft + 0.75, claspTop + 0.75, claspW - 1.5, claspH - 1.5, claspRadius);
  ctx.stroke();
  ctx.restore();
}

interface PosterScene {
  orientation: "portrait" | "landscape";
  isLand: boolean;
  W: number;
  H: number;
  padX: number;
  cardW: number;
  cardH: number;
  frontX: number;
  backX: number;
  cardY: number;
  theme: ThemePalette;
  accent: string;
  frontCanvas: HTMLCanvasElement;
  backCanvas: HTMLCanvasElement;
  strapCanvas: HTMLCanvasElement;
  partnerEntries: { id: string; name: string; img: HTMLImageElement | null }[];
  brand: HackathonBrandConfig;
  images: BrandImages;
}

async function preparePosterScene(params: {
  cardData: CardData;
  settings: LanyardSettings;
  brand: HackathonBrandConfig;
  images: BrandImages;
  photo: HTMLImageElement | null;
}): Promise<PosterScene> {
  const { cardData, settings, brand, images, photo } = params;
  if (document.fonts?.ready) await document.fonts.ready;

  const orientation = settings.orientation === "landscape" ? "landscape" : "portrait";
  const isLand = orientation === "landscape";
  const fW = isLand ? 2880 : 2048;
  const fH = isLand ? 2048 : 2880;

  const frontCanvas = document.createElement("canvas");
  drawCardFront(frontCanvas, cardData, orientation, photo, brand, images);
  const backCanvas = document.createElement("canvas");
  drawCardBack(backCanvas, cardData, orientation, brand, images);
  const strapCanvas = document.createElement("canvas");
  drawStrapTexture(strapCanvas, cardData, brand, images);

  const partnerEntries = await Promise.all(
    brand.partners.map(async (p) => ({
      id: p.id,
      name: p.name,
      img: p.logoUrl ? await loadImageAsync(p.logoUrl) : null,
    })),
  );

  const W = isLand ? 2800 : 2400;
  const H = isLand ? 1800 : 1988;
  const cardW = isLand ? 1080 : 720;
  const cardH = Math.round((cardW * fH) / fW);
  const gap = isLand ? 180 : 240;
  const frontX = (W - (2 * cardW + gap)) / 2;

  return {
    orientation,
    isLand,
    W,
    H,
    padX: isLand ? 110 : 100,
    cardW,
    cardH,
    frontX,
    backX: frontX + cardW + gap,
    cardY: isLand ? 642 : 602,
    theme: CARD_THEMES[cardData.theme] || CARD_THEMES.ice,
    accent: cardData.accent || "#1b73e8",
    frontCanvas,
    backCanvas,
    strapCanvas,
    partnerEntries,
    brand,
    images,
  };
}

function drawPartnersStrip(
  ctx: CanvasRenderingContext2D,
  scene: PosterScene,
  x: number,
  y: number,
  w: number,
  h: number,
  finish: FinishId,
): void {
  const { theme, accent, partnerEntries } = scene;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.54)";
  ctx.shadowBlur = 52;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = "#000000";
  roundedRectPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 16);
  ctx.clip();
  ctx.fillStyle = theme.strapBg || "#f4f6fa";
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = "rgba(15, 23, 42, 0.025)";
  for (let sy = y; sy < y + h; sy += 5) ctx.fillRect(x, sy, w, 1.5);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.42;
  for (let sx = x + 16; sx < x + w - 16; sx += 24) {
    ctx.fillRect(sx, y + 11, 13, 2.5);
    ctx.fillRect(sx, y + h - 13.5, 13, 2.5);
  }
  ctx.globalAlpha = 1;

  if (partnerEntries.length > 0) {
    const innerW = Math.max(120, w - 104);
    const items = partnerEntries.map((p) => {
      if (p.img && p.img.width > 0 && p.img.height > 0) {
        const b = getOpaqueBounds(p.img, true);
        const lh = 0.45 * h;
        return { ...p, bounds: b, lw: lh * (b.sw / Math.max(1, b.sh)), lh };
      }
      ctx.save();
      ctx.font = `600 ${Math.round(h * 0.24)}px ${FONT_SANS}`;
      const tw = ctx.measureText(p.name).width;
      ctx.restore();
      return { ...p, bounds: null, lw: tw + h * 0.28 + 20, lh: h * 0.44 };
    });

    const sumW = items.reduce((a, b) => a + b.lw, 0);
    const minGap = 44 * Math.max(0, items.length - 1);
    const scale = sumW + minGap > innerW ? (innerW - minGap) / Math.max(1, sumW) : 1;
    const scaled = items.map((item) => ({
      ...item,
      dw: item.lw * scale,
      dh: item.lh * scale,
    }));
    const totalUsed = scaled.reduce((a, b) => a + b.dw, 0);
    const gap =
      scaled.length > 1 ? Math.max(28.6, (innerW - totalUsed) / (scaled.length - 1)) : 0;
    let cx = x + (w - (totalUsed + gap * Math.max(0, scaled.length - 1))) / 2;

    ctx.save();
    scaled.forEach((item, idx) => {
      if (item.img && item.bounds) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        const crisp = renderCrispResized(item.img, item.dw * 2, item.dh * 2, 0.24, true);
        ctx.drawImage(crisp, cx, y + (h - item.dh) / 2, item.dw, item.dh);
        ctx.restore();
      } else {
        const badgeSz = Math.max(12, Math.round(item.dh * 0.45));
        const by = y + (h - badgeSz) / 2;
        drawMiniSponsorSquare(ctx, cx + 4, by, badgeSz, accent);
        ctx.fillStyle = "#0f172a";
        ctx.font = `600 ${Math.max(14, Math.round(h * 0.22 * scale))}px ${FONT_SANS}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(item.name, cx + 4 + badgeSz + 10, y + h / 2 + 1);
      }
      cx += item.dw;
      if (idx < scaled.length - 1) {
        const divX = Math.round(cx + gap / 2);
        const divH = Math.round(0.34 * h);
        ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
        ctx.fillRect(divX, y + (h - divH) / 2, 1.5, divH);
        cx += gap;
      }
    });
    ctx.restore();
  }

  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, "rgba(255,255,255,0.16)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.02)");
  grad.addColorStop(0.5, "rgba(0,0,0,0)");
  grad.addColorStop(0.84, "rgba(0,0,0,0.05)");
  grad.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const sheen = ctx.createLinearGradient(x, y, x + w, y + h);
  if (finish === "holographic") {
    sheen.addColorStop(0, "rgba(180,210,255,0.08)");
    sheen.addColorStop(0.5, "rgba(255,210,240,0.05)");
    sheen.addColorStop(1, "rgba(190,255,230,0.06)");
  } else {
    sheen.addColorStop(0, "rgba(255,255,255,0.06)");
    sheen.addColorStop(0.45, "rgba(255,255,255,0)");
    sheen.addColorStop(1, "rgba(0,0,0,0.08)");
  }
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.24)";
  ctx.lineWidth = 1.5;
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 16);
  ctx.stroke();
  ctx.restore();
}

function drawPosterBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: PosterScene,
  settings: LanyardSettings,
): void {
  const { isLand, W, H, padX, cardW, frontX, backX, cardY, theme, accent, brand, images } =
    scene;

  ctx.fillStyle = "#090b0f";
  ctx.fillRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(0.5 * W, 0.36 * H, 120, 0.5 * W, 0.48 * H, 0.62 * W);
  bg.addColorStop(0, "#1a1f2b");
  bg.addColorStop(0.55, "#0e1118");
  bg.addColorStop(1, "#08090c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(0.3 * W, 0.32 * H, 80, 0.3 * W, 0.32 * H, 920);
  glow.addColorStop(0, "rgba(27, 115, 232, 0.11)");
  glow.addColorStop(1, "rgba(27, 115, 232, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.025)";
  ctx.lineWidth = 1;
  for (let gx = 140; gx < W; gx += 140) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 140; gy < H; gy += 140) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Top center event emblem between the two hanging straps
  const unitScale = cardW / (isLand ? 2.25 : 1.6);
  const strapW = 0.36 * Math.min(1.4, Math.max(0.55, settings.strapWidth ?? 0.84)) * unitScale;
  const centerGap = Math.max(120, backX + cardW / 2 - (frontX + cardW / 2) - strapW);
  const headH = cardY - Math.round(0.22 * unitScale);
  const boxW = Math.min(isLand ? 760 : 620, Math.max(240, centerGap - 100));
  const boxH = Math.min(isLand ? 280 : 240, Math.max(120, headH - 120));
  drawEventMark(
    ctx,
    (W - boxW) / 2,
    Math.round(0.52 * headH - boxH / 2),
    boxW,
    boxH,
    brand,
    accent,
    true,
    images.eventLogo,
  );

  // Front / Back labels
  const drawSideLabel = (cx: number, title: string, tag: string, ly: number) => {
    ctx.textBaseline = "middle";
    ctx.font = `500 22px ${FONT_SANS}`;
    const w1 = ctx.measureText(title).width;
    ctx.font = `500 18px ${FONT_MONO}`;
    const chars = Array.from(tag);
    const w2 =
      chars.reduce((a, c) => a + ctx.measureText(c).width, 0) +
      1.5 * Math.max(0, chars.length - 1);
    let lx = cx - (w1 + 16 + 7 + 16 + w2) / 2;
    ctx.font = `500 22px ${FONT_SANS}`;
    ctx.fillStyle = "#e6e9ef";
    ctx.textAlign = "left";
    ctx.fillText(title, lx, ly);
    lx += w1 + 16;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(lx + 3.5, ly, 3.5, 0, 2 * Math.PI);
    ctx.fill();
    lx += 23;
    ctx.fillStyle = "#7e8798";
    ctx.font = `500 18px ${FONT_MONO}`;
    drawTrackedText(ctx, tag, lx, ly + 1, 1.5, "left");
  };

  const labelY = isLand ? 1466 : 1668;
  drawSideLabel(frontX + cardW / 2, "Front", theme.label.toUpperCase(), labelY);
  drawSideLabel(backX + cardW / 2, "Back", (settings.finish || "DEFAULT").toUpperCase(), labelY);

  if (brand.partners.length > 0) {
    drawPartnersStrip(
      ctx,
      scene,
      padX,
      isLand ? 1538 : 1732,
      W - 2 * padX,
      isLand ? 164 : 148,
      settings.finish,
    );
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e6e9ef";
    ctx.font = `500 22px ${FONT_SANS}`;
    drawTrackedText(
      ctx,
      brand.partnersStripTitle || "Proud Partners",
      W / 2,
      isLand ? 1746 : 1924,
      0.8,
      "center",
    );
  }
}

function drawCardPair(
  ctx: CanvasRenderingContext2D,
  scene: PosterScene,
  settings: LanyardSettings,
  angleFront = 0,
  angleBack = 0,
  topLimit = 0,
  maxTilt = 0.028,
): void {
  const { frontCanvas, backCanvas, strapCanvas, frontX, backX, cardY, cardW, cardH, orientation } =
    scene;
  const fcx = frontX + cardW / 2;
  const bcx = backX + cardW / 2;

  ctx.save();
  if (angleFront !== 0) {
    ctx.translate(fcx, 0);
    ctx.rotate(angleFront);
    ctx.translate(-fcx, 0);
  }
  drawHangingCard(
    ctx,
    frontCanvas,
    strapCanvas,
    frontX,
    cardY,
    cardW,
    cardH,
    topLimit,
    orientation,
    settings,
    0,
    maxTilt > 0 ? angleFront / maxTilt : 0,
  );
  ctx.restore();

  ctx.save();
  if (angleBack !== 0) {
    ctx.translate(bcx, 0);
    ctx.rotate(angleBack);
    ctx.translate(-bcx, 0);
  }
  drawHangingCard(
    ctx,
    backCanvas,
    strapCanvas,
    backX,
    cardY,
    cardW,
    cardH,
    topLimit,
    orientation,
    settings,
    0,
    maxTilt > 0 ? angleBack / maxTilt : 0,
  );
  ctx.restore();
}

export async function downloadPosterPng(params: {
  cardData: CardData;
  settings: LanyardSettings;
  brand: HackathonBrandConfig;
  images: BrandImages;
  photo: HTMLImageElement | null;
}): Promise<string> {
  const scene = await preparePosterScene(params);
  const canvas = document.createElement("canvas");
  canvas.width = scene.W;
  canvas.height = scene.H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  drawPosterBackdrop(ctx, scene, params.settings);
  drawCardPair(ctx, scene, params.settings, 0, 0, 0);

  const slug = (params.cardData.passId || "id-card")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");
  const filename = `hackathon-id-${slug}.png`;

  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("Failed to encode PNG"));
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, "image/png");
  });
  return filename;
}

export async function downloadAnimatedGif(
  params: {
    cardData: CardData;
    settings: LanyardSettings;
    brand: HackathonBrandConfig;
    images: BrandImages;
    photo: HTMLImageElement | null;
  },
  onProgress?: (pct: number) => void,
): Promise<string> {
  const scene = await preparePosterScene(params);
  const scale = 0.7;
  const gifW = Math.round(scene.W * scale);
  const gifH = Math.round(scene.H * scale);

  const bgFull = document.createElement("canvas");
  bgFull.width = scene.W;
  bgFull.height = scene.H;
  const bgCtx = bgFull.getContext("2d");
  if (!bgCtx) throw new Error("2D context unavailable");
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.imageSmoothingQuality = "high";
  drawPosterBackdrop(bgCtx, scene, params.settings);

  const bgScaled = downscaleCanvas(bgFull, gifW, gifH);
  const scaledScene: PosterScene = {
    ...scene,
    frontCanvas: downscaleCanvas(
      scene.frontCanvas,
      Math.round(scale * scene.cardW * 1.5),
      Math.round(scale * scene.cardH * 1.5),
    ),
    backCanvas: downscaleCanvas(
      scene.backCanvas,
      Math.round(scale * scene.cardW * 1.5),
      Math.round(scale * scene.cardH * 1.5),
    ),
    strapCanvas: downscaleCanvas(scene.strapCanvas, 1600, 200),
  };

  const frameCanvas = document.createElement("canvas");
  frameCanvas.width = gifW;
  frameCanvas.height = gifH;
  const fCtx = frameCanvas.getContext("2d", { willReadFrequently: true });
  if (!fCtx) throw new Error("2D context unavailable");
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = "high";

  const maxAngle = scene.isLand ? 0.024 : 0.028;
  const dirtyBox = {
    x: 0,
    y: 0,
    w: gifW,
    h: Math.round((scene.isLand ? 1520 : 1716) * scale),
  };

  const renderFrameRgba = (frameIdx: number) => {
    const theta = (frameIdx / 24) * Math.PI * 2;
    const a1 = maxAngle * Math.sin(theta);
    const a2 = maxAngle * Math.sin(theta - 0.45);
    fCtx.setTransform(1, 0, 0, 1, 0, 0);
    fCtx.drawImage(bgScaled, 0, 0);
    fCtx.setTransform(scale, 0, 0, scale, 0, 0);
    drawCardPair(fCtx, scaledScene, params.settings, a1, a2, -44, maxAngle);
    return fCtx.getImageData(0, 0, gifW, gifH).data;
  };

  const f0 = renderFrameRgba(0);
  const f6 = renderFrameRgba(6);
  const palette = buildMedianCutPalette([f0, f6], 256);
  const encoder = new GifEncoder(gifW, gifH, palette);

  encoder.addFrame(f0, 8);
  onProgress?.(Math.round((1 / 24) * 100));
  await new Promise((r) => window.setTimeout(r, 0));

  for (let i = 1; i < 24; i++) {
    const rgba = i === 6 ? f6 : renderFrameRgba(i);
    encoder.addFrame(rgba, 8, dirtyBox);
    onProgress?.(Math.round(((i + 1) / 24) * 100));
    await new Promise((r) => window.setTimeout(r, 0));
  }

  const gifBytes = encoder.finish();
  const slug = (params.cardData.passId || "id-card")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");
  const filename = `hackathon-id-${slug}.gif`;
  const copy = new Uint8Array(gifBytes);
  const blob = new Blob([copy], { type: "image/gif" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
