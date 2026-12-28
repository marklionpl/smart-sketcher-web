/**
 * Client-side image preparation for smART sketcher Projector 2.0.
 *
 * Ports the exact 160x128 contain composition and Floyd-Steinberg RGB565
 * dithering pipeline from app/main.py so the browser prepares identical
 * 40,960-byte payloads locally without any backend.
 */

export const NATIVE_WIDTH = 160;
export const NATIVE_HEIGHT = 128;
export const RGB565_BYTES_PER_PIXEL = 2;
export const RGB565_LINE_BYTES = NATIVE_WIDTH * RGB565_BYTES_PER_PIXEL;
export const RGB565_OUTPUT_BYTES = NATIVE_HEIGHT * RGB565_LINE_BYTES;

function clampChannel(value) {
  if (value < 0.0) return 0.0;
  if (value > 255.0) return 255.0;
  return value;
}

function quantize(value, maxValue) {
  const quantized = Math.floor((clampChannel(value) * maxValue / 255.0) + 0.5);
  if (quantized < 0) return 0;
  if (quantized > maxValue) return maxValue;
  return quantized;
}

/**
 * Convert a 160x128 RGBA byte array into big-endian RGB565 with Floyd-Steinberg
 * dithering, plus an RGBA preview buffer showing the quantized colors.
 *
 * Kept pure (no DOM dependencies) for direct Node.js parity testing.
 *
 * @param {Uint8Array|Uint8ClampedArray} rgbaBytes
 * @returns {{ payload: Uint8Array, previewRgba: Uint8ClampedArray }}
 */
export function encodeRgb565FloydSteinberg(rgbaBytes) {
  const pixelCount = NATIVE_WIDTH * NATIVE_HEIGHT;
  const expectedRgbaLength = pixelCount * 4;
  if (!rgbaBytes || rgbaBytes.length !== expectedRgbaLength) {
    throw new Error(`Expected ${expectedRgbaLength} RGBA bytes for ${NATIVE_WIDTH}x${NATIVE_HEIGHT} image.`);
  }

  const pixels = new Float64Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i += 1) {
    const srcOffset = i * 4;
    const dstOffset = i * 3;
    pixels[dstOffset] = rgbaBytes[srcOffset];
    pixels[dstOffset + 1] = rgbaBytes[srcOffset + 1];
    pixels[dstOffset + 2] = rgbaBytes[srcOffset + 2];
  }

  const payload = new Uint8Array(RGB565_OUTPUT_BYTES);
  const previewRgba = new Uint8ClampedArray(expectedRgbaLength);

  function addError(xPos, yPos, errR, errG, errB, factor) {
    if (xPos < 0 || xPos >= NATIVE_WIDTH || yPos < 0 || yPos >= NATIVE_HEIGHT) {
      return;
    }
    const base = ((yPos * NATIVE_WIDTH) + xPos) * 3;
    pixels[base] += errR * factor;
    pixels[base + 1] += errG * factor;
    pixels[base + 2] += errB * factor;
  }

  let outIdx = 0;
  for (let y = 0; y < NATIVE_HEIGHT; y += 1) {
    for (let x = 0; x < NATIVE_WIDTH; x += 1) {
      const pixelIndex = (y * NATIVE_WIDTH) + x;
      const base = pixelIndex * 3;

      const oldR = clampChannel(pixels[base]);
      const oldG = clampChannel(pixels[base + 1]);
      const oldB = clampChannel(pixels[base + 2]);

      const r5 = quantize(oldR, 31);
      const g6 = quantize(oldG, 63);
      const b5 = quantize(oldB, 31);

      const newR = r5 * 255.0 / 31.0;
      const newG = g6 * 255.0 / 63.0;
      const newB = b5 * 255.0 / 31.0;

      const errR = oldR - newR;
      const errG = oldG - newG;
      const errB = oldB - newB;

      const packed = (r5 << 11) | (g6 << 5) | b5;
      payload[outIdx] = (packed >> 8) & 0xff;
      payload[outIdx + 1] = packed & 0xff;
      outIdx += 2;

      const previewBase = pixelIndex * 4;
      previewRgba[previewBase] = Math.round(newR);
      previewRgba[previewBase + 1] = Math.round(newG);
      previewRgba[previewBase + 2] = Math.round(newB);
      previewRgba[previewBase + 3] = 255;

      addError(x + 1, y, errR, errG, errB, 7.0 / 16.0);
      addError(x - 1, y + 1, errR, errG, errB, 3.0 / 16.0);
      addError(x, y + 1, errR, errG, errB, 5.0 / 16.0);
      addError(x + 1, y + 1, errR, errG, errB, 1.0 / 16.0);
    }
  }

  return { payload, previewRgba };
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below for formats like SVG or older browsers.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not decode the selected image."));
      image.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

