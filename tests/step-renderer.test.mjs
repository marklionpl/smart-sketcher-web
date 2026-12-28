import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  PARTIAL_CHUNK_BYTES,
  parseProjectorButtonEvent,
} from "../public/ble-projector.js";
import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  RGB565_OUTPUT_BYTES,
} from "../public/image-processor.js";
import {
  ACTIVE_STEP_COLOR,
  ALL_BLACK_COLOR,
  PAST_STEP_COLOR,
  computeDirtyRect,
  parseSteppedSvg,
} from "../public/step-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STEPS_DIR = path.join(ROOT, "public", "library", "steps");
const MANIFEST_PATH = path.join(ROOT, "public", "library", "manifest.json");

function makeFrame(fillHi = 0xff, fillLo = 0xff) {
  const buf = new Uint8Array(RGB565_OUTPUT_BYTES);
  for (let i = 0; i < buf.length; i += 2) {
    buf[i] = fillHi;
    buf[i + 1] = fillLo;
  }
  return buf;
}

function setPixel565(buf, x, y, hi, lo) {
  const idx = ((y * NATIVE_WIDTH) + x) * 2;
  buf[idx] = hi;
  buf[idx + 1] = lo;
}

function makeDataView(str) {
  const bytes = new TextEncoder().encode(str);
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

describe("parseSteppedSvg & buildStepSvg", () => {
  const sampleSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 256" width="320" height="256">',
    '  <rect width="320" height="256" fill="#ffffff"/>',
    '  <g data-step="1" fill="#ffffff" stroke="currentColor" stroke-width="6"><circle cx="160" cy="128" r="40"/></g>',
    '  <g data-step="2" fill="#ffffff" stroke="currentColor" stroke-width="6"><path d="M10 10 L20 20"/></g>',
    '  <g data-step="3" fill="#ffffff" stroke="currentColor" stroke-width="6"><path d="M30 30 L40 40"/></g>',
    "</svg>",
  ].join("\n");

  it("counts sequential layers and recolors with pure SVG attributes (no <style>/<script>)", () => {
    assert.equal(PAST_STEP_COLOR, "#000000");
    assert.equal(ACTIVE_STEP_COLOR, "#cc0000");
    const parsed = parseSteppedSvg(sampleSvg);
    assert.equal(parsed.stepCount, 3);

    const step2 = parsed.buildStepSvg(2);
    assert.ok(!/<style\b/i.test(step2), "buildStepSvg must not emit <style>");
    assert.ok(!/<script\b/i.test(step2), "buildStepSvg must not emit <script>");
    assert.match(step2, new RegExp(`data-step="1"[^>]*color="${PAST_STEP_COLOR}"`));
    assert.match(step2, new RegExp(`data-step="2"[^>]*color="${ACTIVE_STEP_COLOR}"`));
    assert.match(step2, /data-step="3"[^>]*display="none"/);

    // Past step 3 or showAllBlack turns all steps pure black with nothing hidden.
    for (const allBlack of [parsed.buildStepSvg(2, { showAllBlack: true }), parsed.buildStepSvg(4)]) {
      assert.ok(!/display="none"/.test(allBlack));
      const colorMatches = allBlack.match(new RegExp(`color="${ALL_BLACK_COLOR}"`, "g")) || [];
      assert.equal(colorMatches.length, 3);
    }
  });

  it("rejects empty, missing-layer, or non-sequential SVGs", () => {
    assert.throws(() => parseSteppedSvg(""));
    assert.throws(() => parseSteppedSvg('<svg><circle r="5"/></svg>'));
    assert.throws(() => parseSteppedSvg('<svg><g data-step="1"/><g data-step="3"/></svg>'));
    assert.throws(() => parseSteppedSvg('<svg><g data-step="2"/></svg>'));
  });
});

describe("computeDirtyRect", () => {
  it("returns null for byte-identical payloads", () => {
    const a = makeFrame(0xff, 0xff);
    const b = new Uint8Array(a);
    assert.equal(computeDirtyRect(a, b), null);
  });

  it("computes 1px-expanded clamped bounding box and byte-exact rectPayload", () => {
    const prev = makeFrame(0xff, 0xff);
    const next = makeFrame(0xff, 0xff);
    setPixel565(next, 20, 30, 0x00, 0x00);
    setPixel565(next, 25, 34, 0xf8, 0x00);

    const dirty = computeDirtyRect(prev, next);
    assert.ok(dirty);
    assert.equal(dirty.x, 19);
    assert.equal(dirty.y, 29);
    assert.equal(dirty.w, 8); // 20..25 expanded to 19..26
    assert.equal(dirty.h, 7); // 30..34 expanded to 29..35
    assert.equal(dirty.rectPayload.length, dirty.w * dirty.h * 2);
    assert.ok(Math.abs(dirty.ratio - ((8 * 7) / (NATIVE_WIDTH * NATIVE_HEIGHT))) < 1e-12);

    // Check relative coordinates inside rectPayload match next framebuffer.
    const checkPixel = (gx, gy, hi, lo) => {
      const idx = (((gy - dirty.y) * dirty.w) + (gx - dirty.x)) * 2;
      assert.equal(dirty.rectPayload[idx], hi);
      assert.equal(dirty.rectPayload[idx + 1], lo);
    };
    checkPixel(20, 30, 0x00, 0x00);
    checkPixel(25, 34, 0xf8, 0x00);
    checkPixel(19, 29, 0xff, 0xff);
    checkPixel(26, 35, 0xff, 0xff);
  });

  it("clamps expansion cleanly at corners and reports full frame when opposite corners differ", () => {
    const prev = makeFrame(0xff, 0xff);
    const next = makeFrame(0xff, 0xff);
    setPixel565(next, 0, 0, 0x00, 0x1f);
    setPixel565(next, NATIVE_WIDTH - 1, NATIVE_HEIGHT - 1, 0x07, 0xe0);

    const dirty = computeDirtyRect(prev, next);
    assert.ok(dirty);
    assert.equal(dirty.x, 0);
    assert.equal(dirty.y, 0);
    assert.equal(dirty.w, NATIVE_WIDTH);
    assert.equal(dirty.h, NATIVE_HEIGHT);
    assert.equal(dirty.ratio, 1);
    assert.deepEqual(dirty.rectPayload, next);
  });
});

