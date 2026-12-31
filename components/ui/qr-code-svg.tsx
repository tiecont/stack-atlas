import styles from './qr-code-svg.module.css';

/**
 * Pure TypeScript zero-dependency ISO/IEC 18004 QR Code matrix generator
 * supporting Byte mode, Error Correction Level L, Versions 1–10 (up to 271 UTF-8 bytes).
 */

type QrVersionSpec = {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: ReadonlyArray<{ count: number; dataCodewords: number }>;
  alignment: readonly number[];
};

const QR_VERSIONS_L: readonly QrVersionSpec[] = [
  {
    version: 1,
    size: 21,
    dataCodewords: 19,
    ecPerBlock: 7,
    blocks: [{ count: 1, dataCodewords: 19 }],
    alignment: [],
  },
  {
    version: 2,
    size: 25,
    dataCodewords: 34,
    ecPerBlock: 10,
    blocks: [{ count: 1, dataCodewords: 34 }],
    alignment: [6, 18],
  },
  {
    version: 3,
    size: 29,
    dataCodewords: 55,
    ecPerBlock: 15,
    blocks: [{ count: 1, dataCodewords: 55 }],
    alignment: [6, 22],
  },
  {
    version: 4,
    size: 33,
    dataCodewords: 80,
    ecPerBlock: 20,
    blocks: [{ count: 1, dataCodewords: 80 }],
    alignment: [6, 26],
  },
  {
    version: 5,
    size: 37,
    dataCodewords: 108,
    ecPerBlock: 26,
    blocks: [{ count: 1, dataCodewords: 108 }],
    alignment: [6, 30],
  },
  {
    version: 6,
    size: 41,
    dataCodewords: 136,
    ecPerBlock: 18,
    blocks: [{ count: 2, dataCodewords: 68 }],
    alignment: [6, 34],
  },
  {
    version: 7,
    size: 45,
    dataCodewords: 156,
    ecPerBlock: 20,
    blocks: [{ count: 2, dataCodewords: 78 }],
    alignment: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    dataCodewords: 194,
    ecPerBlock: 24,
    blocks: [{ count: 2, dataCodewords: 97 }],
    alignment: [6, 24, 42],
  },
  {
    version: 9,
    size: 53,
    dataCodewords: 232,
    ecPerBlock: 30,
    blocks: [{ count: 2, dataCodewords: 116 }],
    alignment: [6, 26, 46],
  },
  {
    version: 10,
    size: 57,
    dataCodewords: 274,
    ecPerBlock: 18,
    blocks: [
      { count: 2, dataCodewords: 68 },
      { count: 2, dataCodewords: 69 },
    ],
    alignment: [6, 28, 50],
  },
];

// GF(256) exp/log lookup tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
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
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function reedSolomonGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j]! ^ poly[j]!) & 0xff;
      next[j + 1] = (next[j + 1]! ^ gfMul(poly[j]!, root)) & 0xff;
    }
    poly = next;
  }
  return poly;
}

function reedSolomonRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = reedSolomonGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        rem[j] = (rem[j]! ^ gfMul(gen[j + 1]!, factor)) & 0xff;
      }
    }
  }
  return rem;
}

function computeFormatBits(mask: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | (mask & 0b111);
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  }
  return (version << 12) | rem;
}

export const MAX_QR_PAYLOAD_BYTES = 271;

function selectVersion(byteLength: number): QrVersionSpec {
  for (const spec of QR_VERSIONS_L) {
    const countBits = spec.version >= 10 ? 16 : 8;
    const capacityBytes = Math.floor((spec.dataCodewords * 8 - 4 - countBits) / 8);
    if (byteLength <= capacityBytes) return spec;
  }
  throw new RangeError(
    `QR payload exceeds maximum capacity of ${MAX_QR_PAYLOAD_BYTES} UTF-8 bytes (received ${byteLength}).`,
  );
}

function encodeCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  const countBits = spec.version >= 10 ? 16 : 8;
  const maxBytes = Math.floor((spec.dataCodewords * 8 - 4 - countBits) / 8);
  if (bytes.length > maxBytes) {
    throw new RangeError(
      `QR payload (${bytes.length} bytes) exceeds version ${spec.version} capacity (${maxBytes} bytes).`,
    );
  }

  // Mode indicator 0100 (Byte)
  pushBits(0b0100, 4);
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i]!, 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) {
      byte = (byte << 1) | bits[i * 8 + b]!;
    }
    dataWords[i] = byte;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  for (let i = bits.length / 8; i < spec.dataCodewords; i += 1) {
    dataWords[i] = padBytes[padIdx % 2]!;
    padIdx += 1;
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const group of spec.blocks) {
    for (let c = 0; c < group.count; c += 1) {
      const slice = dataWords.subarray(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(slice);
      ecBlocks.push(reedSolomonRemainder(slice, spec.ecPerBlock));
    }
  }

  const maxDataBlockLen = Math.max(...dataBlocks.map((b) => b.length));
  const interleaved: number[] = [];
  for (let i = 0; i < maxDataBlockLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]!);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[i]!);
    }
  }
  return Uint8Array.from(interleaved);
}

