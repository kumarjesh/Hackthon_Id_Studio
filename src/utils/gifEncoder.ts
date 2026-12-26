function pushAscii(bytes: number[], str: string): void {
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i));
}

function pushU16LE(bytes: number[], value: number): void {
  bytes.push(value & 255, (value >> 8) & 255);
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): number[] {
  const clearCode = 1 << minCodeSize;
  const eofCode = clearCode + 1;
  const tableKey = new Int32Array(5003);
  const tableVal = new Int32Array(5003);
  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;
  const subBlock: number[] = [];

  const flushSubBlock = () => {
    if (subBlock.length > 0) {
      out.push(subBlock.length);
      for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
      subBlock.length = 0;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eofCode + 1;
  let maxCode = 1 << codeSize;

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock.push(bitBuf & 255);
      if (subBlock.length === 255) flushSubBlock();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetTable = () => {
    tableKey.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eofCode + 1;
    maxCode = 1 << codeSize;
  };

  emitCode(clearCode);
  resetTable();

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (k << 12) + prefix;
      let hash = (k << 4) ^ prefix;

      if (tableKey[hash] === key) {
        prefix = tableVal[hash];
        continue;
      }
      if (tableKey[hash] >= 0) {
        const step = hash === 0 ? 1 : 5003 - hash;
        let found = false;
        for (;;) {
          hash -= step;
          if (hash < 0) hash += 5003;
          if (tableKey[hash] === key) {
            prefix = tableVal[hash];
            found = true;
            break;
          }
          if (tableKey[hash] < 0) break;
        }
        if (found) continue;
      }

      emitCode(prefix);
      prefix = k;
      if (nextCode < 4096) {
        if (nextCode >= maxCode && codeSize < 12) {
          codeSize++;
          maxCode = 1 << codeSize;
        }
        tableVal[hash] = nextCode++;
        tableKey[hash] = key;
      } else {
        emitCode(clearCode);
        resetTable();
      }
    }
    emitCode(prefix);
  }

  emitCode(eofCode);
  if (bitCount > 0) subBlock.push(bitBuf & 255);
  flushSubBlock();
  out.push(0);
  return out;
}

export function buildMedianCutPalette(
  frames: Uint8ClampedArray[],
  paletteSize = 256,
): Uint8Array {
  const hist = new Map<number, { r: number; g: number; b: number; count: number }>();
  for (const frame of frames) {
    const pxCount = frame.length >> 2;
    const stride = pxCount > 600_000 ? 3 : 1;
    for (let i = 0; i < pxCount; i += stride) {
      const off = i << 2;
      const r = frame[off];
      const g = frame[off + 1];
      const b = frame[off + 2];
      const bucket = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      const entry = hist.get(bucket);
      if (entry) {
        entry.r += r;
        entry.g += g;
        entry.b += b;
        entry.count++;
      } else {
        hist.set(bucket, { r, g, b, count: 1 });
      }
    }
  }

  type WeightedPoint = [number, number, number, number];
  const points: WeightedPoint[] = [];
  for (const entry of hist.values()) {
    const c = entry.count;
    const r = entry.r / c;
    const g = entry.g / c;
    const b = entry.b / c;
    const satBoost = 1 + ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) * 4.2;
    points.push([r, g, b, Math.sqrt(c) * satBoost]);
  }

  if (points.length === 0) return new Uint8Array(paletteSize * 3);

  const pinned: [number, number, number][] = [
    [255, 255, 255],
    [11, 14, 20],
    [0, 0, 0],
    [244, 246, 250],
  ];
  const targetBoxes = Math.max(1, paletteSize - pinned.length);

  interface ColorBox {
    pts: WeightedPoint[];
    channel: 0 | 1 | 2;
    span: number;
    totalW: number;
  }

  const makeBox = (pts: WeightedPoint[]): ColorBox => {
    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let minB = 255;
    let maxB = 0;
    let totalW = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p[0] < minR) minR = p[0];
      if (p[0] > maxR) maxR = p[0];
      if (p[1] < minG) minG = p[1];
      if (p[1] > maxG) maxG = p[1];
      if (p[2] < minB) minB = p[2];
      if (p[2] > maxB) maxB = p[2];
      totalW += p[3];
    }
    const sr = (maxR - minR) * 1.15;
    const sg = (maxG - minG) * 1.45;
    const sb = maxB - minB;
    const channel: 0 | 1 | 2 = sg >= sr && sg >= sb ? 1 : sr >= sb ? 0 : 2;
    return { pts, channel, span: Math.max(sr, sg, sb), totalW };
  };

  const boxes: ColorBox[] = [makeBox(points)];
  while (boxes.length < targetBoxes) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.pts.length < 2 || b.span < 1.5) continue;
      const score = b.span * Math.pow(b.totalW, 0.36);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    const box = boxes[bestIdx];
    const ch = box.channel;
    box.pts.sort((a, b) => a[ch] - b[ch]);
    const half = 0.5 * box.totalW;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < box.pts.length - 1; i++) {
      acc += box.pts[i][3];
      if (acc >= half) {
        split = i + 1;
        break;
      }
    }
    boxes.splice(
      bestIdx,
      1,
      makeBox(box.pts.slice(0, split)),
      makeBox(box.pts.slice(split)),
    );
  }

  const palette = new Uint8Array(paletteSize * 3);
  let idx = 0;
  for (let i = 0; i < pinned.length && idx < paletteSize; i++, idx++) {
    palette[idx * 3] = pinned[i][0];
    palette[idx * 3 + 1] = pinned[i][1];
    palette[idx * 3 + 2] = pinned[i][2];
  }
  for (let i = 0; i < boxes.length && idx < paletteSize; i++, idx++) {
    const pts = boxes[i].pts;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sw = 0;
    for (let j = 0; j < pts.length; j++) {
      const w = pts[j][3];
      sr += pts[j][0] * w;
      sg += pts[j][1] * w;
      sb += pts[j][2] * w;
      sw += w;
    }
    const denom = Math.max(1e-6, sw);
    palette[idx * 3] = Math.round(Math.min(255, Math.max(0, sr / denom)));
    palette[idx * 3 + 1] = Math.round(Math.min(255, Math.max(0, sg / denom)));
    palette[idx * 3 + 2] = Math.round(Math.min(255, Math.max(0, sb / denom)));
  }
  return palette;
}

