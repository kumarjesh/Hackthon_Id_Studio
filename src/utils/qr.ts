import QRCode from "qrcode";

const qrMatrixCache = new Map<string, { size: number; data: Uint8Array }>();

export function drawQrCode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  urlText: string,
  darkColor = "#0b0e14",
  lightColor = "#ffffff",
): void {
  const value = urlText || "https://hack.yourcompany.com/";
  let matrix = qrMatrixCache.get(value);
  if (!matrix) {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
      matrix = { size: qr.modules.size, data: qr.modules.data };
      if (qrMatrixCache.size > 32) qrMatrixCache.clear();
      qrMatrixCache.set(value, matrix);
    } catch {
      return;
    }
  }

  const modules = matrix.size;
  ctx.save();
  ctx.fillStyle = lightColor;
  ctx.fillRect(x, y, sizePx, sizePx);

  const cell = Math.floor(sizePx / modules);
  const gridPx = cell * modules;
  const ox = Math.round(x + (sizePx - gridPx) / 2);
  const oy = Math.round(y + (sizePx - gridPx) / 2);

  ctx.fillStyle = darkColor;
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (matrix.data[row * modules + col]) {
        ctx.fillRect(ox + col * cell, oy + row * cell, cell, cell);
      }
    }
  }
  ctx.restore();
}