describe("parseProjectorButtonEvent", () => {
  it("decodes known hardware button codes from strings and DataViews", () => {
    assert.equal(PARTIAL_CHUNK_BYTES, 320);
    assert.deepEqual(parseProjectorButtonEvent("UserInterrupted_00_04"), { action: "next", code: "00_04" });
    assert.deepEqual(parseProjectorButtonEvent(makeDataView("UserInterrupted_00_02\r\n")), { action: "previous", code: "00_02" });
    assert.deepEqual(parseProjectorButtonEvent(makeDataView("UserInterrupted_00_08")), { action: "replay", code: "00_08" });
    assert.deepEqual(parseProjectorButtonEvent("UserInterrupted_00_01"), { action: "next", code: "00_01" });
  });

  it("ignores non-button notifications", () => {
    for (const noise of ["", "OK", "OK_23", "Done", "OKDone", "UserInterrupted_BR_99", "UserInterrupted_00_041", null, undefined]) {
      assert.equal(parseProjectorButtonEvent(noise), null);
    }
    assert.equal(parseProjectorButtonEvent(makeDataView("OK_01OK")), null);
  });
});

describe("public/library/steps/*.svg assets", () => {
  it("contains 10 valid sequential 5-step SVGs under 4 KB with zero scripts or styles", () => {
    assert.ok(fs.existsSync(STEPS_DIR), `Missing steps directory: ${STEPS_DIR}`);
    const files = fs.readdirSync(STEPS_DIR).filter((name) => name.endsWith(".svg")).sort();
    assert.equal(files.length, 10, `Expected 10 stepped SVGs, found ${files.length}: ${files.join(", ")}`);

    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const steppedItems = manifest.items.filter((item) => item.stepsSrc !== null);
    assert.equal(steppedItems.length, 10, "Expected 10 stepped items in manifest.json");

    for (const file of files) {
      const fullPath = path.join(STEPS_DIR, file);
      const stat = fs.statSync(fullPath);
      assert.ok(stat.size > 0 && stat.size < 4096, `${file} size ${stat.size}B must be < 4 KB`);

      const svgText = fs.readFileSync(fullPath, "utf8");
      assert.ok(/<svg\b/i.test(svgText) && /<\/svg>/i.test(svgText), `${file} is not a complete SVG`);
      assert.ok(!/<script\b/i.test(svgText), `${file} must not contain <script>`);
      assert.ok(!/<style\b/i.test(svgText), `${file} must not contain <style>`);
      assert.ok(!/\son[a-z]+\s*=/i.test(svgText), `${file} must not contain inline event handlers`);
      assert.ok(!/href\s*=\s*["']https?:/i.test(svgText), `${file} must not contain external links`);

      const parsed = parseSteppedSvg(svgText);
      assert.equal(parsed.stepCount, 5, `${file} must have exactly 5 sequential data-step layers`);

      // Verify every step builds cleanly.
      for (let step = 1; step <= 5; step += 1) {
        const rendered = parsed.buildStepSvg(step);
        assert.ok(rendered.includes(`color="${ACTIVE_STEP_COLOR}"`));
      }
    }
  });

  it("enforces strict additivity (zero white fills inside any <g data-step=\"...\"> block)", () => {
    const whiteFillRe = /\bfill\s*=\s*(["'])\s*(?:#fff(?:fff)?|white)\s*\1/i;
    const files = fs.readdirSync(STEPS_DIR).filter((name) => name.endsWith(".svg")).sort();
    assert.equal(files.length, 10);

    for (const file of files) {
      const svgText = fs.readFileSync(path.join(STEPS_DIR, file), "utf8");
      const firstStepIdx = svgText.search(/<g\b[^>]*\bdata-step\s*=/i);
      assert.ok(firstStepIdx >= 0, `${file} missing <g data-step="...">`);

      const stepGroups = svgText.match(/<g\b[^>]*\bdata-step\s*=\s*(["'])\d+\1[\s\S]*?<\/g>/gi) || [];
      assert.equal(stepGroups.length, 5, `${file} expected 5 <g data-step="..."> blocks`);
      for (const group of stepGroups) {
        assert.ok(
          !whiteFillRe.test(group),
          `${file} contains a forbidden white fill inside a <g data-step="..."> layer`,
        );
      }

      // Also catch any nested <g> or sibling element after the first step layer with white fill.
      const afterFirstStep = svgText.slice(firstStepIdx);
      assert.ok(
        !whiteFillRe.test(afterFirstStep),
        `${file} contains a forbidden white fill inside the step layers section`,
      );
    }
  });
});
