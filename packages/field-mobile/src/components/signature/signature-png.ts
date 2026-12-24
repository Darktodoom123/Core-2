import type { SignatureStroke } from './DigitalSignatureModal';

const PADDING = 12;
const MIN_DIMENSION = 16;
const MAX_WIDTH = 480;
const MAX_HEIGHT = 240;
const STROKE_RADIUS = 1.4;
const BACKGROUND_LUMA = 255;
const INK_LUMA = 18;
const MAX_STORED_BLOCK = 65535;
const ADLER_MOD = 65521;

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const BASE64_ALPHABET =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);

    for (let n = 0; n < 256; n += 1) {
        let c = n;

        for (let k = 0; k < 8; k += 1) {
            c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }

        table[n] = c >>> 0;
    }

    return table;
})();

function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;

    for (let i = 0; i < bytes.length; i += 1) {
        c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }

    return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
    let s1 = 1;
    let s2 = 0;

    for (let i = 0; i < bytes.length; i += 1) {
        s1 = (s1 + bytes[i]) % ADLER_MOD;
        s2 = (s2 + s1) % ADLER_MOD;
    }

    return (((s2 << 16) >>> 0) | s1) >>> 0;
}

function writeUint32BE(
    target: Uint8Array,
    offset: number,
    value: number,
): void {
    target[offset] = (value >>> 24) & 0xff;
    target[offset + 1] = (value >>> 16) & 0xff;
    target[offset + 2] = (value >>> 8) & 0xff;
    target[offset + 3] = value & 0xff;
}

function encodeBase64(bytes: Uint8Array): string {
    const parts: string[] = [];

    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const has1 = i + 1 < bytes.length;
        const has2 = i + 2 < bytes.length;
        const b1 = has1 ? bytes[i + 1] : 0;
        const b2 = has2 ? bytes[i + 2] : 0;

        const triple = (b0 << 16) | (b1 << 8) | b2;

        parts.push(
            BASE64_ALPHABET[(triple >>> 18) & 0x3f],
            BASE64_ALPHABET[(triple >>> 12) & 0x3f],
            has1 ? BASE64_ALPHABET[(triple >>> 6) & 0x3f] : '=',
            has2 ? BASE64_ALPHABET[triple & 0x3f] : '=',
        );
    }

    return parts.join('');
}

function deflateStoredZlib(raw: Uint8Array): Uint8Array {
    const blockCount = Math.max(1, Math.ceil(raw.length / MAX_STORED_BLOCK));
    const output = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
    let outPos = 0;

    // Zlib header: CMF=0x78 (DEFLATE, 32K window), FLG=0x01 (check bits valid)
    output[outPos++] = 0x78;
    output[outPos++] = 0x01;

    let offset = 0;

    do {
        const len = Math.min(MAX_STORED_BLOCK, raw.length - offset);
        const isFinal = offset + len >= raw.length ? 1 : 0;
        const nlen = ~len & 0xffff;

        output[outPos++] = isFinal;
        output[outPos++] = len & 0xff;
        output[outPos++] = (len >>> 8) & 0xff;
        output[outPos++] = nlen & 0xff;
        output[outPos++] = (nlen >>> 8) & 0xff;

        if (len > 0) {
            output.set(raw.subarray(offset, offset + len), outPos);
            outPos += len;
        }

        offset += len;
    } while (offset < raw.length);

    writeUint32BE(output, outPos, adler32(raw));

    return output;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
    const chunk = new Uint8Array(12 + data.length);

    writeUint32BE(chunk, 0, data.length);

    for (let i = 0; i < 4; i += 1) {
        chunk[4 + i] = type.charCodeAt(i);
    }

    chunk.set(data, 8);
    const crc = crc32(chunk.subarray(4, 8 + data.length));

    writeUint32BE(chunk, 8 + data.length, crc);

    return chunk;
}

function drawDisc(
    pixels: Uint8Array,
    width: number,
    height: number,
    cx: number,
    cy: number,
    radius: number,
): void {
    const xMin = Math.max(0, Math.floor(cx - radius - 1));
    const xMax = Math.min(width - 1, Math.ceil(cx + radius + 1));
    const yMin = Math.max(0, Math.floor(cy - radius - 1));
    const yMax = Math.min(height - 1, Math.ceil(cy + radius + 1));

    for (let py = yMin; py <= yMax; py += 1) {
        const dy = py - cy;

        for (let px = xMin; px <= xMax; px += 1) {
            const dx = px - cx;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist <= radius - 0.5) {
                pixels[py * width + px] = INK_LUMA;
            } else if (dist < radius + 0.5) {
                const alpha = radius + 0.5 - dist;
                const candidate = Math.round(
                    BACKGROUND_LUMA - alpha * (BACKGROUND_LUMA - INK_LUMA),
                );
                const idx = py * width + px;

                if (candidate < pixels[idx]) {
                    pixels[idx] = candidate;
                }
            }
        }
    }
}