// Decoding a big photo is slow, so keep the last one for when it is rotated.
let lastDecoded = null;

function decodeCached(file) {
  if (!lastDecoded || lastDecoded.file !== file) {
    if (lastDecoded) lastDecoded.promise.then((decoded) => decoded.cleanup()).catch(() => {});
    const entry = { file, promise: decodeImageSource(file) };
    entry.promise.catch(() => {
      if (lastDecoded === entry) lastDecoded = null;
    });
    lastDecoded = entry;
  }
  return lastDecoded.promise;
}

function validateRgba(rgbaBytes, width, height) {
  const expectedRgbaLength = width * height * 4;
  if (!rgbaBytes || rgbaBytes.length !== expectedRgbaLength) {
    throw new Error(`Expected ${expectedRgbaLength} RGBA bytes for ${width}x${height} image.`);
  }
  return expectedRgbaLength;
}

function normalizeStrength(strength) {
  const num = Number(strength);
  if (!Number.isFinite(num)) return 50;
  if (num < 0) return 0;
  if (num > 100) return 100;
  return num;
}

function toGrayscale(rgbaBytes, width, height) {
  const pixelCount = width * height;
  const gray = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    gray[i] = (0.299 * rgbaBytes[o]) + (0.587 * rgbaBytes[o + 1]) + (0.114 * rgbaBytes[o + 2]);
  }
  return gray;
}

function separableBoxBlur(src, width, height, radius) {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) {
    return new Float32Array(src);
  }
  const winSize = (r * 2) + 1;
  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);

  // Horizontal pass with edge clamping.
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k += 1) {
      const idx = k < 0 ? 0 : (k >= width ? width - 1 : k);
      sum += src[row + idx];
    }
    temp[row] = sum / winSize;
    for (let x = 1; x < width; x += 1) {
      const addX = x + r;
      const subX = x - r - 1;
      sum += src[row + (addX >= width ? width - 1 : addX)];
      sum -= src[row + (subX < 0 ? 0 : subX)];
      temp[row + x] = sum / winSize;
    }
  }

  // Vertical pass with edge clamping.
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let k = -r; k <= r; k += 1) {
      const idx = k < 0 ? 0 : (k >= height ? height - 1 : k);
      sum += temp[(idx * width) + x];
    }
    dst[x] = sum / winSize;
    for (let y = 1; y < height; y += 1) {
      const addY = y + r;
      const subY = y - r - 1;
      sum += temp[((addY >= height ? height - 1 : addY) * width) + x];
      sum -= temp[((subY < 0 ? 0 : subY) * width) + x];
      dst[(y * width) + x] = sum / winSize;
    }
  }

  return dst;
}

/**
 * Direct big-endian RGB565 packing without dithering noise.
 *
 * Kept pure (no DOM dependencies) for crisp line-art and sketch modes.
 *
 * @param {Uint8Array|Uint8ClampedArray} rgbaBytes
 * @returns {{ payload: Uint8Array, previewRgba: Uint8ClampedArray }}
 */
