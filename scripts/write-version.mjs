import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const FULL_SHA_RE = /^[0-9a-f]{40}$/i;
const APP_CACHE_LINE_RE = /^const APP_CACHE_NAME = "[^"]+";$/m;
const LIBRARY_CACHE_NAME = "smart-sketcher-library-v1";
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function resolveCommitFull(rootDir, env) {
  const fromEnv = typeof env.WORKERS_CI_COMMIT_SHA === "string" ? env.WORKERS_CI_COMMIT_SHA.trim() : "";
  if (FULL_SHA_RE.test(fromEnv)) {
    return fromEnv.toLowerCase();
  }
  try {
    const fromGit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (FULL_SHA_RE.test(fromGit)) {
      return fromGit.toLowerCase();
    }
  } catch {
    // Git may be unavailable or rootDir may not be a git repository.
  }
  return "";
}

function resolveBranch(rootDir, env) {
  const fromEnv = typeof env.WORKERS_CI_BRANCH === "string" ? env.WORKERS_CI_BRANCH.trim() : "";
  if (fromEnv) return fromEnv;
  try {
    const fromGit = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (fromGit) return fromGit;
  } catch {
    // Git may be unavailable or rootDir may not be a git repository.
  }
  return "local";
}

export function stampBuildVersion({
  rootDir = DEFAULT_ROOT,
  env = process.env,
  now = new Date(),
  dryRun = false,
} = {}) {
  const versionPath = path.join(rootDir, "VERSION");
  const version = fs.readFileSync(versionPath, "utf8").trim();
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid SemVer in ${versionPath}: "${version}"`);
  }

  const commitFull = resolveCommitFull(rootDir, env);
  const commit = commitFull ? commitFull.slice(0, 7) : "dev";
  const branch = resolveBranch(rootDir, env);
  const builtAt = new Date(now).toISOString().replace(/\.\d{3}Z$/, "Z");
  const appCache = `smart-sketcher-app-v${version}-${commit}`;
  const libraryCache = LIBRARY_CACHE_NAME;

  const payload = {
    version,
    commit,
    commitFull,
    branch,
    builtAt,
    appCache,
    libraryCache,
  };

  if (!dryRun) {
    const publicDir = path.join(rootDir, "public");
    const versionJsonPath = path.join(publicDir, "version.json");
    fs.writeFileSync(versionJsonPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

    const swPath = path.join(publicDir, "sw.js");
    const swSource = fs.readFileSync(swPath, "utf8");
    if (!APP_CACHE_LINE_RE.test(swSource)) {
      throw new Error(`Missing APP_CACHE_NAME declaration in ${swPath}`);
    }
    const updatedSw = swSource.replace(
      APP_CACHE_LINE_RE,
      `const APP_CACHE_NAME = "${appCache}";`
    );
    fs.writeFileSync(swPath, updatedSw, "utf8");
  }

  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dryRun = process.argv.includes("--dry-run");
  const payload = stampBuildVersion({ dryRun });
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}
