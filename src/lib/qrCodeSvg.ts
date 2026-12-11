/**
 * Zero-dependency, deterministic QR Code Model 2 SVG generator (Byte mode, ECC Level M).
 * Runs 100% locally in the browser without external APIs or network calls.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < ecLen; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

interface QrVersionSpec {
  version: number;
  totalCodewords: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  alignment: number[];
}

// QR Code Model 2 — ECC Level M specs for Versions 1..12 (supports up to 287 UTF-8 bytes)
const VERSION_SPECS_M: QrVersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, alignment: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, alignment: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, alignment: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, alignment: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, alignment: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, alignment: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, alignment: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, alignment: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, alignment: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, alignment: [6, 28, 50] },
  { version: 11, totalCodewords: 404, ecPerBlock: 30, g1Blocks: 1, g1Data: 50, g2Blocks: 4, g2Data: 51, alignment: [6, 30, 54] },
  { version: 12, totalCodewords: 466, ecPerBlock: 22, g1Blocks: 6, g1Data: 36, g2Blocks: 2, g2Data: 37, alignment: [6, 32, 58] },
];

function selectVersionSpec(byteLength: number): QrVersionSpec {
  for (const spec of VERSION_SPECS_M) {
    const dataCapacity = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
    const countBits = spec.version <= 9 ? 8 : 16;
    const headerBits = 4 + countBits;
    const availableBytes = Math.floor((dataCapacity * 8 - headerBits) / 8);
    if (byteLength <= availableBytes) return spec;
  }
  throw new Error('QR-kód tartalom túl hosszú (max. ~287 bájt támogatott).');
}

function encodeCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const totalDataBytes = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  // Character count indicator
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  // Payload bytes
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }
  // Terminator (up to 4 zeros)
  const maxBits = totalDataBytes * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminatorLen; i += 1) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);
  // Pad codewords 0xEC, 0x11
  let padIndex = 0;
  while (bits.length < maxBits) {
    pushBits(padIndex % 2 === 0 ? 0xec : 0x11, 8);
    padIndex += 1;
  }

  const dataBytes = new Uint8Array(totalDataBytes);
  for (let i = 0; i < totalDataBytes; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) {
      b = (b << 1) | bits[i * 8 + j];
    }
    dataBytes[i] = b;
  }

  // Split into blocks and compute RS ECC
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks; i += 1) {
    const block = dataBytes.slice(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Blocks; i += 1) {
    const block = dataBytes.slice(offset, offset + spec.g2Data);
    offset += spec.g2Data;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, spec.ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const out = new Uint8Array(spec.totalCodewords);
  let outIdx = 0;
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  for (let col = 0; col < maxDataLen; col += 1) {
    for (const block of dataBlocks) {
      if (col < block.length) {
        out[outIdx] = block[col];
        outIdx += 1;
      }
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col += 1) {
    for (const block of ecBlocks) {
      out[outIdx] = block[col];
      outIdx += 1;
    }
  }
  return out;
}

function buildBaseMatrix(spec: QrVersionSpec): {
  size: number;
  modules: Int8Array;
  reserved: Uint8Array;
} {
  const size = spec.version * 4 + 17;
  const modules = new Int8Array(size * size);
  const reserved = new Uint8Array(size * size);

  const setModule = (r: number, c: number, dark: boolean, isReserved = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r * size + c] = dark ? 1 : 0;
    if (isReserved) reserved[r * size + c] = 1;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, inOuter && (onBorder || inCenter), true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    setModule(6, i, dark, true);
    setModule(i, 6, dark, true);
  }

  // Alignment patterns (skip only the 3 corners overlapping finder patterns)
  const centers = spec.alignment;
  for (const rCenter of centers) {
    for (const cCenter of centers) {
      const overlapsFinder =
        (rCenter <= 8 && cCenter <= 8) ||
        (rCenter <= 8 && cCenter >= size - 9) ||
        (rCenter >= size - 9 && cCenter <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(rCenter + dr, cCenter + dc, dark, true);
        }
      }
    }
  }

  // Dark module
  setModule(4 * spec.version + 9, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8 * size + i] = 1;
      reserved[i * size + 8] = 1;
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    reserved[8 * size + i] = 1;
    reserved[i * size + 8] = 1;
  }

  // Version info for version >= 7
  if (spec.version >= 7) {
    let vBits = spec.version << 12;
    let rem = vBits;
    for (let i = 17; i >= 12; i -= 1) {
      if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    vBits |= rem;
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      setModule(a, b, dark, true);
      setModule(b, a, dark, true);
    }
  }

  return { size, modules, reserved };
}

function placeDataBits(
  size: number,
  modules: Int8Array,
  reserved: Uint8Array,
  codewords: Uint8Array
): void {
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = right - dc;
        if (reserved[r * size + c]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          const cw = codewords[bitIndex >> 3];
          dark = ((cw >> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        modules[r * size + c] = dark ? 1 : 0;
      }
    }
    upward = !upward;
  }
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function writeFormatInfo(size: number, modules: Int8Array, mask: number): void {
  // ECC Level M = 00
  const data = (0b00 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  // k = 0 is MSB (bit 14), k = 14 is LSB (bit 0)
  for (let k = 0; k <= 5; k += 1) {
    const dark = ((bits >> (14 - k)) & 1) === 1 ? 1 : 0;
    modules[8 * size + k] = dark;
    modules[(size - 1 - k) * size + 8] = dark;
  }
  const bit8 = ((bits >> 8) & 1) === 1 ? 1 : 0; // k = 6
  modules[8 * size + 7] = bit8;
  modules[(size - 7) * size + 8] = bit8;

  const bit7 = ((bits >> 7) & 1) === 1 ? 1 : 0; // k = 7
  modules[8 * size + 8] = bit7;
  modules[8 * size + (size - 8)] = bit7;

  const bit6 = ((bits >> 6) & 1) === 1 ? 1 : 0; // k = 8
  modules[7 * size + 8] = bit6;
  modules[8 * size + (size - 7)] = bit6;

  for (let k = 9; k < 15; k += 1) {
    const dark = ((bits >> (14 - k)) & 1) === 1 ? 1 : 0;
    modules[(14 - k) * size + 8] = dark;
    modules[8 * size + (size - 15 + k)] = dark;
  }
}

function penaltyScore(size: number, modules: Int8Array): number {
  let score = 0;
  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < size; r += 1) {
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r * size + c] === modules[r * size + c - 1]) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += runLen - 2;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += runLen - 2;
  }
  for (let c = 0; c < size; c += 1) {
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r * size + c] === modules[(r - 1) * size + c]) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += runLen - 2;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += runLen - 2;
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r * size + c];
      if (
        modules[r * size + c + 1] === v &&
        modules[(r + 1) * size + c] === v &&
        modules[(r + 1) * size + c + 1] === v
      ) {
        score += 3;
      }
    }
  }
  return score;
}

export function generateQrCodeMatrix(text: string): { size: number; modules: Int8Array } {
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersionSpec(bytes.length);
  const codewords = encodeCodewords(bytes, spec);
  const base = buildBaseMatrix(spec);
  placeDataBits(base.size, base.modules, base.reserved, codewords);

  let bestMask = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestModules = new Int8Array(base.modules);

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = new Int8Array(base.modules);
    for (let r = 0; r < base.size; r += 1) {
      for (let c = 0; c < base.size; c += 1) {
        const idx = r * base.size + c;
        if (!base.reserved[idx] && maskCondition(mask, r, c)) {
          candidate[idx] ^= 1;
        }
      }
    }
    writeFormatInfo(base.size, candidate, mask);
    const score = penaltyScore(base.size, candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  void bestMask;
  return { size: base.size, modules: bestModules };
}

export function generateQrCodeSvg(text: string, marginModules = 4): string {
  const { size, modules } = generateQrCodeMatrix(text);
  const totalSize = size + marginModules * 2;
  const rects: string[] = [];

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r * size + c] === 1) {
        rects.push(`M${c + marginModules},${r + marginModules}h1v1h-1z`);
      }
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR jelenléti kód">` +
    `<rect width="${totalSize}" height="${totalSize}" fill="#ffffff"/>` +
    `<path d="${rects.join('')}" fill="#0f172a"/>` +
    `</svg>`
  );
}

export function generateQrCodeDataUrl(text: string, marginModules = 4): string {
  const svg = generateQrCodeSvg(text, marginModules);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