export function encodeRgb565Direct(rgbaBytes) {
  const pixelCount = NATIVE_WIDTH * NATIVE_HEIGHT;
  const expectedRgbaLength = validateRgba(rgbaBytes, NATIVE_WIDTH, NATIVE_HEIGHT);

  const payload = new Uint8Array(RGB565_OUTPUT_BYTES);
  const previewRgba = new Uint8ClampedArray(expectedRgbaLength);

  let outIdx = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const srcOffset = i * 4;
    const r5 = quantize(rgbaBytes[srcOffset], 31);
    const g6 = quantize(rgbaBytes[srcOffset + 1], 63);
    const b5 = quantize(rgbaBytes[srcOffset + 2], 31);

    const packed = (r5 << 11) | (g6 << 5) | b5;
    payload[outIdx] = (packed >> 8) & 0xff;
    payload[outIdx + 1] = packed & 0xff;
    outIdx += 2;

    previewRgba[srcOffset] = Math.round((r5 * 255.0) / 31.0);
    previewRgba[srcOffset + 1] = Math.round((g6 * 255.0) / 63.0);
    previewRgba[srcOffset + 2] = Math.round((b5 * 255.0) / 31.0);
    previewRgba[srcOffset + 3] = 255;
  }

  return { payload, previewRgba };
}

/**
 * Convert a scanned coloring page or high-contrast drawing into pure black &
 * white (0 / 255) lines with shadow removal via radius-8 box-blur background
 * normalization.
 *
 * Kept pure (no DOM dependencies).
 *
 * @param {Uint8Array|Uint8ClampedArray} rgbaBytes
 * @param {number} [width=NATIVE_WIDTH]
 * @param {number} [height=NATIVE_HEIGHT]
 * @param {number} [strength=50] - 0..100 (higher catches lighter lines).
 * @returns {Uint8ClampedArray}
 */
export function applyCrispOutline(
  rgbaBytes,
  width = NATIVE_WIDTH,
  height = NATIVE_HEIGHT,
  strength = 50,
) {
  const expectedRgbaLength = validateRgba(rgbaBytes, width, height);
  const s = normalizeStrength(strength);
  const gray = toGrayscale(rgbaBytes, width, height);
  const bg = separableBoxBlur(gray, width, height, 8);
  const threshold = 140.0 + (s * 0.95);

  const out = new Uint8ClampedArray(expectedRgbaLength);
  const pixelCount = width * height;
  for (let i = 0; i < pixelCount; i += 1) {
    const clean = clampChannel((255.0 * gray[i]) / Math.max(1.0, bg[i]));
    const value = clean < threshold ? 0 : 255;
    const o = i * 4;
    out[o] = value;
    out[o + 1] = value;
    out[o + 2] = value;
    out[o + 3] = 255;
  }

  return out;
}

/**
 * Convert a photograph into clean single-contour sketch lines on pure #FFFFFF
 * using local-contrast Color Dodge / Divide (radius-4 separable box blur)
 * followed by a crisp contrast curve and white-floor cutoff.
 *
 * Kept pure (no DOM dependencies).
 *
 * @param {Uint8Array|Uint8ClampedArray} rgbaBytes
 * @param {number} [width=NATIVE_WIDTH]
 * @param {number} [height=NATIVE_HEIGHT]
 * @param {number} [strength=50] - 0..100 (higher darkens and brings out finer contours).
 * @returns {Uint8ClampedArray}
 */
export function applyPhotoToSketch(
  rgbaBytes,
  width = NATIVE_WIDTH,
  height = NATIVE_HEIGHT,
  strength = 50,
) {
  const expectedRgbaLength = validateRgba(rgbaBytes, width, height);
  const s = normalizeStrength(strength);
  const gray = toGrayscale(rgbaBytes, width, height);
  const blur = separableBoxBlur(gray, width, height, 4);

  const whiteFloor = 205.0 + (s * 0.43);
  const blackFloor = 45.0 + (s * 1.15);
  const span = Math.max(1.0, whiteFloor - blackFloor);

  const out = new Uint8ClampedArray(expectedRgbaLength);
  const pixelCount = width * height;
  for (let i = 0; i < pixelCount; i += 1) {
    // +1 prevents solid pure-black regions from dividing by zero or filling solid black.
    const dodge = clampChannel((255.0 * (gray[i] + 1.0)) / (blur[i] + 1.0));
    let value;
    if (dodge >= whiteFloor) {
      value = 255;
    } else if (dodge <= blackFloor) {
      value = 0;
    } else {
      const t = (dodge - blackFloor) / span;
      value = Math.round(t * Math.sqrt(t) * 255.0);
    }
    const o = i * 4;
    out[o] = value;
    out[o + 1] = value;
    out[o + 2] = value;
    out[o + 3] = 255;
  }

  return out;
}

