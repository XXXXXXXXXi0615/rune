import { inflateSync } from 'node:zlib';

/**
 * Minimal PNG decoder for Playwright screenshots (8-bit RGB/RGBA, non-interlaced).
 * Chromium/WebKit emit PNG color type 2 (RGB) or 6 (RGBA) with filters 0-4.
 */
export function decodePng(input: Buffer): { width: number; height: number; channels: number; data: Buffer } {
  const signature = input.subarray(0, 8);
  const isPng = signature.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isPng) throw new Error('not a png');

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Buffer[] = [];

  while (offset < input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString('ascii');
    const data = input.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8) throw new Error(`unsupported bit depth: ${bitDepth}`);
  if (interlace !== 0) throw new Error('interlaced png unsupported');
  // 2=RGB, 6=RGBA. Greyscale/paette not emitted by Playwright.
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : (() => { throw new Error(`unsupported color type: ${colorType}`); })();

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowSrc = y * (stride + 1) + 1;
    const rowDst = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[rowDst + x - channels] : 0;
      const up = y > 0 ? out[rowDst - stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? out[rowDst - stride + x - channels] : 0;
      const rawVal = raw[rowSrc + x];
      let value: number;
      switch (filter) {
        case 0: value = rawVal; break;
        case 1: value = rawVal + left; break;
        case 2: value = rawVal + up; break;
        case 3: value = rawVal + ((left + up) >> 1); break;
        case 4: value = rawVal + paeth(left, up, upLeft); break;
        default: throw new Error(`bad filter ${filter}`);
      }
      out[rowDst + x] = value & 0xff;
    }
  }

  return { width, height, channels, data: out };
}

/** Per-pixel absolute channel difference sum (r+g+b). */
export function pixelDiff(a: Buffer, offsetA: number, b: Buffer, offsetB: number): number {
  return Math.abs(a[offsetA] - b[offsetB]) + Math.abs(a[offsetA + 1] - b[offsetB + 1]) + Math.abs(a[offsetA + 2] - b[offsetB + 2]);
}

/** Signed per-channel drift of b relative to a (b - a summed over area). */
export function pixelBias(a: Buffer, offsetA: number, b: Buffer, offsetB: number): [number, number, number] {
  return [b[offsetB] - a[offsetA], b[offsetB + 1] - a[offsetA + 1], b[offsetB + 2] - a[offsetA + 2]];
}
