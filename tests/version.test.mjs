import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { stampBuildVersion } from "../scripts/write-version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SAMPLE_SW = [
  'const APP_CACHE_NAME = "smart-sketcher-app-v1.3.0-dev";',
  'const LIBRARY_CACHE_NAME = "smart-sketcher-library-v1";',
  "",
].join("\n");

function createTempRepo({ version = "1.3.0\n", sw = SAMPLE_SW } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smart-sketcher-version-"));
  fs.mkdirSync(path.join(dir, "public"), { recursive: true });
  fs.writeFileSync(path.join(dir, "VERSION"), version, "utf8");
  fs.writeFileSync(path.join(dir, "public", "sw.js"), sw, "utf8");
  return dir;
}

describe("scripts/write-version.mjs", () => {
  it("stamps public/version.json and APP_CACHE_NAME from CI env vars without touching LIBRARY_CACHE_NAME", () => {
    const dir = createTempRepo();
    try {
      const sha = "A1B2C3D4E5F60718293A4B5C6D7E8F9012345678";
      const payload = stampBuildVersion({
        rootDir: dir,
        env: {
          WORKERS_CI_COMMIT_SHA: sha,
          WORKERS_CI_BRANCH: "main",
        },
        now: new Date("2026-12-28T13:05:46.789Z"),
      });

      assert.deepEqual(payload, {
        version: "1.3.0",
        commit: "a1b2c3d",
        commitFull: sha.toLowerCase(),
        branch: "main",
        builtAt: "2026-12-28T13:05:46Z",
        appCache: "smart-sketcher-app-v1.3.0-a1b2c3d",
        libraryCache: "smart-sketcher-library-v1",
      });

      const versionJsonRaw = fs.readFileSync(path.join(dir, "public", "version.json"), "utf8");
      assert.equal(versionJsonRaw.endsWith("\n"), true);
      assert.deepEqual(JSON.parse(versionJsonRaw), payload);

      const swAfter = fs.readFileSync(path.join(dir, "public", "sw.js"), "utf8");
      assert.ok(swAfter.includes('const APP_CACHE_NAME = "smart-sketcher-app-v1.3.0-a1b2c3d";'));
      assert.ok(swAfter.includes('const LIBRARY_CACHE_NAME = "smart-sketcher-library-v1";'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("falls back to dev/local when no CI env vars and no .git directory exist", () => {
    const dir = createTempRepo();
    try {
      const payload = stampBuildVersion({
        rootDir: dir,
        env: {},
        now: new Date("2026-12-28T13:05:46.123Z"),
      });

      assert.equal(payload.commitFull, "");
      assert.equal(payload.commit, "dev");
      assert.equal(payload.branch, "local");
      assert.equal(payload.builtAt, "2026-12-28T13:05:46Z");
      assert.equal(payload.appCache, "smart-sketcher-app-v1.3.0-dev");
      assert.equal(payload.libraryCache, "smart-sketcher-library-v1");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("throws on invalid SemVer in VERSION", () => {
    const dir = createTempRepo({ version: "not-a-semver\n" });
    try {
      assert.throws(
        () => stampBuildVersion({ rootDir: dir, env: {} }),
        /Invalid SemVer/
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("throws when APP_CACHE_NAME is missing in public/sw.js", () => {
    const dir = createTempRepo({ sw: 'const OTHER_CACHE = "nope";\n' });
    try {
      assert.throws(
        () => stampBuildVersion({ rootDir: dir, env: {} }),
        /APP_CACHE_NAME/
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not modify files when dryRun is true", () => {
    const dir = createTempRepo();
    try {
      const versionJsonPath = path.join(dir, "public", "version.json");
      const swPath = path.join(dir, "public", "sw.js");
      const payload = stampBuildVersion({
        rootDir: dir,
        env: {
          WORKERS_CI_COMMIT_SHA: "0123456789abcdef0123456789abcdef01234567",
          WORKERS_CI_BRANCH: "feat/test",
        },
        now: new Date("2026-12-28T13:05:46.000Z"),
        dryRun: true,
      });

      assert.equal(payload.commit, "0123456");
      assert.equal(fs.existsSync(versionJsonPath), false);
      assert.equal(fs.readFileSync(swPath, "utf8"), SAMPLE_SW);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("matches the committed dev baseline across VERSION, public/version.json, and public/sw.js", () => {
    const version = fs.readFileSync(path.join(ROOT, "VERSION"), "utf8").trim();
    const versionJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "version.json"), "utf8"));
    const swSource = fs.readFileSync(path.join(ROOT, "public", "sw.js"), "utf8");

    const appCacheMatch = /^const APP_CACHE_NAME = "([^"]+)";$/m.exec(swSource);
    const libraryCacheMatch = /^const LIBRARY_CACHE_NAME = "([^"]+)";$/m.exec(swSource);

    assert.equal(version, "1.3.0");
    assert.equal(versionJson.version, "1.3.0");
    assert.equal(versionJson.commit, "dev");
    assert.equal(versionJson.commitFull, "");
    assert.equal(versionJson.branch, "local");
    assert.equal(versionJson.builtAt, "");
    assert.equal(versionJson.appCache, "smart-sketcher-app-v1.3.0-dev");
    assert.equal(versionJson.libraryCache, "smart-sketcher-library-v1");

    assert.ok(appCacheMatch, "APP_CACHE_NAME missing in public/sw.js");
    assert.ok(libraryCacheMatch, "LIBRARY_CACHE_NAME missing in public/sw.js");
    assert.equal(appCacheMatch[1], versionJson.appCache);
    assert.equal(libraryCacheMatch[1], versionJson.libraryCache);
  });
});
