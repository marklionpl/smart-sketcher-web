import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { performance } from "node:perf_hooks";

import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  RGB565_OUTPUT_BYTES,
  applyCrispOutline,
  applyPhotoToSketch,
  encodeRgb565Direct,
  encodeRgb565FloydSteinberg,
  prepareImageFromFile,
  processPreparedRgba,
} from "../public/image-processor.js";

const PIXEL_COUNT = NATIVE_WIDTH * NATIVE_HEIGHT;
const RGBA_LENGTH = PIXEL_COUNT * 4;

function makeSolidRgba(r, g, b, a = 255) {
  const buf = new Uint8ClampedArray(RGBA_LENGTH);
  for (let i = 0; i < RGBA_LENGTH; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

function setPixel(buf, x, y, r, g, b, a = 255) {
  const o = ((y * NATIVE_WIDTH) + x) * 4;
  buf[o] = r;
  buf[o + 1] = g;
  buf[o + 2] = b;
  buf[o + 3] = a;
}

function getGray(buf, x, y) {
  return buf[((y * NATIVE_WIDTH) + x) * 4];
}

function countDarkPixels(buf, cutoff = 128) {
  let count = 0;
  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i] < cutoff) count += 1;
  }
  return count;
}

function sumInk(buf) {
  let total = 0;
  for (let i = 0; i < buf.length; i += 4) {
    total += 255 - buf[i];
  }
  return total;
}

function assertValidRgbaAndNoNaN(rgba) {
  assert.equal(rgba.length, RGBA_LENGTH);
  for (let i = 0; i < rgba.length; i += 4) {
    assert.ok(Number.isFinite(rgba[i]), `R at ${i} is not finite`);
    assert.ok(Number.isFinite(rgba[i + 1]), `G at ${i} is not finite`);
    assert.ok(Number.isFinite(rgba[i + 2]), `B at ${i} is not finite`);
    assert.equal(rgba[i + 3], 255, `A at ${i} should be 255`);
  }
}

function makeShadedColoringPage() {
  const buf = new Uint8ClampedArray(RGBA_LENGTH);
  for (let y = 0; y < NATIVE_HEIGHT; y += 1) {
    for (let x = 0; x < NATIVE_WIDTH; x += 1) {
      // Strong left-to-right lighting shadow: 245 (bright left) -> 70 (dark right).
      const paper = Math.round(245 - (175 * (x / (NATIVE_WIDTH - 1))));
      setPixel(buf, x, y, paper, paper, paper);
    }
  }

  // Draw crisp ink lines in both bright and heavily shadowed regions.
  for (let y = 20; y < 108; y += 1) {
    for (let dx = 0; dx < 2; dx += 1) {
      setPixel(buf, 28 + dx, y, 25, 25, 25); // bright side ink
      setPixel(buf, 130 + dx, y, 18, 18, 18); // shadowed side ink
    }
  }
  for (let x = 28; x <= 131; x += 1) {
    const lineGray = Math.round(35 - (15 * (x / NATIVE_WIDTH)));
    setPixel(buf, x, 64, lineGray, lineGray, lineGray);
    setPixel(buf, x, 65, lineGray, lineGray, lineGray);
  }
  return buf;
}

function makeSyntheticShapePhoto() {
  // Light background with a solid dark square and a subtle horizontal gradient ramp.
  const buf = new Uint8ClampedArray(RGBA_LENGTH);
  for (let y = 0; y < NATIVE_HEIGHT; y += 1) {
    for (let x = 0; x < NATIVE_WIDTH; x += 1) {
      const bg = 225;
      setPixel(buf, x, y, bg, bg, bg);
    }
  }
  for (let y = 32; y < 96; y += 1) {
    for (let x = 44; x < 116; x += 1) {
      setPixel(buf, x, y, 55, 55, 55);
    }
  }
  return buf;
}

function makeSoftContrastScene() {
  const buf = makeSolidRgba(230, 230, 230);
  // Add bands with different local contrast steps (strong, medium, soft).
  const contrastLevels = [
    { x0: 20, x1: 48, fill: 60 },
    { x0: 66, x1: 94, fill: 155 },
    { x0: 112, x1: 140, fill: 205 },
  ];
  for (const band of contrastLevels) {
    for (let y = 24; y < 104; y += 1) {
      for (let x = band.x0; x < band.x1; x += 1) {
        setPixel(buf, x, y, band.fill, band.fill, band.fill);
      }
    }
  }
  return buf;
}

