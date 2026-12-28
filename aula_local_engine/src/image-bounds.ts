export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 25_000_000;
export const MAX_TIFF_PAGES = 4;
export const MAX_TIFF_IFD_ENTRIES = 512;

export type ImageBoundsWarning =
  | "image_dimensions_exceeded"
  | "tiff_too_many_pages"
  | "tiff_invalid_structure";

export type ImageBoundsResult =
  | { ok: true; width?: number; height?: number; pages?: number }
  | { ok: false; warning: ImageBoundsWarning };

function checkDims(width: number, height: number): ImageBoundsResult {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return { ok: false, warning: "image_dimensions_exceeded" };
  }
  return { ok: true, width, height };
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function validatePngBounds(buffer: Buffer): ImageBoundsResult {
  if (buffer.length < 24) return { ok: true };
  if (buffer.subarray(12, 16).toString("ascii") !== "IHDR") {
    return { ok: true };
  }
  return checkDims(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
}

function validateBmpBounds(buffer: Buffer): ImageBoundsResult {
  if (buffer.length < 26) return { ok: true };
  const dibSize = buffer.readUInt32LE(14);
  if (dibSize === 12) {
    return checkDims(buffer.readUInt16LE(18), buffer.readUInt16LE(20));
  }
  return checkDims(buffer.readInt32LE(18), Math.abs(buffer.readInt32LE(22)));
}

function validateJpegBounds(buffer: Buffer): ImageBoundsResult {
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) break;
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    if (marker === undefined) break;
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > buffer.length) break;
    const segLen = buffer.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buffer.length) break;
    if (isJpegSofMarker(marker) && segLen >= 7 && offset + 7 <= buffer.length) {
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      return checkDims(width, height);
    }
    offset += segLen;
  }
  return { ok: true };
}

function validateWebpBounds(buffer: Buffer): ImageBoundsResult {
  if (buffer.length < 30) return { ok: true };
  const chunk = buffer.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X") {
    const width = buffer.readUIntLE(24, 3) + 1;
    const height = buffer.readUIntLE(27, 3) + 1;
    return checkDims(width, height);
  }
  if (chunk === "VP8 ") {
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) {
      return { ok: true };
    }
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return checkDims(width, height);
  }
  if (chunk === "VP8L" && buffer[20] === 0x2f) {
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return checkDims(width, height);
  }
  return { ok: true };
}

function validateTiffBounds(buffer: Buffer, littleEndian: boolean): ImageBoundsResult {
  if (buffer.length < 8) return { ok: true };
  const readU16 = (off: number): number =>
    littleEndian ? buffer.readUInt16LE(off) : buffer.readUInt16BE(off);
  const readU32 = (off: number): number =>
    littleEndian ? buffer.readUInt32LE(off) : buffer.readUInt32BE(off);

  const visited = new Set<number>();
  let ifdOffset = readU32(4);
  let pages = 0;
  let firstWidth: number | undefined;
  let firstHeight: number | undefined;

  while (ifdOffset !== 0) {
    if (visited.has(ifdOffset)) {
      return { ok: false, warning: "tiff_invalid_structure" };
    }
    visited.add(ifdOffset);

    if (ifdOffset < 8 || ifdOffset + 2 > buffer.length) {
      return { ok: false, warning: "tiff_invalid_structure" };
    }
    const numEntries = readU16(ifdOffset);
    if (numEntries > MAX_TIFF_IFD_ENTRIES) {
      return { ok: false, warning: "tiff_invalid_structure" };
    }
    const nextPtrOffset = ifdOffset + 2 + numEntries * 12;
    if (nextPtrOffset + 4 > buffer.length) {
      return { ok: false, warning: "tiff_invalid_structure" };
    }

    pages += 1;
    if (pages > MAX_TIFF_PAGES) {
      return { ok: false, warning: "tiff_too_many_pages" };
    }

    let width: number | undefined;
    let height: number | undefined;
    for (let i = 0; i < numEntries; i += 1) {
      const entryOff = ifdOffset + 2 + i * 12;
      const tag = readU16(entryOff);
      if (tag !== 256 && tag !== 257) continue;
      const fieldType = readU16(entryOff + 2);
      const count = readU32(entryOff + 4);
      if (count !== 1) continue;
      let val: number | undefined;
      if (fieldType === 3) {
        val = readU16(entryOff + 8);
      } else if (fieldType === 4) {
        val = readU32(entryOff + 8);
      }
      if (val !== undefined) {
        if (tag === 256) width = val;
        if (tag === 257) height = val;
      }
    }

    if (width !== undefined && height !== undefined) {
      const check = checkDims(width, height);
      if (!check.ok) return check;
      if (firstWidth === undefined) {
        firstWidth = width;
        firstHeight = height;
      }
    }

    ifdOffset = readU32(nextPtrOffset);
  }

  return {
    ok: true,
    ...(firstWidth !== undefined ? { width: firstWidth } : {}),
    ...(firstHeight !== undefined ? { height: firstHeight } : {}),
    pages,
  };
}

export function validateImageBounds(buffer: Buffer): ImageBoundsResult {
  // PNG
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return validatePngBounds(buffer);
  }
  // JPEG
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return validateJpegBounds(buffer);
  }
  // WebP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return validateWebpBounds(buffer);
  }
  // BMP
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return validateBmpBounds(buffer);
  }
  // BigTIFF (explicitly rejected)
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0x49 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x2b &&
      buffer[3] === 0x00) ||
      (buffer[0] === 0x4d &&
        buffer[1] === 0x4d &&
        buffer[2] === 0x00 &&
        buffer[3] === 0x2b))
  ) {
    return { ok: false, warning: "tiff_invalid_structure" };
  }
  // Classic TIFF
  if (buffer.length >= 4) {
    const isLe =
      buffer[0] === 0x49 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x2a &&
      buffer[3] === 0x00;
    const isBe =
      buffer[0] === 0x4d &&
      buffer[1] === 0x4d &&
      buffer[2] === 0x00 &&
      buffer[3] === 0x2a;
    if (isLe || isBe) {
      return validateTiffBounds(buffer, isLe);
    }
  }
  return { ok: true };
}
