import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { prepareImageFromUrl } from "../public/image-processor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const MANIFEST_PATH = path.join(PUBLIC_DIR, "library", "manifest.json");

const EXPECTED_CATEGORY_IDS = [
  "dinosaurs",
  "pets-farm",
  "wild-animals",
  "ocean",
  "fantasy",
  "vehicles",
  "space-robots",
  "cute-food",
  "seasonal",
  "nature-sports",
];

const VALID_DIFFICULTIES = new Set(["easy", "medium", "detailed"]);

function loadManifest() {
  const raw = fs.readFileSync(MANIFEST_PATH, "utf8");
  return JSON.parse(raw);
}

function publicPathForUrl(urlPath) {
  assert.ok(typeof urlPath === "string" && urlPath.startsWith("/"), `Expected root-relative URL, got ${urlPath}`);
  return path.join(PUBLIC_DIR, urlPath.slice(1));
}

function assertValidWebpHeader(buf, label) {
  assert.ok(buf.length >= 12, `${label} is too small to be a WebP file (${buf.length}B)`);
  const riff = buf.subarray(0, 4).toString("ascii");
  const webp = buf.subarray(8, 12).toString("ascii");
  assert.equal(riff, "RIFF", `${label} missing RIFF signature`);
  assert.equal(webp, "WEBP", `${label} missing WEBP signature`);
}

describe("public/library/manifest.json", () => {
  it("parses cleanly with version 1, 10 bilingual categories, and 25 unique items", () => {
    const manifest = loadManifest();
    assert.equal(manifest.version, 1);
    assert.equal(typeof manifest.packSizeBytes, "number");
    assert.ok(Number.isInteger(manifest.packSizeBytes) && manifest.packSizeBytes > 0, "packSizeBytes must be a positive integer");

    assert.ok(Array.isArray(manifest.categories));
    assert.equal(manifest.categories.length, 10);
    const catIds = new Set();
    for (const cat of manifest.categories) {
      assert.ok(typeof cat.id === "string" && cat.id.length > 0);
      assert.ok(!catIds.has(cat.id), `Duplicate category id: ${cat.id}`);
      catIds.add(cat.id);
      assert.ok(cat.title && typeof cat.title.en === "string" && cat.title.en.trim().length > 0);
      assert.ok(cat.title && typeof cat.title.pl === "string" && cat.title.pl.trim().length > 0);
    }
    assert.deepEqual([...catIds], EXPECTED_CATEGORY_IDS);

    assert.ok(Array.isArray(manifest.items));
    assert.equal(manifest.items.length, 25);

    const itemIds = new Set();
    for (const item of manifest.items) {
      assert.ok(typeof item.id === "string" && item.id.length > 0);
      assert.ok(!itemIds.has(item.id), `Duplicate item id: ${item.id}`);
      itemIds.add(item.id);
      assert.ok(catIds.has(item.category), `Item ${item.id} references unknown category ${item.category}`);
      assert.ok(VALID_DIFFICULTIES.has(item.difficulty), `Item ${item.id} has invalid difficulty ${item.difficulty}`);
      assert.equal(item.format, "raster");
      assert.ok(item.title && typeof item.title.en === "string" && item.title.en.trim().length > 0);
      assert.ok(item.title && typeof item.title.pl === "string" && item.title.pl.trim().length > 0);
      assert.equal(item.src, `/library/img/${item.id}.webp`);
      assert.equal(item.thumb, `/library/img/${item.id}.webp`);
      assert.equal(item.stepsSrc, null);
      assert.equal(item.stepCount, 0);
      assert.ok(Array.isArray(item.tags) && item.tags.length >= 2, `Item ${item.id} should include EN/PL search tags`);
    }
  });

  it("references 25 valid WebP files under public/ totaling under 500 KB and matching packSizeBytes", () => {
    const manifest = loadManifest();
    const countedFiles = new Map();

    for (const item of manifest.items) {
      for (const field of ["src", "thumb"]) {
        const url = item[field];
        const diskPath = publicPathForUrl(url);
        assert.ok(fs.existsSync(diskPath), `Missing asset for ${item.id}.${field}: ${diskPath}`);
        const buf = fs.readFileSync(diskPath);
        assertValidWebpHeader(buf, `${item.id}.${field}`);
        countedFiles.set(diskPath, buf.length);
      }
    }

    let actualSum = 0;
    for (const size of countedFiles.values()) {
      actualSum += size;
    }

    assert.equal(countedFiles.size, 25, "Expected 25 unique WebP files");
    assert.ok(actualSum > 0 && actualSum < 500 * 1024, `Total library pack size ${actualSum}B must be < 500 KB`);
    assert.equal(
      manifest.packSizeBytes,
      actualSum,
      `manifest.packSizeBytes (${manifest.packSizeBytes}) does not match actual WebP sum (${actualSum})`,
    );
  });
});

describe("prepareImageFromUrl export", () => {
  it("is exported as an async function from public/image-processor.js", () => {
    assert.equal(typeof prepareImageFromUrl, "function");
  });
});