describe("encodeRgb565Direct & encodeRgb565FloydSteinberg", () => {
  it("packs exact big-endian RGB565 colors without dithering spill", () => {
    const img = makeSolidRgba(255, 255, 255);
    setPixel(img, 0, 0, 0, 0, 0);
    setPixel(img, 1, 0, 255, 0, 0);
    setPixel(img, 2, 0, 0, 255, 0);
    setPixel(img, 3, 0, 0, 0, 255);
    setPixel(img, 4, 0, 123, 124, 125); // non-aligned color must not spill error

    const { payload, previewRgba } = encodeRgb565Direct(img);
    assert.equal(payload.length, RGB565_OUTPUT_BYTES);
    assert.equal(RGB565_OUTPUT_BYTES, 40960);
    assertValidRgbaAndNoNaN(previewRgba);

    const readWord = (x, y) => {
      const idx = ((y * NATIVE_WIDTH) + x) * 2;
      return (payload[idx] << 8) | payload[idx + 1];
    };

    assert.equal(readWord(0, 0), 0x0000);
    assert.equal(readWord(1, 0), 0xf800);
    assert.equal(readWord(2, 0), 0x07e0);
    assert.equal(readWord(3, 0), 0x001f);
    assert.equal(readWord(5, 0), 0xffff); // untouched white neighbor
    assert.equal(readWord(4, 1), 0xffff); // untouched white row below
  });

  it("rejects wrong buffer sizes", () => {
    assert.throws(() => encodeRgb565Direct(new Uint8Array(10)));
    assert.throws(() => encodeRgb565FloydSteinberg(new Uint8Array(10)));
    assert.throws(() => applyCrispOutline(new Uint8Array(10)));
    assert.throws(() => applyPhotoToSketch(new Uint8Array(10)));
  });
});

describe("processPreparedRgba modes", () => {
  it("produces exact 40960-byte RGB565 output for original, outline, and sketch", () => {
    const src = makeSyntheticShapePhoto();
    for (const mode of ["original", "outline", "sketch"]) {
      const res = processPreparedRgba(src, { mode, strength: 50 });
      assert.equal(res.payload instanceof Uint8Array, true);
      assert.equal(res.payload.length, 40960);
      assert.equal(res.previewRgba instanceof Uint8ClampedArray, true);
      assertValidRgbaAndNoNaN(res.previewRgba);
    }

    // Default / unknown mode falls back to original Floyd-Steinberg output.
    const original = encodeRgb565FloydSteinberg(src);
    const defaultRes = processPreparedRgba(src);
    const unknownRes = processPreparedRgba(src, { mode: "unknown" });
    assert.deepEqual(defaultRes.payload, original.payload);
    assert.deepEqual(unknownRes.payload, original.payload);
  });

  it("clamps invalid or out-of-range strength without producing NaN", () => {
    const src = makeSyntheticShapePhoto();
    for (const mode of ["outline", "sketch"]) {
      const atZero = processPreparedRgba(src, { mode, strength: 0 });
      const atNeg = processPreparedRgba(src, { mode, strength: -50 });
      const atHundred = processPreparedRgba(src, { mode, strength: 100 });
      const atHigh = processPreparedRgba(src, { mode, strength: 250 });
      const atMid = processPreparedRgba(src, { mode, strength: 50 });
      const atNaN = processPreparedRgba(src, { mode, strength: Number.NaN });

      assert.deepEqual(atNeg.payload, atZero.payload);
      assert.deepEqual(atHigh.payload, atHundred.payload);
      assert.deepEqual(atNaN.payload, atMid.payload);
    }
  });
});