/**
 * Process a prepared 160x128 RGBA buffer using the requested style mode.
 *
 * @param {Uint8Array|Uint8ClampedArray} sourceRgba
 * @param {{ mode?: "original"|"outline"|"sketch", strength?: number }} [options]
 * @returns {{ payload: Uint8Array, previewRgba: Uint8ClampedArray }}
 */
export function processPreparedRgba(sourceRgba, { mode = "original", strength = 50 } = {}) {
  const normalizedMode = mode === "outline" || mode === "sketch" ? mode : "original";
  const normalizedStrength = normalizeStrength(strength);

  if (normalizedMode === "outline") {
    const bwRgba = applyCrispOutline(sourceRgba, NATIVE_WIDTH, NATIVE_HEIGHT, normalizedStrength);
    return encodeRgb565Direct(bwRgba);
  }
  if (normalizedMode === "sketch") {
    const sketchRgba = applyPhotoToSketch(sourceRgba, NATIVE_WIDTH, NATIVE_HEIGHT, normalizedStrength);
    return encodeRgb565Direct(sketchRgba);
  }
  return encodeRgb565FloydSteinberg(sourceRgba);
}

/**
 * Decode an image File, rotate by quarter-turns, contain-fit onto a white
 * 160x128 canvas, and process into a 40,960-byte RGB565 payload.
 *
 * @param {File|Blob} file
 * @param {number} [rotationQuarterTurns=0]
 * @param {{ mode?: "original"|"outline"|"sketch", strength?: number }} [options]
 */
export async function prepareImageFromFile(
  file,
  rotationQuarterTurns = 0,
  { mode = "original", strength = 50 } = {},
) {
  if (!file) {
    throw new Error("Please choose an image file first.");
  }

  const decoded = await decodeCached(file);
  const sourceWidth = decoded.width;
  const sourceHeight = decoded.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error("The selected image has invalid dimensions.");
  }

  const turns = ((rotationQuarterTurns % 4) + 4) % 4;
  const oddTurn = turns % 2 === 1;
  const rotW = oddTurn ? sourceHeight : sourceWidth;
  const rotH = oddTurn ? sourceWidth : sourceHeight;

  const scale = Math.min(1, NATIVE_WIDTH / rotW, NATIVE_HEIGHT / rotH);
  const drawW = Math.max(1, Math.round(rotW * scale));
  const drawH = Math.max(1, Math.round(rotH * scale));
  const unrotDrawW = oddTurn ? drawH : drawW;
  const unrotDrawH = oddTurn ? drawW : drawH;

  const canvas = document.createElement("canvas");
  canvas.width = NATIVE_WIDTH;
  canvas.height = NATIVE_HEIGHT;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable in this browser.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, NATIVE_WIDTH, NATIVE_HEIGHT);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.save();
  ctx.translate(NATIVE_WIDTH / 2, NATIVE_HEIGHT / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(
    decoded.source,
    -unrotDrawW / 2,
    -unrotDrawH / 2,
    unrotDrawW,
    unrotDrawH,
  );
  ctx.restore();

  const imageData = ctx.getImageData(0, 0, NATIVE_WIDTH, NATIVE_HEIGHT);
  const sourceRgba = imageData.data;
  const { payload, previewRgba } = processPreparedRgba(sourceRgba, { mode, strength });

  return {
    payload,
    previewRgba,
    sourceRgba,
    width: NATIVE_WIDTH,
    height: NATIVE_HEIGHT,
    sourceWidth,
    sourceHeight,
  };
}

/**
 * Fetch an image URL (e.g. a bundled drawing library asset) and prepare it
 * using the same rotation, contain-fit, and style pipeline as file uploads.
 *
 * @param {string} url
 * @param {number} [rotationQuarterTurns=0]
 * @param {{ mode?: "original"|"outline"|"sketch", strength?: number }} [options]
 */
export async function prepareImageFromUrl(url, rotationQuarterTurns = 0, options = {}) {
  if (!url || typeof url !== "string") {
    throw new Error("A valid image URL is required.");
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load image (${response.status}).`);
  }
  const blob = await response.blob();
  return prepareImageFromFile(blob, rotationQuarterTurns, options);
}
