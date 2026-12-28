/**
 * Step-by-step layered SVG renderer and RGB565 dirty-rect diff helper
 * for smART sketcher Projector 2.0.
 *
 * Pure helpers (parseSteppedSvg, computeDirtyRect) have zero DOM dependencies
 * so they can be unit-tested directly in Node.js.
 */

import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  RGB565_BYTES_PER_PIXEL,
  RGB565_OUTPUT_BYTES,
  encodeRgb565Direct,
} from "./image-processor.js";

export const PAST_STEP_COLOR = "#000000";
export const ACTIVE_STEP_COLOR = "#cc0000";
export const ALL_BLACK_COLOR = "#000000";

const steppedSvgCache = new Map();

const STEP_GROUP_OPEN_RE = /<g\b([^>]*\bdata-step\s*=\s*(["'])(\d+)\2[^>]*)>/gi;

function setSvgAttribute(attrString, name, value) {
  const attrRe = new RegExp(`(^|\\s)${name}\\s*=\\s*(["'])[^"']*\\2`, "i");
  if (attrRe.test(attrString)) {
    return attrString.replace(attrRe, `$1${name}="${value}"`);
  }
  const trimmed = attrString.trimEnd();
  if (trimmed.endsWith("/")) {
    return `${trimmed.slice(0, -1).trimEnd()} ${name}="${value}" /`;
  }
  return `${trimmed} ${name}="${value}"`;
}

function removeSvgAttribute(attrString, name) {
  const attrRe = new RegExp(`\\s+${name}\\s*=\\s*(["'])[^"']*\\1`, "gi");
  return attrString.replace(attrRe, "");
}

/**
 * Parse a layered SVG string containing `<g data-step="1..N">` groups.
 *
 * Returns `{ stepCount, buildStepSvg(stepIndex, { showAllBlack }) }`.
 * `buildStepSvg` recolors groups strictly using SVG presentation attributes
 * (`color` and `display`) — never `<style>` or `<script>` tags — so rendered
 * SVGs remain compliant with strict CSP policies.
 *
 * Kept pure (zero DOM dependencies).
 *
 * @param {string} svgText
 * @returns {{ stepCount: number, buildStepSvg: (stepIndex: number, options?: { showAllBlack?: boolean }) => string }}
 */
export function parseSteppedSvg(svgText) {
  if (typeof svgText !== "string" || !svgText.trim()) {
    throw new Error("Stepped SVG content must be a non-empty string.");
  }

  const foundSteps = new Set();
  STEP_GROUP_OPEN_RE.lastIndex = 0;
  let match;
  while ((match = STEP_GROUP_OPEN_RE.exec(svgText)) !== null) {
    const stepNum = Number.parseInt(match[3], 10);
    if (!Number.isInteger(stepNum) || stepNum < 1) {
      throw new Error(`Invalid data-step value "${match[3]}" in stepped SVG.`);
    }
    foundSteps.add(stepNum);
  }

  if (foundSteps.size === 0) {
    throw new Error("Stepped SVG does not contain any <g data-step=\"1..N\"> layers.");
  }

  const sortedSteps = [...foundSteps].sort((a, b) => a - b);
  for (let i = 0; i < sortedSteps.length; i += 1) {
    const expected = i + 1;
    if (sortedSteps[i] !== expected) {
      throw new Error(
        `Stepped SVG layers must be sequential starting at 1 (expected step ${expected}, found ${sortedSteps[i]}).`,
      );
    }
  }

  const stepCount = sortedSteps.length;

  function buildStepSvg(stepIndex, { showAllBlack = false } = {}) {
    const k = Number(stepIndex);
    if (!Number.isFinite(k) || k < 1) {
      throw new Error(`Invalid stepIndex: ${stepIndex}. Expected >= 1.`);
    }
    const allBlack = Boolean(showAllBlack) || k > stepCount;

    return svgText.replace(STEP_GROUP_OPEN_RE, (_full, rawAttrs, _quote, stepStr) => {
      const j = Number.parseInt(stepStr, 10);
      let attrs = removeSvgAttribute(rawAttrs, "display");

      if (allBlack) {
        attrs = setSvgAttribute(attrs, "color", ALL_BLACK_COLOR);
      } else if (j < k) {
        attrs = setSvgAttribute(attrs, "color", PAST_STEP_COLOR);
      } else if (j === k) {
        attrs = setSvgAttribute(attrs, "color", ACTIVE_STEP_COLOR);
      } else {
        attrs = setSvgAttribute(attrs, "display", "none");
      }

      return `<g${attrs}>`;
    });
  }

  return { stepCount, buildStepSvg };
}

/**
 * Compute the tightest dirty bounding rectangle (expanded by 1px and clamped)
 * between two big-endian RGB565 framebuffers, returning an exact tightly packed
 * `rectPayload` for `BleProjector.sendPartialImage`.
 *
 * Returns `null` when both buffers are byte-identical.
 *
 * Kept pure (zero DOM dependencies).
 *
 * @param {Uint8Array} prevPayload
 * @param {Uint8Array} nextPayload
 * @param {number} [width=NATIVE_WIDTH]
 * @param {number} [height=NATIVE_HEIGHT]
 * @returns {{ x: number, y: number, w: number, h: number, ratio: number, rectPayload: Uint8Array } | null}
 */
export function computeDirtyRect(
  prevPayload,
  nextPayload,
  width = NATIVE_WIDTH,
  height = NATIVE_HEIGHT,
) {
  const expectedBytes = width * height * RGB565_BYTES_PER_PIXEL;
  if (!(prevPayload instanceof Uint8Array) || prevPayload.length !== expectedBytes) {
    throw new Error(`Expected prevPayload to be a Uint8Array of length ${expectedBytes}.`);
  }
  if (!(nextPayload instanceof Uint8Array) || nextPayload.length !== expectedBytes) {
    throw new Error(`Expected nextPayload to be a Uint8Array of length ${expectedBytes}.`);
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * RGB565_BYTES_PER_PIXEL;
    for (let x = 0; x < width; x += 1) {
      const i = rowOffset + (x * RGB565_BYTES_PER_PIXEL);
      if (prevPayload[i] !== nextPayload[i] || prevPayload[i + 1] !== nextPayload[i + 1]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) {
    return null;
  }

  // Expand by 1px on each side, clamped to framebuffer bounds.
  const x = Math.max(0, minX - 1);
  const y = Math.max(0, minY - 1);
  const endX = Math.min(width - 1, maxX + 1);
  const endY = Math.min(height - 1, maxY + 1);
  const w = endX - x + 1;
  const h = endY - y + 1;

  const rectRowBytes = w * RGB565_BYTES_PER_PIXEL;
  const fullRowBytes = width * RGB565_BYTES_PER_PIXEL;
  const rectPayload = new Uint8Array(w * h * RGB565_BYTES_PER_PIXEL);

  for (let row = 0; row < h; row += 1) {
    const srcStart = ((y + row) * fullRowBytes) + (x * RGB565_BYTES_PER_PIXEL);
    const dstStart = row * rectRowBytes;
    rectPayload.set(nextPayload.subarray(srcStart, srcStart + rectRowBytes), dstStart);
  }

  return {
    x,
    y,
    w,
    h,
    ratio: (w * h) / (width * height),
    rectPayload,
  };
}

/**
 * Fetch and cache a stepped SVG text asset in memory.
 *
 * @param {string} url
 * @returns {Promise<string>}
 */
export async function fetchSteppedSvg(url) {
  if (!url || typeof url !== "string") {
    throw new Error("A valid stepped SVG URL is required.");
  }
  if (steppedSvgCache.has(url)) {
    return steppedSvgCache.get(url);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load stepped drawing (${response.status}).`);
  }
  const svgText = await response.text();
  // Validate early so callers get crisp errors before caching broken content.
  parseSteppedSvg(svgText);
  steppedSvgCache.set(url, svgText);
  return svgText;
}

/**
 * Render one step of a layered SVG onto a pure white 160x128 canvas (with
 * optional quarter-turn rotation) and pack it into direct big-endian RGB565.
 *
 * Uses Blob + URL.createObjectURL so it works cleanly under
 * `img-src 'self' data: blob:` CSP.
 *
 * @param {string} svgText
 * @param {number} stepIndex
 * @param {number} [rotationQuarterTurns=0]
 * @returns {Promise<{ payload: Uint8Array, previewRgba: Uint8ClampedArray, stepCount: number }>}
 */
export async function renderStepFrame(svgText, stepIndex, rotationQuarterTurns = 0) {
  const parsed = parseSteppedSvg(svgText);
  const frameSvg = parsed.buildStepSvg(stepIndex);

  const blob = new Blob([frameSvg], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not render the step drawing."));
      image.src = objectUrl;
    });

    const sourceWidth = img.naturalWidth || img.width || 320;
    const sourceHeight = img.naturalHeight || img.height || 256;

    const turns = ((rotationQuarterTurns % 4) + 4) % 4;
    const oddTurn = turns % 2 === 1;
    const rotW = oddTurn ? sourceHeight : sourceWidth;
    const rotH = oddTurn ? sourceWidth : sourceHeight;

    const scale = Math.min(NATIVE_WIDTH / rotW, NATIVE_HEIGHT / rotH);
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
      img,
      -unrotDrawW / 2,
      -unrotDrawH / 2,
      unrotDrawW,
      unrotDrawH,
    );
    ctx.restore();

    const imageData = ctx.getImageData(0, 0, NATIVE_WIDTH, NATIVE_HEIGHT);
    const { payload, previewRgba } = encodeRgb565Direct(imageData.data);
    if (payload.length !== RGB565_OUTPUT_BYTES) {
      throw new Error("Rendered step frame has invalid payload size.");
    }

    return {
      payload,
      previewRgba,
      stepCount: parsed.stepCount,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
