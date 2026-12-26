import {
  CARD_THEMES,
  HackathonBrandConfig,
  CardData,
  CardOrientation,
  ThemePalette,
  interpolateTemplate,
} from "../config/hackathonConfig";
import {
  drawAlignmentMarks,
  drawBarcode,
  drawHandSignature,
  drawNfcWaves,
  drawTrackedText,
  getOpaqueBounds,
  measureTrackedText,
  renderCrispResized,
  roundedRectPath,
} from "./canvasHelpers";
import { drawQrCode } from "./qr";

export interface BrandImages {
  companyLogo: HTMLImageElement | null;
  sponsorLogo: HTMLImageElement | null;
  eventLogo: HTMLImageElement | null;
}

const FONT_SANS =
  '"Geist", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
const FONT_MONO =
  '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const STRAP_SCALE = 512 / 192;

function drawCompanyLockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  inkColor: string,
  accentColor: string,
  brand: HackathonBrandConfig,
  companyLogo: HTMLImageElement | null,
  pixelScale: number,
): number {
  if (companyLogo && companyLogo.width > 0 && companyLogo.height > 0) {
    const b = getOpaqueBounds(companyLogo);
    const w = height * (b.sw / Math.max(1, b.sh));
    const crisp = renderCrispResized(
      companyLogo,
      w * pixelScale,
      height * pixelScale,
      0.2,
    );
    ctx.drawImage(crisp, x, y, w, height);
    return w;
  }

  // Procedural crisp geometric stack icon + company wordmark
  const markSize = height * 0.72;
  const markY = y + (height - markSize) / 2;
  ctx.save();
  ctx.fillStyle = inkColor;
  const barH = markSize * 0.24;
  const gap = markSize * 0.14;
  roundedRectPath(ctx, x, markY, markSize * 0.92, barH, barH / 2);
  ctx.fill();
  roundedRectPath(
    ctx,
    x + markSize * 0.08,
    markY + barH + gap,
    markSize * 0.84,
    barH,
    barH / 2,
  );
  ctx.fillStyle = accentColor;
  ctx.fill();
  roundedRectPath(
    ctx,
    x + markSize * 0.18,
    markY + 2 * (barH + gap),
    markSize * 0.68,
    barH,
    barH / 2,
  );
  ctx.fillStyle = inkColor;
  ctx.fill();

  const textX = x + markSize + height * 0.22;
  const fontSize = Math.round(height * 0.56);
  ctx.fillStyle = inkColor;
  ctx.font = `700 ${fontSize}px ${FONT_SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const label = brand.companyName || "YourCompany";
  ctx.fillText(label, textX, y + height / 2 + 1);
  const textW = ctx.measureText(label).width;
  ctx.restore();
  return markSize + height * 0.22 + textW;
}

function drawSponsorLockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  inkColor: string,
  mutedColor: string,
  accentColor: string,
  brand: HackathonBrandConfig,
  sponsorLogo: HTMLImageElement | null,
  pixelScale: number,
): number {
  if (sponsorLogo && sponsorLogo.width > 0 && sponsorLogo.height > 0) {
    const b = getOpaqueBounds(sponsorLogo);
    const prefixH = Math.round(height * 0.26);
    let prefixW = 0;
    if (brand.sponsorPrefix) {
      ctx.save();
      ctx.fillStyle = mutedColor;
      ctx.font = `600 ${Math.max(10, prefixH)}px ${FONT_SANS}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(brand.sponsorPrefix, x, y + height * 0.04);
      prefixW = ctx.measureText(brand.sponsorPrefix).width;
      ctx.restore();
    }
    const logoTop = brand.sponsorPrefix ? y + height * 0.34 : y + height * 0.08;
    const logoH = brand.sponsorPrefix ? height * 0.62 : height * 0.84;
    const logoW = logoH * (b.sw / Math.max(1, b.sh));
    const crisp = renderCrispResized(
      sponsorLogo,
      logoW * pixelScale,
      logoH * pixelScale,
      0.3,
    );
    ctx.drawImage(crisp, x, logoTop, logoW, logoH);
    return Math.max(prefixW, logoW);
  }

  // Procedural "Sponsored by" + badge icon + sponsor name
  ctx.save();
  const prefixText = (brand.sponsorPrefix || "Sponsored by").trim();
  const sponsorText = (brand.sponsorName || "CloudPartner").trim();

  const prefixSize = Math.max(10, Math.round(height * 0.23));
  ctx.font = `600 ${prefixSize}px ${FONT_SANS}`;
  ctx.fillStyle = mutedColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (prefixText) {
    ctx.fillText(prefixText, x, y + height * 0.04);
  }
  const prefixW = prefixText ? ctx.measureText(prefixText).width : 0;

  const badgeY = prefixText ? y + height * 0.38 : y + height * 0.2;
  const badgeSize = Math.max(14, Math.round(height * 0.48));
  const gap = Math.max(2, Math.round(badgeSize * 0.12));
  const sq = (badgeSize - gap) / 2;

  ctx.fillStyle = accentColor;
  ctx.fillRect(x, badgeY, sq, sq);
  ctx.fillStyle = "#10b981";
  ctx.fillRect(x + sq + gap, badgeY, sq, sq);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(x, badgeY + sq + gap, sq, sq);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(x + sq + gap, badgeY + sq + gap, sq, sq);

  const nameSize = Math.round(height * 0.42);
  ctx.font = `600 ${nameSize}px ${FONT_SANS}`;
  ctx.fillStyle = inkColor;
  ctx.textBaseline = "middle";
  const nameX = x + badgeSize + height * 0.16;
  ctx.fillText(sponsorText, nameX, badgeY + badgeSize / 2 + 1);
  const nameW = ctx.measureText(sponsorText).width;
  ctx.restore();

  return Math.max(prefixW, badgeSize + height * 0.16 + nameW);
}