describe("applyCrispOutline", () => {
  it("outputs strictly pure 0 or 255 B&W pixels", () => {
    const src = makeShadedColoringPage();
    for (const strength of [0, 50, 100]) {
      const out = applyCrispOutline(src, NATIVE_WIDTH, NATIVE_HEIGHT, strength);
      assertValidRgbaAndNoNaN(out);
      for (let i = 0; i < out.length; i += 4) {
        const r = out[i];
        assert.ok(r === 0 || r === 255, `Expected pure 0/255, got ${r}`);
        assert.equal(out[i + 1], r);
        assert.equal(out[i + 2], r);
      }
    }
  });

  it("removes heavy shadows while preserving dark ink lines in both light and shade", () => {
    const src = makeShadedColoringPage();
    const out = applyCrispOutline(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50);

    // Sample empty paper far from lines on both bright (x=10) and shaded (x=148) sides.
    assert.equal(getGray(out, 10, 35), 255, "bright paper must be snow-white");
    assert.equal(getGray(out, 148, 35), 255, "heavily shaded paper must be snow-white");
    assert.equal(getGray(out, 110, 95), 255, "shaded lower-right paper must be snow-white");

    // Sample vertical ink lines on both bright (x=28) and shaded (x=130) sides.
    assert.equal(getGray(out, 28, 40), 0, "bright-side ink line must stay black");
    assert.equal(getGray(out, 130, 40), 0, "shaded-side ink line must stay black");
    // Horizontal line across the middle gradient.
    assert.equal(getGray(out, 80, 64), 0, "mid-shadow horizontal ink line must stay black");
  });

  it("responds monotonically to strength", () => {
    const src = makeSoftContrastScene();
    const dark0 = countDarkPixels(applyCrispOutline(src, NATIVE_WIDTH, NATIVE_HEIGHT, 0));
    const dark50 = countDarkPixels(applyCrispOutline(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50));
    const dark100 = countDarkPixels(applyCrispOutline(src, NATIVE_WIDTH, NATIVE_HEIGHT, 100));

    assert.ok(dark0 <= dark50, `expected dark0 (${dark0}) <= dark50 (${dark50})`);
    assert.ok(dark50 <= dark100, `expected dark50 (${dark50}) <= dark100 (${dark100})`);
    assert.ok(dark0 < dark100, `expected strictly more ink at 100 (${dark100}) than 0 (${dark0})`);
  });
});

describe("applyPhotoToSketch", () => {
  it("turns flat uniform images (including pure black) into pure #FFFFFF with no NaN", () => {
    for (const level of [0, 128, 255]) {
      const flat = makeSolidRgba(level, level, level);
      const out = applyPhotoToSketch(flat, NATIVE_WIDTH, NATIVE_HEIGHT, 50);
      assertValidRgbaAndNoNaN(out);
      for (let i = 0; i < out.length; i += 4) {
        assert.equal(out[i], 255);
        assert.equal(out[i + 1], 255);
        assert.equal(out[i + 2], 255);
      }
    }
  });

  it("produces single clean dark contours on a synthetic shape without double edges", () => {
    const src = makeSyntheticShapePhoto();
    const out = applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50);
    assertValidRgbaAndNoNaN(out);

    // Outer background and deep interior of the dark square must be pure white.
    assert.equal(getGray(out, 10, 64), 255, "outer background should be pure #FFFFFF");
    assert.equal(getGray(out, 80, 64), 255, "interior of dark shape should be pure #FFFFFF");

    // Count distinct dark runs along a horizontal scanline crossing the square.
    const y = 64;
    const runs = [];
    let inRun = false;
    let runStart = 0;
    for (let x = 0; x < NATIVE_WIDTH; x += 1) {
      const isDark = getGray(out, x, y) < 200;
      if (isDark && !inRun) {
        inRun = true;
        runStart = x;
      } else if (!isDark && inRun) {
        inRun = false;
        runs.push([runStart, x - 1]);
      }
    }
    if (inRun) runs.push([runStart, NATIVE_WIDTH - 1]);

    // Exactly two single-contour runs: left edge near x=44 and right edge near x=115.
    assert.equal(runs.length, 2, `Expected 2 single-contour runs, got ${JSON.stringify(runs)}`);
    for (const [start, end] of runs) {
      const width = end - start + 1;
      assert.ok(width >= 1 && width <= 4, `Expected thin contour (1..4px), got ${width}px (${start}..${end})`);
    }
  });

  it("responds monotonically to strength", () => {
    const src = makeSoftContrastScene();
    const ink0 = sumInk(applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 0));
    const ink50 = sumInk(applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50));
    const ink100 = sumInk(applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 100));

    assert.ok(ink0 <= ink50, `expected ink0 (${ink0}) <= ink50 (${ink50})`);
    assert.ok(ink50 <= ink100, `expected ink50 (${ink50}) <= ink100 (${ink100})`);
    assert.ok(ink0 < ink100, `expected strictly more sketch ink at 100 (${ink100}) than 0 (${ink0})`);
  });

  it("runs quickly on 160x128", () => {
    const src = makeSyntheticShapePhoto();
    // Warm up JIT.
    applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50);

    const iterations = 20;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      applyPhotoToSketch(src, NATIVE_WIDTH, NATIVE_HEIGHT, 50);
    }
    const avgMs = (performance.now() - t0) / iterations;
    assert.ok(avgMs < 15, `Expected applyPhotoToSketch < 15ms avg (target < 5ms), got ${avgMs.toFixed(2)}ms`);
  });
});

