// Zero-dependency ISO/IEC 18004 QR Code matrix generator (Byte mode, ECC Level M, Versions 1-8)

interface VersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: Array<[count: number, dataLen: number]>;
  alignments: number[];
}

// Level M specifications for QR Versions 1..8 (handles up to 152 UTF-8 bytes)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, totalDataCodewords: 16, ecPerBlock: 10, blocks: [[1, 16]], alignments: [] },
  { version: 2, size: 25, totalDataCodewords: 28, ecPerBlock: 16, blocks: [[1, 28]], alignments: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 44, ecPerBlock: 26, blocks: [[1, 44]], alignments: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 64, ecPerBlock: 18, blocks: [[2, 32]], alignments: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 86, ecPerBlock: 24, blocks: [[2, 43]], alignments: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 108, ecPerBlock: 16, blocks: [[4, 27]], alignments: [6, 34] },
  { version: 7, size: 45, totalDataCodewords: 124, ecPerBlock: 18, blocks: [[4, 31]], alignments: [6, 22, 38] },
  { version: 8, size: 49, totalDataCodewords: 154, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], alignments: [6, 24, 42] },
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit length (valid for versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const maxBits = spec.totalDataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(spec.totalDataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    out[byteIdx++] = b;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < spec.totalDataCodewords) {
    out[byteIdx++] = padBytes[padIdx++ % 2];
  }
  return out;
}

function buildFinalCodewords(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  let offset = 0;
  for (const [count, dataLen] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + dataLen);
      offset += dataLen;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeEcc(block, spec.ecPerBlock));
    }
  }

  const result: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) result.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      result.push(ec[i]);
    }
  }
  return new Uint8Array(result);
}

function bchFormatBits(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return false;
  }
}

function evaluatePenalty(grid: boolean[][]): number {
  const n = grid.length;
  let penalty = 0;

  // Adjacent same-color runs in rows & columns
  for (let r = 0; r < n; r++) {
    let runRow = 1;
    let runCol = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === grid[r][c - 1]) {
        runRow++;
        if (runRow === 5) penalty += 3;
        else if (runRow > 5) penalty += 1;
      } else {
        runRow = 1;
      }
      if (grid[c][r] === grid[c - 1][r]) {
        runCol++;
        if (runCol === 5) penalty += 3;
        else if (runCol > 5) penalty += 1;
      } else {
        runCol = 1;
      }
    }
  }

  // 2x2 same-color blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  return penalty;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // Byte mode overhead: 4 bits mode + 8 bits len + 4 bits terminator = 2 bytes
  const spec =
    VERSION_SPECS.find((v) => v.totalDataCodewords >= bytes.length + 2) ??
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const truncated =
    bytes.length + 2 > spec.totalDataCodewords
      ? bytes.slice(0, spec.totalDataCodewords - 2)
      : bytes;

  const dataCodewords = encodeDataCodewords(truncated, spec);
  const allCodewords = buildFinalCodewords(dataCodewords, spec);

  const n = spec.size;
  const isFunction = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const baseModules = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    isFunction[r][c] = true;
    baseModules[r][c] = dark;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const isSep = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        setFunc(r, c, !isSep && (inBorder || inCenter));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const rCenter of spec.alignments) {
    for (const cCenter of spec.alignments) {
      if (isFunction[rCenter][cCenter]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(rCenter + dr, cCenter + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info areas & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = n - 8; i < n; i++) {
    setFunc(8, i, false);
    setFunc(i, 8, false);
  }
  setFunc(n - 8, 8, true);

  // Version info for Version >= 7
  if (spec.version >= 7) {
    const vBits = bchVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >>> i) & 1);
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data & ECC bits in zigzag columns
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < n; step++) {
      const row = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const col = right - dx;
        if (isFunction[row][col]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = Boolean((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1);
          bitIdx++;
        }
        baseModules[row][col] = dark;
      }
    }
  }

  const placeFormat = (grid: boolean[][], mask: number) => {
    // ECC Level M format indicator bits = 00
    const fmt = bchFormatBits(0b00, mask);
    for (let i = 0; i <= 5; i++) grid[8][i] = Boolean((fmt >>> (14 - i)) & 1);
    grid[8][7] = Boolean((fmt >>> 8) & 1);
    grid[8][8] = Boolean((fmt >>> 7) & 1);
    grid[7][8] = Boolean((fmt >>> 6) & 1);
    for (let i = 9; i < 15; i++) grid[14 - i][8] = Boolean((fmt >>> (14 - i)) & 1);

    for (let i = 0; i < 8; i++) grid[8][n - 1 - i] = Boolean((fmt >>> i) & 1);
    for (let i = 8; i < 15; i++) grid[n - 15 + i][8] = Boolean((fmt >>> i) & 1);
    grid[n - 8][8] = true;
  };

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestGrid = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : val !== maskBit(mask, r, c)))
    );
    placeFormat(candidate, mask);
    const penalty = evaluatePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  void bestMask;
  return bestGrid;
}