function measureBrandStrip(
  ctx: CanvasRenderingContext2D,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
  height: number,
): { totalWidth: number; gap: number } {
  let compW: number;
  if (images?.companyLogo && images.companyLogo.width > 0) {
    const b = getOpaqueBounds(images.companyLogo);
    compW = height * (b.sw / Math.max(1, b.sh));
  } else {
    ctx.save();
    ctx.font = `700 ${Math.round(height * 0.56)}px ${FONT_SANS}`;
    const w = ctx.measureText(brand.companyName || "YourCompany").width;
    ctx.restore();
    compW = height * 0.72 + height * 0.22 + w;
  }

  let sponW = 0;
  if (brand.showSponsor) {
    if (images?.sponsorLogo && images.sponsorLogo.width > 0) {
      const b = getOpaqueBounds(images.sponsorLogo);
      const logoH = brand.sponsorPrefix ? height * 0.62 : height * 0.84;
      const logoW = logoH * (b.sw / Math.max(1, b.sh));
      ctx.save();
      ctx.font = `600 ${Math.max(10, Math.round(height * 0.26))}px ${FONT_SANS}`;
      const pw = brand.sponsorPrefix
        ? ctx.measureText(brand.sponsorPrefix).width
        : 0;
      ctx.restore();
      sponW = Math.max(pw, logoW);
    } else {
      ctx.save();
      ctx.font = `600 ${Math.max(10, Math.round(height * 0.23))}px ${FONT_SANS}`;
      const pw = brand.sponsorPrefix
        ? ctx.measureText(brand.sponsorPrefix).width
        : 0;
      ctx.font = `600 ${Math.round(height * 0.42)}px ${FONT_SANS}`;
      const nw = ctx.measureText(brand.sponsorName || "CloudPartner").width;
      ctx.restore();
      const badgeSize = Math.max(14, Math.round(height * 0.48));
      sponW = Math.max(pw, badgeSize + height * 0.16 + nw);
    }
  }

  const gap = brand.showSponsor ? Math.round(height * 0.32) : 0;
  const totalWidth = brand.showSponsor ? compW + gap * 2 + 2 + sponW : compW;
  return { totalWidth, gap };
}

export function drawHeaderBrandStrip(
  ctx: CanvasRenderingContext2D,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
  x: number,
  y: number,
  height: number,
  dividerColor: string,
  maxWidth = Infinity,
  pixelScale = 1,
  isDarkSurface = false,
): number {
  const ink = isDarkSurface ? "#f3f5f9" : "#0b0e14";
  const muted = isDarkSurface ? "#9ca3b2" : "#525866";
  const { totalWidth, gap } = measureBrandStrip(ctx, brand, images, height);
  const scale = totalWidth > maxWidth ? maxWidth / totalWidth : 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const drawnCompW = drawCompanyLockup(
    ctx,
    0,
    0,
    height,
    ink,
    brand.companyAccentColor || "#1b73e8",
    brand,
    images?.companyLogo ?? null,
    pixelScale * scale,
  );

  let cursor = drawnCompW;
  if (brand.showSponsor) {
    cursor += gap;
    const divH = height * 0.72;
    ctx.fillStyle = dividerColor;
    ctx.fillRect(cursor, (height - divH) / 2, 2, divH);
    cursor += 2 + gap;
    cursor += drawSponsorLockup(
      ctx,
      cursor,
      0,
      height,
      ink,
      muted,
      brand.companyAccentColor || "#1b73e8",
      brand,
      images?.sponsorLogo ?? null,
      pixelScale * scale,
    );
  }
  ctx.restore();
  return cursor * scale;
}