function maskCondition(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function penaltyScore(matrix: boolean[][]): number {
  const n = matrix.length;
  let score = 0;
  let darkCount = 0;

  for (let r = 0; r < n; r += 1) {
    let runColor = matrix[r]![0]!;
    let runLen = 1;
    if (runColor) darkCount += 1;
    for (let c = 1; c < n; c += 1) {
      const val = matrix[r]![c]!;
      if (val) darkCount += 1;
      if (val === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  for (let c = 0; c < n; c += 1) {
    let runColor = matrix[0]![c]!;
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      const val = matrix[r]![c]!;
      if (val === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = matrix[r]![c]!;
      if (v === matrix[r]![c + 1] && v === matrix[r + 1]![c] && v === matrix[r + 1]![c + 1]) {
        score += 3;
      }
    }
  }

  const ratio = Math.abs((darkCount * 100) / (n * n) - 50);
  score += Math.floor(ratio / 5) * 10;
  return score;
}

export type QrMatrixResult = {
  version: number;
  size: number;
  modules: boolean[][];
};

export function generateQrMatrix(value: string): QrMatrixResult {
  const bytes = new TextEncoder().encode(value || ' ');
  const spec = selectVersion(bytes.length);
  const n = spec.size;
  const codewords = encodeCodewords(bytes, spec);

  const isFunction = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const baseModules = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFunction = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    isFunction[r]![c] = true;
    baseModules[r]![c] = dark;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunction(r, c, inOuter && (onBorder || inInner));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignment;
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === centers.length - 1) ||
        (i === centers.length - 1 && j === 0)
      ) {
        continue;
      }
      const cr = centers[i]!;
      const cc = centers[j]!;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunction(cr + dr, cc + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info cells + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunction[8]![i]) setFunction(8, i, false);
    if (!isFunction[i]![8]) setFunction(i, 8, false);
  }
  for (let i = n - 8; i < n; i += 1) {
    setFunction(8, i, false);
    setFunction(i, 8, false);
  }
  setFunction(n - 8, 8, true);

  // Version info for Version >= 7
  if (spec.version >= 7) {
    const versionBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((versionBits >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, bit);
      setFunction(b, a, bit);
    }
  }

  // Place interleaved data + EC codewords in zigzag columns
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      const row = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const col = right - dx;
        if (isFunction[row]![col]) continue;
        let bit = false;
        if (bitIndex < totalBits) {
          bit = ((codewords[bitIndex >>> 3]! >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        baseModules[row]![col] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 mask patterns and pick optimal lowest penalty
  let bestMatrix = baseModules;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (isFunction[r]![c] ? val : maskCondition(mask, r, c) ? !val : val)),
    );
    const fmt = computeFormatBits(mask);
    // Write format info around top-left and split edges
    const fmtBit = (i: number) => ((fmt >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i += 1) candidate[8]![i] = fmtBit(14 - i);
    candidate[8]![7] = fmtBit(8);
    candidate[8]![8] = fmtBit(7);
    candidate[7]![8] = fmtBit(6);
    for (let i = 9; i < 15; i += 1) candidate[14 - i]![8] = fmtBit(14 - i);

    for (let i = 0; i < 8; i += 1) candidate[8]![n - 1 - i] = fmtBit(i);
    for (let i = 8; i < 15; i += 1) candidate[n - 15 + i]![8] = fmtBit(i);
    candidate[n - 8]![8] = true;

    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMatrix = candidate;
    }
  }

  return { version: spec.version, size: n, modules: bestMatrix };
}

export type QrCodeSvgProps = {
  value: string;
  size?: number;
  quietZone?: number;
  label?: string;
  caption?: string;
  className?: string;
};

export function QrCodeSvg({
  value,
  size = 184,
  quietZone = 4,
  label = 'Authenticator QR code',
  caption,
  className,
}: QrCodeSvgProps) {
  let matrix: QrMatrixResult | null = null;
  let overflowError: string | null = null;
  try {
    matrix = generateQrMatrix(value);
  } catch (cause) {
    overflowError =
      cause instanceof Error
        ? cause.message
        : `QR payload exceeds maximum capacity of ${MAX_QR_PAYLOAD_BYTES} bytes.`;
  }

  if (!matrix || overflowError) {
    return (
      <figure className={className ? `${styles.frame} ${className}` : styles.frame}>
        <div role="alert" className={styles.caption} style={{ maxWidth: size, padding: 12 }}>
          <strong>QR code unavailable</strong>
          <p>{overflowError}</p>
        </div>
        {caption && <figcaption className={styles.caption}>{caption}</figcaption>}
      </figure>
    );
  }

  const { size: moduleCount, modules } = matrix;
  const viewSize = moduleCount + quietZone * 2;
  const pathCommands: string[] = [];

  for (let r = 0; r < moduleCount; r += 1) {
    for (let c = 0; c < moduleCount; c += 1) {
      if (modules[r]![c]) {
        pathCommands.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }

  return (
    <figure className={className ? `${styles.frame} ${className}` : styles.frame}>
      <svg
        className={styles.svg}
        width={size}
        height={size}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label={label}
      >
        <rect width={viewSize} height={viewSize} fill="#ffffff" />
        <path d={pathCommands.join('')} fill="#0f1e24" />
      </svg>
      {caption && <figcaption className={styles.caption}>{caption}</figcaption>}
    </figure>
  );
}