function drawSegment(
    pixels: Uint8Array,
    width: number,
    height: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(distance * 2));

    for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;

        drawDisc(pixels, width, height, x0 + dx * t, y0 + dy * t, radius);
    }
}

/** Rasterizes pen strokes into an 8-bit grayscale PNG binary. Null with no ink. */
export function signaturePngBytes(
    strokes: SignatureStroke[],
): Uint8Array | null {
    const points = strokes
        .flat()
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

    if (points.length === 0) {
        return null;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const p of points) {
        if (p.x < minX) {
            minX = p.x;
        }

        if (p.x > maxX) {
            maxX = p.x;
        }

        if (p.y < minY) {
            minY = p.y;
        }

        if (p.y > maxY) {
            maxY = p.y;
        }
    }

    const rawWidth = Math.max(1, maxX - minX) + PADDING * 2;
    const rawHeight = Math.max(1, maxY - minY) + PADDING * 2;
    const scale = Math.min(1, MAX_WIDTH / rawWidth, MAX_HEIGHT / rawHeight);
    const width = Math.max(MIN_DIMENSION, Math.ceil(rawWidth * scale));
    const height = Math.max(MIN_DIMENSION, Math.ceil(rawHeight * scale));
    const offsetX = (width - (maxX - minX) * scale) / 2 - minX * scale;
    const offsetY = (height - (maxY - minY) * scale) / 2 - minY * scale;

    const pixels = new Uint8Array(width * height);

    pixels.fill(BACKGROUND_LUMA);

    for (const stroke of strokes) {
        const valid = stroke.filter(
            (p) => Number.isFinite(p.x) && Number.isFinite(p.y),
        );

        if (valid.length === 0) {
            continue;
        }

        if (valid.length === 1) {
            drawDisc(
                pixels,
                width,
                height,
                valid[0].x * scale + offsetX,
                valid[0].y * scale + offsetY,
                STROKE_RADIUS,
            );
            continue;
        }

        for (let i = 1; i < valid.length; i += 1) {
            drawSegment(
                pixels,
                width,
                height,
                valid[i - 1].x * scale + offsetX,
                valid[i - 1].y * scale + offsetY,
                valid[i].x * scale + offsetX,
                valid[i].y * scale + offsetY,
                STROKE_RADIUS,
            );
        }
    }

    const rowStride = width + 1;
    const scanlines = new Uint8Array(height * rowStride);

    for (let y = 0; y < height; y += 1) {
        const dstOffset = y * rowStride;

        scanlines[dstOffset] = 0; // Filter type 0 (None)
        scanlines.set(
            pixels.subarray(y * width, (y + 1) * width),
            dstOffset + 1,
        );
    }

    const ihdrData = new Uint8Array(13);

    writeUint32BE(ihdrData, 0, width);
    writeUint32BE(ihdrData, 4, height);
    ihdrData[8] = 8; // Bit depth: 8
    ihdrData[9] = 0; // Color type: Grayscale
    ihdrData[10] = 0; // Compression: deflate
    ihdrData[11] = 0; // Filter: adaptive
    ihdrData[12] = 0; // Interlace: none

    const ihdr = makePngChunk('IHDR', ihdrData);
    const idat = makePngChunk('IDAT', deflateStoredZlib(scanlines));
    const iend = makePngChunk('IEND', new Uint8Array(0));

    const png = new Uint8Array(
        PNG_SIGNATURE.length + ihdr.length + idat.length + iend.length,
    );
    let pos = 0;

    png.set(PNG_SIGNATURE, pos);
    pos += PNG_SIGNATURE.length;
    png.set(ihdr, pos);
    pos += ihdr.length;
    png.set(idat, pos);
    pos += idat.length;
    png.set(iend, pos);

    return png;
}

/** A PNG data URI accepted by backend HandoverEvidenceMedia validation, or null with no ink. */
export function signaturePngDataUri(strokes: SignatureStroke[]): string | null {
    const png = signaturePngBytes(strokes);

    if (!png) {
        return null;
    }

    return `data:image/png;base64,${encodeBase64(png)}`;
}