export function drawEventMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  brand: HackathonBrandConfig,
  accentColor: string,
  isDarkBg: boolean,
  eventLogo: HTMLImageElement | null,
): void {
  if (eventLogo && eventLogo.width > 0 && eventLogo.height > 0) {
    const b = getOpaqueBounds(eventLogo);
    const aspect = b.sw / Math.max(1, b.sh);
    let drawW = maxW;
    let drawH = drawW / aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * aspect;
    }
    const dx = x + (maxW - drawW) / 2;
    const dy = y + (maxH - drawH) / 2;
    const crisp = renderCrispResized(eventLogo, drawW * 2, drawH * 2, 0.3);
    ctx.drawImage(crisp, dx, dy, drawW, drawH);
    return;
  }

  // Procedural isometric prism / terminal emblem + bold title + edition + tagline
  ctx.save();
  const titleText = (brand.eventTitle || "BuildTerminal").trim();
  const editionText = (brand.eventEdition || "Season 1").trim();
  const taglineText = (brand.eventTagline || "").trim();

  const iconW = Math.min(maxH * 0.85, maxW * 0.28);
  const iconX = x + maxW * 0.02;
  const iconCY = y + maxH * 0.5;

  // Isometric folded prism artwork
  ctx.save();
  const r = iconW * 0.42;
  const grad1 = ctx.createLinearGradient(iconX, iconCY - r, iconX + iconW, iconCY + r);
  grad1.addColorStop(0, isDarkBg ? "#bae6fd" : "#38bdf8");
  grad1.addColorStop(0.5, accentColor);
  grad1.addColorStop(1, "#1e40af");

  // Back grid plane
  ctx.save();
  ctx.translate(iconX + iconW * 0.5, iconCY);
  ctx.rotate(-0.22);
  ctx.fillStyle = isDarkBg ? "rgba(56, 189, 248, 0.18)" : "rgba(27, 115, 232, 0.22)";
  ctx.strokeStyle = isDarkBg ? "rgba(125, 211, 252, 0.65)" : "rgba(27, 115, 232, 0.55)";
  ctx.lineWidth = 2;
  roundedRectPath(ctx, -r * 0.45, -r * 0.95, r * 1.15, r * 1.15, r * 0.18);
  ctx.fill();
  ctx.stroke();

  // Front glossy glass fold
  const glow = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 0.9);
  glow.addColorStop(0, "rgba(56, 189, 248, 0.65)");
  glow.addColorStop(1, "rgba(27, 115, 232, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  ctx.fillStyle = grad1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
  ctx.lineWidth = 2.5;
  roundedRectPath(ctx, -r * 0.88, -r * 0.65, r * 1.12, r * 1.12, r * 0.22);
  ctx.fill();
  ctx.stroke();

  // Terminal prompt chevrons ">_" inside emblem
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(3, r * 0.12);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.24);
  ctx.lineTo(-r * 0.26, -r * 0.06);
  ctx.lineTo(-r * 0.55, r * 0.12);
  ctx.moveTo(-r * 0.14, r * 0.14);
  ctx.lineTo(r * 0.08, r * 0.14);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Divider bar
  const divX = iconX + iconW + maxW * 0.035;
  const ink = isDarkBg ? "#f8fafc" : "#0b0e14";
  const muted = isDarkBg ? "rgba(226, 232, 240, 0.8)" : "#475569";

  ctx.fillStyle = isDarkBg ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.22)";
  ctx.fillRect(divX, y + maxH * 0.14, 3, maxH * 0.72);

  const textX = divX + maxW * 0.04;
  const textMaxW = Math.max(80, x + maxW - textX - 12);

  // Event Title (auto-scaled)
  let titleFontSize = Math.round(maxH * 0.34);
  ctx.font = `700 ${titleFontSize}px ${FONT_SANS}`;
  while (titleFontSize > 22 && ctx.measureText(titleText).width > textMaxW) {
    titleFontSize -= 2;
    ctx.font = `700 ${titleFontSize}px ${FONT_SANS}`;
  }
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleY = y + maxH * (taglineText ? 0.16 : 0.26);
  ctx.fillText(titleText, textX, titleY, textMaxW);

  // Edition line with flanking rules
  const edY = titleY + titleFontSize + maxH * 0.08;
  const edSize = Math.max(14, Math.round(maxH * 0.13));
  ctx.font = `500 ${edSize}px ${FONT_SANS}`;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const edCenter = textX + textMaxW / 2;
  const edW = ctx.measureText(editionText).width;
  const rulePad = 14;
  const ruleLen = Math.max(12, (textMaxW - edW - rulePad * 2) / 2);
  ctx.fillRect(textX, edY, ruleLen, 2);
  ctx.fillRect(edCenter + edW / 2 + rulePad, edY, ruleLen, 2);
  ctx.fillText(editionText, edCenter, edY + 1);

  if (taglineText) {
    const tagSize = Math.max(12, Math.round(maxH * 0.11));
    ctx.font = `500 ${tagSize}px ${FONT_SANS}`;
    ctx.fillStyle = muted;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(taglineText, textX, edY + edSize * 0.9, textMaxW);
  }
  ctx.restore();
}

function drawVenueBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ThemePalette,
  accentColor: string,
  brand: HackathonBrandConfig,
  compact = false,
): void {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, compact ? 12 : 14);
  ctx.fillStyle = theme.isDark
    ? "rgba(27, 115, 232, 0.16)"
    : "rgba(27, 115, 232, 0.08)";
  ctx.fill();
  ctx.strokeStyle = theme.isDark ? "rgba(96, 165, 250, 0.55)" : accentColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  const iconSize = compact ? 24 : 30;
  const iconX = x + (compact ? 16 : 22);
  const iconY = y + (h - iconSize) / 2;
  drawMiniSponsorSquare(ctx, iconX, iconY, iconSize, accentColor);

  const textX = iconX + iconSize + (compact ? 14 : 18);
  ctx.textAlign = "left";
  if (compact) {
    ctx.fillStyle = theme.subtle;
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    drawTrackedText(
      ctx,
      (brand.venueSectionLabel || "VENUE").toUpperCase(),
      textX,
      y + 12,
      1.4,
      "left",
    );
    ctx.fillStyle = theme.ink;
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillText(brand.venueName || "Innovation Campus", textX, y + 29, w - (textX - x) - 16);
  } else {
    ctx.fillStyle = theme.isDark ? "#93c5fd" : accentColor;
    ctx.font = `500 14px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    drawTrackedText(
      ctx,
      (brand.venueSectionLabel || "VENUE · CONFIRMED").toUpperCase(),
      textX,
      y + 13,
      1.8,
      "left",
    );
    ctx.fillStyle = theme.ink;
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.fillText(
      brand.venueName || "Innovation Campus",
      textX,
      y + 32,
      w - (textX - x) - 220,
    );

    const status = (brand.venueStatusBadge || "").trim().toUpperCase();
    if (status) {
      ctx.font = `500 13px ${FONT_MONO}`;
      const pillW = measureTrackedText(ctx, status, 1.2) + 24;
      const pillX = x + w - pillW - 18;
      const pillY = y + (h - 28) / 2;
      roundedRectPath(ctx, pillX, pillY, pillW, 28, 999);
      ctx.fillStyle = theme.isDark
        ? "rgba(255, 255, 255, 0.08)"
        : "rgba(255, 255, 255, 0.82)";
      ctx.fill();
      ctx.strokeStyle = theme.isDark
        ? "rgba(255, 255, 255, 0.14)"
        : "rgba(27, 115, 232, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = theme.isDark ? "#cbd5e1" : "#1e3a8a";
      ctx.textBaseline = "middle";
      drawTrackedText(ctx, status, pillX + pillW / 2, pillY + 14.5, 1.2, "center");
    }
  }
  ctx.restore();
}

export function drawMiniSponsorSquare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  accentColor = "#1b73e8",
): void {
  const gap = Math.max(2, Math.round(size * 0.09));
  const sq = (size - gap) / 2;
  ctx.save();
  ctx.fillStyle = "#F25022";
  ctx.fillRect(x, y, sq, sq);
  ctx.fillStyle = "#7FBA00";
  ctx.fillRect(x + sq + gap, y, sq, sq);
  ctx.fillStyle = accentColor;
  ctx.fillRect(x, y + sq + gap, sq, sq);
  ctx.fillStyle = "#FFB900";
  ctx.fillRect(x + sq + gap, y + sq + gap, sq, sq);
  ctx.restore();
}

function drawFeatureWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ThemePalette,
  accent: string,
  cardData: CardData,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
  photo: HTMLImageElement | null,
): void {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 24);
  ctx.clip();
  ctx.fillStyle = theme.windowBg;
  ctx.fillRect(x, y, w, h);

  if (cardData.layout === "staff" && photo) {
    const scale = Math.max(w / photo.width, h / photo.height);
    const dw = photo.width * scale;
    const dh = photo.height * scale;
    ctx.drawImage(photo, x + (w - dw) / 2, y + (h - dh) * 0.22, dw, dh);
    const vignette = ctx.createLinearGradient(0, y + h * 0.56, 0, y + h);
    vignette.addColorStop(0, "rgba(7, 11, 20, 0)");
    vignette.addColorStop(1, "rgba(7, 11, 20, 0.86)");
    ctx.fillStyle = vignette;
    ctx.fillRect(x, y, w, h);

    drawEventMark(
      ctx,
      x + 32,
      y + h - 94,
      240,
      62,
      brand,
      accent,
      true,
      images?.eventLogo ?? null,
    );
    ctx.fillStyle = "rgba(244, 247, 252, 0.88)";
    ctx.font = `500 19px ${FONT_MONO}`;
    ctx.textBaseline = "alphabetic";
    drawTrackedText(
      ctx,
      (cardData.passId || "HT-S1-0001").toUpperCase(),
      x + w - 32,
      y + h - 34,
      1.5,
      "right",
    );
    ctx.restore();
    return;
  }

  // Radial accent glow + tech grid
  const glow = ctx.createRadialGradient(
    x + 0.28 * w,
    y + 0.52 * h,
    12,
    x + 0.34 * w,
    y + 0.5 * h,
    0.62 * Math.max(w, h),
  );
  glow.addColorStop(0, "rgba(27, 115, 232, 0.34)");
  glow.addColorStop(0.45, "rgba(14, 116, 224, 0.12)");
  glow.addColorStop(1, "rgba(7, 11, 20, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  const gridStep = Math.round(Math.min(w, h) / 11);
  ctx.strokeStyle = "rgba(147, 197, 253, 0.065)";
  ctx.lineWidth = 1;
  for (let gx = x + gridStep; gx < x + w; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + gridStep; gy < y + h; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(191, 219, 254, 0.12)";
  for (let gy = y + gridStep; gy < y + h; gy += gridStep) {
    for (let gx = x + gridStep; gx < x + w; gx += gridStep) {
      ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
    }
  }

  ctx.fillStyle = accent;
  ctx.fillRect(x + 36, y + 36, 28, 3);
  ctx.fillStyle = theme.windowMuted;
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.textBaseline = "top";
  drawTrackedText(
    ctx,
    (brand.heroLabelLeft || "HACKATHON").toUpperCase(),
    x + 78,
    y + 29,
    2,
    "left",
  );
  drawTrackedText(
    ctx,
    (brand.heroLabelRight || "24-HR OFFLINE").toUpperCase(),
    x + w - 36,
    y + 29,
    2,
    "right",
  );

  drawEventMark(
    ctx,
    x + w * 0.05,
    y + h * 0.18,
    w * 0.9,
    h * 0.62,
    brand,
    accent,
    true,
    images?.eventLogo ?? null,
  );

  ctx.fillStyle = "rgba(226, 232, 240, 0.12)";
  ctx.fillRect(x + 36, y + h - 72, w - 72, 1);
  ctx.fillStyle = theme.windowMuted;
  ctx.font = `500 15px ${FONT_MONO}`;
  ctx.textBaseline = "middle";
  const cityStrip = (brand.cities.length > 0 ? brand.cities : ["BENGALURU"])
    .map((c) => c.toUpperCase())
    .join(" · ");
  drawTrackedText(ctx, cityStrip, x + w / 2, y + h - 38, 1.5, "center");

  const sheen = ctx.createLinearGradient(x, y, x + w, y + h);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.06)");
  sheen.addColorStop(0.45, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(0, 0, 0, 0.18)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function drawCardFront(
  canvas: HTMLCanvasElement,
  cardData: CardData,
  orientation: CardOrientation,
  photo: HTMLImageElement | null,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
): void {
  const isLand = orientation === "landscape";
  const W = isLand ? 1440 : 1024;
  const H = isLand ? 1024 : 1440;
  canvas.width = 2 * W;
  canvas.height = 2 * H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const theme = CARD_THEMES[cardData.theme] || CARD_THEMES.ice;
  const accent = cardData.accent || "#1b73e8";
  const slotY = Math.round((0.13 / (isLand ? 1.6 : 2.25)) * H);

  ctx.fillStyle = theme.surface;
  ctx.fillRect(0, 0, W, H);
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(
    0,
    theme.isDark ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.5)",
  );
  bgGrad.addColorStop(
    1,
    theme.isDark ? "rgba(0,0,0,0.14)" : "rgba(15,23,42,0.04)",
  );
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  drawAlignmentMarks(ctx, W, slotY, theme.line);

  const headerY = isLand ? 152 : 182;
  const headerH = isLand ? 64 : 74;
  const maxBrandW = isLand ? 700 : 668;
  if (theme.logoPlate) {
    roundedRectPath(ctx, 50, headerY - 12, maxBrandW + 28, headerH + 24, 14);
    ctx.fillStyle = "#f6f8fb";
    ctx.fill();
  }
  drawHeaderBrandStrip(
    ctx,
    brand,
    images,
    64,
    headerY,
    headerH,
    theme.logoPlate ? "#cbd5e1" : theme.line,
    maxBrandW,
    2,
    theme.isDark && !theme.logoPlate,
  );

  const badgeText = (cardData.accessLabel || "ALL ACCESS").toUpperCase();
  ctx.font = `500 20px ${FONT_MONO}`;
  const pillW = measureTrackedText(ctx, badgeText, 2) + 40;
  const pillX = W - 64 - pillW;
  const pillY = headerY + (headerH - 44) / 2;
  roundedRectPath(ctx, pillX, pillY, pillW, 44, 8);
  ctx.fillStyle = accent === theme.surface ? theme.ink : accent;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  drawTrackedText(ctx, badgeText, pillX + pillW / 2, pillY + 23, 2, "center");

  const ruleY = headerY + headerH + (theme.logoPlate ? 28 : 26);
  ctx.fillStyle = theme.line;
  ctx.fillRect(64, ruleY, W - 128, 2);

  if (isLand) {
    const bodyY = ruleY + 32;
    const winH = H - bodyY - 64;
    drawFeatureWindow(ctx, 64, bodyY, 670, winH, theme, accent, cardData, brand, images, photo);

    const rightW = W - 784 - 64;
    ctx.fillStyle = theme.muted;
    ctx.font = `500 17px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    drawTrackedText(ctx, "CREDENTIAL HOLDER", 784, bodyY + 6, 2, "left");

    const nameY = bodyY + 42;
    const nameMaxW = rightW - 196 - 22;
    ctx.fillStyle = theme.ink;
    ctx.font = `500 56px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(cardData.fullName || brand.defaultFullName, 784, nameY, nameMaxW);
    ctx.fillStyle = theme.muted;
    ctx.font = `400 25px ${FONT_SANS}`;
    ctx.fillText(cardData.role || brand.defaultRole, 784, nameY + 72, nameMaxW);

    ctx.fillStyle = theme.line;
    ctx.fillRect(784 + rightW - 210, nameY + 10, 2, 78);
    drawEventMark(
      ctx,
      784 + rightW - 196,
      nameY + 10,
      196,
      78,
      brand,
      accent,
      theme.isDark,
      images?.eventLogo ?? null,
    );

    ctx.fillStyle = theme.line;
    ctx.fillRect(784, bodyY + 168, rightW, 2);

    const metaRows: [string, string][] = [
      ["City", cardData.city || brand.defaultCity],
      ["Pass ID", cardData.passId || formatDefaultPass(brand)],
      ["Season", cardData.validThru || brand.eventDates],
    ];
    metaRows.forEach(([lbl, val], idx) => {
      const ry = bodyY + 194 + 74 * idx;
      ctx.fillStyle = theme.subtle;
      ctx.font = `400 18px ${FONT_SANS}`;
      ctx.fillText(lbl, 784, ry);
      ctx.fillStyle = theme.ink;
      ctx.font = `500 25px ${idx === 1 ? FONT_MONO : FONT_SANS}`;
      ctx.fillText(val, 784, ry + 26, rightW);
    });

    drawVenueBadge(ctx, 784, bodyY + 422, rightW, 66, theme, accent, brand, true);

    const barY = H - 140;
    ctx.fillStyle = theme.line;
    ctx.fillRect(784, barY - 22, rightW, 2);
    drawBarcode(ctx, 784, barY, 320, 52, cardData.passId, theme.ink);
    ctx.fillStyle = theme.subtle;
    ctx.font = `500 16px ${FONT_MONO}`;
    drawTrackedText(
      ctx,
      (cardData.verifyUrl || brand.verifyUrl).toUpperCase(),
      784,
      barY + 62,
      1.5,
      "left",
    );
    drawNfcWaves(ctx, 784 + rightW - 38, barY + 4, 40, theme.muted);
  } else {
    const winY = ruleY + 30;
    drawFeatureWindow(ctx, 64, winY, W - 128, 496, theme, accent, cardData, brand, images, photo);

    const nameY = winY + 496 + 42;
    const nameMaxW = W - 128 - 264 - 40;
    ctx.fillStyle = theme.ink;
    ctx.font = `500 66px ${FONT_SANS}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(cardData.fullName || brand.defaultFullName, 64, nameY, nameMaxW);
    ctx.fillStyle = theme.muted;
    ctx.font = `400 28px ${FONT_SANS}`;
    ctx.fillText(cardData.role || brand.defaultRole, 64, nameY + 80, nameMaxW);

    const miniX = W - 64 - 264;
    ctx.fillStyle = theme.line;
    ctx.fillRect(miniX - 20, nameY + 10, 2, 92);
    drawEventMark(
      ctx,
      miniX,
      nameY + 4,
      264,
      104,
      brand,
      accent,
      theme.isDark,
      images?.eventLogo ?? null,
    );

    const infoY = nameY + 142;
    ctx.fillStyle = theme.line;
    ctx.fillRect(64, infoY, W - 128, 2);
    const colW = (W - 128) / 3;
    const cols = [
      { label: "City", value: cardData.city || brand.defaultCity, mono: false },
      { label: "Pass ID", value: cardData.passId || formatDefaultPass(brand), mono: true },
      { label: "Dates", value: cardData.validThru || brand.eventDates, mono: false },
    ];
    cols.forEach((c, idx) => {
      const cx = 64 + idx * colW;
      ctx.fillStyle = theme.subtle;
      ctx.font = `400 20px ${FONT_SANS}`;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText(c.label, cx, infoY + 24);
      ctx.fillStyle = theme.ink;
      ctx.font = `500 27px ${c.mono ? FONT_MONO : FONT_SANS}`;
      ctx.fillText(c.value, cx, infoY + 54, colW - 20);
    });

    drawVenueBadge(ctx, 64, infoY + 114, W - 128, 74, theme, accent, brand, false);

    const footY = H - 180;
    ctx.fillStyle = theme.line;
    ctx.fillRect(64, footY, W - 128, 2);
    drawBarcode(ctx, 64, footY + 34, 420, 60, cardData.passId, theme.ink);
    ctx.fillStyle = theme.subtle;
    ctx.font = `500 17px ${FONT_MONO}`;
    drawTrackedText(
      ctx,
      (cardData.verifyUrl || brand.verifyUrl).toUpperCase(),
      64,
      footY + 108,
      1.8,
      "left",
    );

    const rightEdge = W - 64;
    drawNfcWaves(ctx, rightEdge - 36, footY + 38, 44, theme.muted);
    ctx.fillStyle = theme.subtle;
    ctx.font = `500 16px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    const cityCount = Math.max(1, brand.cities.length);
    const cityLabel = interpolateTemplate(brand.citiesFooterLabel || "{count} CITIES", {
      count: String(cityCount),
    }).toUpperCase();
    drawTrackedText(ctx, cityLabel, rightEdge - 64, footY + 36, 1.5, "right");

    const pipCount = Math.min(8, cityCount);
    const activeIdx = Math.max(
      0,
      Math.min(pipCount - 1, brand.cities.indexOf(cardData.city)),
    );
    for (let i = 0; i < pipCount; i++) {
      roundedRectPath(
        ctx,
        rightEdge - 64 - (pipCount - i) * 18 - (pipCount - 1 - i) * 7,
        footY + 70,
        18,
        18,
        4,
      );
      ctx.fillStyle = i === activeIdx ? accent : theme.ink;
      ctx.globalAlpha = i === activeIdx ? 1 : 0.22;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function drawCardBack(
  canvas: HTMLCanvasElement,
  cardData: CardData,
  orientation: CardOrientation,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
): void {
  const isLand = orientation === "landscape";
  const W = isLand ? 1440 : 1024;
  const H = isLand ? 1024 : 1440;
  canvas.width = 2 * W;
  canvas.height = 2 * H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const theme = CARD_THEMES[cardData.theme] || CARD_THEMES.ice;
  const accent = cardData.accent || "#1b73e8";
  const slotY = Math.round((0.13 / (isLand ? 1.6 : 2.25)) * H);

  ctx.fillStyle = theme.surface;
  ctx.fillRect(0, 0, W, H);
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(
    0,
    theme.isDark ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.48)",
  );
  bgGrad.addColorStop(
    1,
    theme.isDark ? "rgba(0,0,0,0.14)" : "rgba(15,23,42,0.04)",
  );
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  drawAlignmentMarks(ctx, W, slotY, theme.line);

  const magY = isLand ? 156 : 186;
  const magH = isLand ? 96 : 114;
  ctx.fillStyle = theme.stripeBg;
  ctx.fillRect(0, magY, W, magH);
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  for (let sy = magY + 8; sy < magY + magH; sy += 6) {
    ctx.fillRect(0, sy, W, 1.5);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, magY + magH - 4, W, 4);

  const disclaimer = interpolateTemplate(brand.footerDisclaimer, {
    eventTitle: brand.eventTitle,
    eventEdition: brand.eventEdition,
    eventFormat: brand.eventFormat,
    companyName: brand.companyName,
    sponsorName: brand.sponsorName,
    venueName: brand.venueName,
  });

  const qrTarget = `${(brand.qrBaseUrl || "https://hack.yourcompany.com/").replace(/\/?$/, "/")}${(cardData.passId || formatDefaultPass(brand)).toUpperCase()}`;

  if (isLand) {
    const contentY = magY + magH + 54;
    roundedRectPath(ctx, 64, contentY, 356, 356, 20);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawQrCode(ctx, 108, contentY + 44, 268, qrTarget, "#0b0e14", "#ffffff");
    ctx.fillStyle = theme.muted;
    ctx.font = `500 17px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    drawTrackedText(
      ctx,
      cardData.verifyUrl || brand.verifyUrl,
      242,
      contentY + 356 + 24,
      0.5,
      "center",
    );

    const rightW = W - 492 - 64;
    if (theme.logoPlate) {
      roundedRectPath(ctx, 480, contentY - 10, Math.min(rightW, 540) + 24, 76, 12);
      ctx.fillStyle = "#f6f8fb";
      ctx.fill();
    }
    drawHeaderBrandStrip(
      ctx,
      brand,
      images,
      492,
      contentY,
      56,
      theme.logoPlate ? "#cbd5e1" : theme.line,
      Math.min(rightW, 540),
      2,
      theme.isDark && !theme.logoPlate,
    );
    ctx.fillStyle = theme.line;
    ctx.fillRect(492, contentY + 56 + 22, rightW, 2);

    const gridData: [string, string][] = [
      ["Holder", cardData.fullName || brand.defaultFullName],
      ["City", cardData.city || brand.defaultCity],
      ["Venue", brand.venueName || "Innovation Campus"],
      ["Season", cardData.season || brand.seasonLabel],
    ];
    gridData.forEach(([k, v], idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const gx = 492 + col * (rightW / 2 + 12);
      const gy = contentY + 56 + 48 + 94 * row;
      ctx.fillStyle = theme.subtle;
      ctx.font = `400 19px ${FONT_SANS}`;
      ctx.textBaseline = "top";
      ctx.fillText(k, gx, gy);
      if (k === "Venue") {
        drawMiniSponsorSquare(ctx, gx, gy + 31, 20, accent);
        ctx.fillStyle = theme.ink;
        ctx.font = `600 24px ${FONT_SANS}`;
        ctx.fillText(v, gx + 28, gy + 28, rightW / 2 - 48);
      } else {
        ctx.fillStyle = theme.ink;
        ctx.font = `500 24px ${FONT_SANS}`;
        ctx.fillText(v, gx, gy + 28, rightW / 2 - 20);
      }
    });

    const sigY = contentY + 288;
    roundedRectPath(ctx, 492, sigY, rightW, 92, 12);
    ctx.fillStyle = theme.sigBg;
    ctx.fill();
    drawHandSignature(ctx, 520, sigY + 12, 260, 68, theme.ink);
    ctx.fillStyle = theme.subtle;
    ctx.font = `400 18px ${FONT_SANS}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("Check-in verification", 492 + rightW - 24, sigY + 46);

    ctx.fillStyle = theme.subtle;
    ctx.font = `400 18px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(disclaimer, 64, H - 102, W - 128);
  } else {
    const topY = magY + magH + 48;
    if (theme.logoPlate) {
      roundedRectPath(ctx, 52, topY - 10, 624, 82, 12);
      ctx.fillStyle = "#f6f8fb";
      ctx.fill();
    }
    drawHeaderBrandStrip(
      ctx,
      brand,
      images,
      64,
      topY,
      62,
      theme.logoPlate ? "#cbd5e1" : theme.line,
      600,
      2,
      theme.isDark && !theme.logoPlate,
    );
    ctx.fillStyle = theme.muted;
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.textBaseline = "middle";
    drawTrackedText(
      ctx,
      (cardData.passId || formatDefaultPass(brand)).toUpperCase(),
      W - 64,
      topY + 31,
      1.5,
      "right",
    );

    const qrX = (W - 336) / 2;
    const qrY = topY + 62 + 54;
    roundedRectPath(ctx, qrX, qrY, 336, 336, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawQrCode(ctx, qrX + 32, qrY + 32, 272, qrTarget, "#0b0e14", "#ffffff");
    ctx.fillStyle = theme.muted;
    ctx.font = `500 20px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    drawTrackedText(
      ctx,
      cardData.verifyUrl || brand.verifyUrl,
      W / 2,
      qrY + 336 + 24,
      0.5,
      "center",
    );

    const metaY = qrY + 336 + 76;
    ctx.fillStyle = theme.line;
    ctx.fillRect(64, metaY, W - 128, 2);
    const colW = (W - 128) / 2;
    const gridData: [string, string][] = [
      ["Holder", cardData.fullName || brand.defaultFullName],
      ["City", cardData.city || brand.defaultCity],
      ["Venue", brand.venueName || "Innovation Campus"],
      ["Season", cardData.season || brand.seasonLabel],
    ];
    gridData.forEach(([k, v], idx) => {
      const row = Math.floor(idx / 2);
      const gx = 64 + (idx % 2) * colW;
      const gy = metaY + 34 + 96 * row;
      ctx.fillStyle = theme.subtle;
      ctx.font = `400 21px ${FONT_SANS}`;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText(k, gx, gy);
      if (k === "Venue") {
        drawMiniSponsorSquare(ctx, gx, gy + 33, 22, accent);
        ctx.fillStyle = theme.ink;
        ctx.font = `600 27px ${FONT_SANS}`;
        ctx.fillText(v, gx + 32, gy + 30, colW - 56);
      } else {
        ctx.fillStyle = theme.ink;
        ctx.font = `500 27px ${FONT_SANS}`;
        ctx.fillText(v, gx, gy + 30, colW - 24);
      }
    });

    const sigY = metaY + 240;
    const sigW = W - 128;
    ctx.save();
    roundedRectPath(ctx, 64, sigY, sigW, 102, 14);
    ctx.fillStyle = theme.sigBg;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    for (let sx = -38; sx < 64 + sigW + 102; sx += 18) {
      ctx.beginPath();
      ctx.moveTo(sx, sigY + 102);
      ctx.lineTo(sx + 102, sigY);
      ctx.stroke();
    }
    ctx.restore();
    drawHandSignature(ctx, 100, sigY + 13, 300, 76, theme.ink);
    ctx.fillStyle = theme.subtle;
    ctx.font = `400 20px ${FONT_SANS}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("Check-in verification", 64 + sigW - 30, sigY + 51);

    ctx.fillStyle = theme.subtle;
    ctx.font = `400 20px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    let line = "";
    let dy = sigY + 102 + 38;
    for (const word of disclaimer.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width > W - 128) {
        ctx.fillText(line, 64, dy);
        line = word;
        dy += 30;
      } else {
        line = candidate;
      }
    }
    if (line) ctx.fillText(line, 64, dy);
  }
}

export function drawStrapTexture(
  canvas: HTMLCanvasElement,
  cardData: CardData,
  brand: HackathonBrandConfig,
  images: BrandImages | null,
): void {
  canvas.width = 4096;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(STRAP_SCALE, 0, 0, STRAP_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const theme = CARD_THEMES[cardData.theme] || CARD_THEMES.ice;
  const accent = cardData.accent || "#1b73e8";

  ctx.fillStyle = theme.strapBg;
  ctx.fillRect(0, 0, 1536, 192);
  ctx.fillStyle = "rgba(15, 23, 42, 0.025)";
  for (let y = 0; y < 192; y += 6) ctx.fillRect(0, y, 1536, 2);

  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.45;
  for (let x = 0; x < 1536; x += 24) {
    ctx.fillRect(x, 14, 13, 3);
    ctx.fillRect(x, 175, 13, 3);
  }
  ctx.globalAlpha = 1;

  const maxSlotW = 660;
  for (let rep = 0; rep < 2; rep++) {
    const segX = 768 * rep;
    const { totalWidth } = measureBrandStrip(ctx, brand, images, 84);
    const lockW = Math.min(maxSlotW, totalWidth);
    const startX = segX + (768 - lockW) / 2;
    drawHeaderBrandStrip(
      ctx,
      brand,
      images,
      startX,
      54,
      84,
      theme.strapDivider,
      maxSlotW,
      STRAP_SCALE,
      false,
    );

    const drawDiamond = (dx: number) => {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(dx, 89);
      ctx.lineTo(dx + 7, 96);
      ctx.lineTo(dx, 103);
      ctx.lineTo(dx - 7, 96);
      ctx.closePath();
      ctx.fill();
    };
    if (rep === 0) drawDiamond(0);
    drawDiamond(segX + 768);
  }
}

function formatDefaultPass(brand: HackathonBrandConfig): string {
  const prefix = (brand.passIdPrefix || "HT-S1").trim().replace(/-+$/, "");
  const num = String(Math.max(0, brand.passIdStartNumber || 1001)).padStart(4, "0");
  return `${prefix}-${num}`;
}