export class GifEncoder {
  readonly width: number;
  readonly height: number;
  private readonly bytes: number[] = [];
  private readonly mapRegion: (
    rgba: Uint8ClampedArray,
    fullW: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
  ) => Uint8Array;

  constructor(width: number, height: number, palette: Uint8Array, colorCount = 256) {
    this.width = width;
    this.height = height;

    const lut = new Int16Array(262144).fill(-1);
    const nearest = (r: number, g: number, b: number): number => {
      const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
      const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
      const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
      const key = ((cr >> 2) << 12) | ((cg >> 2) << 6) | (cb >> 2);
      let hit = lut[key];
      if (hit === -1) {
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < colorCount; i++) {
          const p = i * 3;
          const dr = cr - palette[p];
          const dg = cg - palette[p + 1];
          const db = cb - palette[p + 2];
          const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
          if (dist < bestDist) {
            bestDist = dist;
            best = i;
            if (dist === 0) break;
          }
        }
        hit = best;
        lut[key] = hit;
      }
      return hit;
    };

    this.mapRegion = (rgba, fullW, rx, ry, rw, rh) => {
      const indices = new Uint8Array(rw * rh);
      const stride = (rw + 2) * 3;
      let errCur = new Float32Array(stride);
      let errNext = new Float32Array(stride);
      for (let y = 0; y < rh; y++) {
        errNext.fill(0);
        const rowOff = ((ry + y) * fullW + rx) << 2;
        const dstRow = y * rw;
        for (let x = 0; x < rw; x++) {
          const px = rowOff + (x << 2);
          const eIdx = (x + 1) * 3;
          const r = rgba[px] + errCur[eIdx];
          const g = rgba[px + 1] + errCur[eIdx + 1];
          const b = rgba[px + 2] + errCur[eIdx + 2];
          const palIdx = nearest(r, g, b);
          indices[dstRow + x] = palIdx;

          const p = palIdx * 3;
          const dr = r - palette[p];
          const dg = g - palette[p + 1];
          const db = b - palette[p + 2];
          const errMag = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
          if (errMag > 0 && errMag < 34) {
            const sr = 0.72 * dr;
            const sg = 0.72 * dg;
            const sb = 0.72 * db;
            errCur[eIdx + 3] += 0.4375 * sr;
            errCur[eIdx + 4] += 0.4375 * sg;
            errCur[eIdx + 5] += 0.4375 * sb;
            errNext[eIdx - 3] += 0.1875 * sr;
            errNext[eIdx - 2] += 0.1875 * sg;
            errNext[eIdx - 1] += 0.1875 * sb;
            errNext[eIdx] += 0.3125 * sr;
            errNext[eIdx + 1] += 0.3125 * sg;
            errNext[eIdx + 2] += 0.3125 * sb;
            errNext[eIdx + 3] += 0.0625 * sr;
            errNext[eIdx + 4] += 0.0625 * sg;
            errNext[eIdx + 5] += 0.0625 * sb;
          }
        }
        const tmp = errCur;
        errCur = errNext;
        errNext = tmp;
      }
      return indices;
    };

    pushAscii(this.bytes, "GIF89a");
    pushU16LE(this.bytes, width);
    pushU16LE(this.bytes, height);
    this.bytes.push(247, 0, 0);
    for (let i = 0; i < 768; i++) this.bytes.push(palette[i] ?? 0);
    this.bytes.push(33, 255, 11);
    pushAscii(this.bytes, "NETSCAPE2.0");
    this.bytes.push(3, 1, 0, 0, 0);
  }

  addFrame(
    rgba: Uint8ClampedArray,
    delayCs = 8,
    region: { x: number; y: number; w: number; h: number } | null = null,
  ): void {
    const rx = region ? Math.max(0, region.x | 0) : 0;
    const ry = region ? Math.max(0, region.y | 0) : 0;
    const rw = region ? Math.min(this.width - rx, region.w | 0) : this.width;
    const rh = region ? Math.min(this.height - ry, region.h | 0) : this.height;
    const indices = this.mapRegion(rgba, this.width, rx, ry, rw, rh);

    this.bytes.push(33, 249, 4, 4);
    pushU16LE(this.bytes, delayCs);
    this.bytes.push(0, 0);
    this.bytes.push(44);
    pushU16LE(this.bytes, rx);
    pushU16LE(this.bytes, ry);
    pushU16LE(this.bytes, rw);
    pushU16LE(this.bytes, rh);
    this.bytes.push(0, 8);

    const compressed = lzwEncode(indices, 8);
    for (let i = 0; i < compressed.length; i++) this.bytes.push(compressed[i]);
  }

  finish(): Uint8Array {
    this.bytes.push(59);
    return new Uint8Array(this.bytes);
  }
}