describe("prepareImageFromFile decode cache (PR #1 fix 8)", () => {
  it("decodes once per file across rotations, closes previous bitmap on swap, and evicts failures", async () => {
    const origCreateImageBitmap = globalThis.createImageBitmap;
    const origDocument = globalThis.document;
    const origImage = globalThis.Image;
    const origCreateObjectURL = globalThis.URL.createObjectURL;
    const origRevokeObjectURL = globalThis.URL.revokeObjectURL;

    let decodeCalls = 0;
    const closedBitmaps = [];
    let failDecode = false;

    globalThis.createImageBitmap = async (file) => {
      decodeCalls += 1;
      if (failDecode) {
        throw new Error("bitmap decode failed");
      }
      const id = `${file.name}#${decodeCalls}`;
      return {
        id,
        width: 160,
        height: 128,
        close() {
          closedBitmaps.push(id);
        },
      };
    };
    globalThis.Image = class FailingImage {
      set src(_v) {
        queueMicrotask(() => {
          if (this.onerror) this.onerror(new Error("img decode failed"));
        });
      }
    };
    globalThis.URL.createObjectURL = () => "blob:cache-test";
    globalThis.URL.revokeObjectURL = () => {};
    globalThis.document = {
      createElement() {
        return {
          width: NATIVE_WIDTH,
          height: NATIVE_HEIGHT,
          getContext() {
            return {
              fillStyle: "#ffffff",
              imageSmoothingEnabled: true,
              imageSmoothingQuality: "high",
              fillRect() {},
              save() {},
              restore() {},
              translate() {},
              rotate() {},
              drawImage() {},
              getImageData() {
                return { data: new Uint8ClampedArray(RGBA_LENGTH).fill(255) };
              },
            };
          },
        };
      },
    };

    try {
      const fileA = { name: "photo-a.jpg" };
      const r0 = await prepareImageFromFile(fileA, 0, { mode: "outline", strength: 60 });
      const r1 = await prepareImageFromFile(fileA, 1, { mode: "outline", strength: 60 });
      const r2 = await prepareImageFromFile(fileA, 2, { mode: "outline", strength: 60 });

      assert.equal(decodeCalls, 1, "rotating the same File must decode only once");
      assert.equal(closedBitmaps.length, 0, "cached bitmap must stay open across rotations");
      for (const res of [r0, r1, r2]) {
        assert.equal(res.payload.length, RGB565_OUTPUT_BYTES);
        assert.equal(res.sourceRgba.length, RGBA_LENGTH);
      }

      const fileB = { name: "photo-b.jpg" };
      await prepareImageFromFile(fileB, 0);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(decodeCalls, 2);
      assert.deepEqual(closedBitmaps, ["photo-a.jpg#1"]);

      // A failed decode must evict itself so retrying the same file attempts decode again.
      const badFile = { name: "corrupt.jpg" };
      failDecode = true;
      await assert.rejects(() => prepareImageFromFile(badFile, 0));
      assert.equal(decodeCalls, 3);

      failDecode = false;
      await prepareImageFromFile(badFile, 0);
      assert.equal(decodeCalls, 4, "failed entry must be evicted before retry");
    } finally {
      globalThis.createImageBitmap = origCreateImageBitmap;
      globalThis.document = origDocument;
      globalThis.Image = origImage;
      globalThis.URL.createObjectURL = origCreateObjectURL;
      globalThis.URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
