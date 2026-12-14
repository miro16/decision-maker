import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Extensions ESLint actually covers in eslint.config.js (astro plugin, react, scripts, typescript-eslint).
export const LINT_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".astro"]);
export const TEST_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"]);

const OUTPUT_LIMIT = 6000;

export function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

export function parsePayload(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) return {};
  try {
    const value = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return value;
  } catch {
    return {};
  }
}

export function emit(field, message) {
  process.stdout.write(`${JSON.stringify({ [field]: message })}\n`);
}

function clip(text) {
  if (text.length <= OUTPUT_LIMIT) return text;
  return `${text.slice(0, OUTPUT_LIMIT)}\n… truncated`;
}

function sessionKey(payload) {
  const raw = payload.conversation_id ?? payload.session_id ?? "";
  const safe = String(raw).replace(/[^A-Za-z0-9_-]/g, "");
  return safe.length > 0 ? safe : null;
}

function registryFile(key) {
  return path.join(os.tmpdir(), "cursor-hooks", `${key}.roots`);
}

export function registerCheckout(payload, root) {
  const key = sessionKey(payload);
  if (key === null) return;
  const file = registryFile(key);
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${path.resolve(root)}\n`);
}

export function registeredCheckouts(payload) {
  const key = sessionKey(payload);
  if (key === null || !existsSync(registryFile(key))) return [];
  const lines = readFileSync(registryFile(key), "utf8").split(/\r?\n/);
  return [...new Set(lines.map((line) => line.trim()).filter((line) => line.length > 0))];
}

export function clearRegistry(payload) {
  const key = sessionKey(payload);
  if (key === null) return;
  const file = registryFile(key);
  if (existsSync(file)) writeFileSync(file, "");
}

function gitText(cwd, args) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  if (result.status !== 0) return null;
  return result.stdout ?? "";
}

function gitLine(cwd, args) {
  const text = gitText(cwd, args);
  if (text === null) return null;
  const line = text.trim();
  return line.length > 0 ? line : null;
}

function samePath(left, right) {
  const a = path.resolve(left);
  const b = path.resolve(right);
  if (process.platform === "win32") return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

function toolInput(payload) {
  let input = payload.tool_input ?? payload.tool_args ?? payload.toolArgs;
  if (typeof input === "string") {
    try {
      input = JSON.parse(input);
    } catch {
      return {};
    }
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  return input;
}

function editedPath(payload) {
  const input = toolInput(payload);
  const file = input.file_path ?? input.path ?? input.target_file ?? input.filePath ?? input.notebook_path ?? "";
  return typeof file === "string" ? file : "";
}

// Checkout comes from the edited file and the payload cwd, never from CURSOR_PROJECT_DIR.
// That variable stays at the session start and is wrong for a sibling worktree.
export function resolveEdit(payload, extensions) {
  const cwd = typeof payload.cwd === "string" && payload.cwd.length > 0 ? payload.cwd : process.cwd();
  const raw = editedPath(payload);
  if (raw.length === 0) return { action: "skip" };
  const file = path.resolve(cwd, raw);
  if (!extensions.has(path.extname(file).toLowerCase())) return { action: "skip" };
  if (!existsSync(file)) return { action: "skip" };

  const root = gitLine(path.dirname(file), ["rev-parse", "--show-toplevel"]);
  const sessionRoot = gitLine(cwd, ["rev-parse", "--show-toplevel"]);
  if (root === null || sessionRoot === null) return { action: "skip" };
  const fileRepo = gitLine(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const sessionRepo = gitLine(sessionRoot, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (fileRepo === null || sessionRepo === null || !samePath(fileRepo, sessionRepo)) return { action: "skip" };

  return {
    action: "check",
    file,
    root: path.resolve(root),
    sessionRoot: path.resolve(sessionRoot),
  };
}

function resolveBin(root, pkg) {
  const pkgJsonPath = path.join(root, "node_modules", pkg, "package.json");
  if (!existsSync(pkgJsonPath)) return null;
  let pkgJson;
  try {
    pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
  } catch {
    return null;
  }
  const binField = pkgJson.bin;
  let rel = null;
  if (typeof binField === "string") rel = binField;
  else if (typeof binField === "object" && binField !== null) {
    const named = binField[pkg];
    rel = typeof named === "string" ? named : null;
    if (rel === null) {
      const first = Object.values(binField).find((value) => typeof value === "string");
      rel = typeof first === "string" ? first : null;
    }
  }
  if (rel === null) return null;
  const script = path.resolve(path.dirname(pkgJsonPath), rel);
  return existsSync(script) ? script : null;
}

export function runTool(root, fallbackRoot, pkg, args) {
  const script = resolveBin(root, pkg) ?? (fallbackRoot ? resolveBin(fallbackRoot, pkg) : null);
  if (script === null) {
    return {
      ok: false,
      missing: true,
      output: `${pkg} is not installed (no node_modules/${pkg}/package.json in ${root}).`,
    };
  }
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  if (result.error) {
    return { ok: false, missing: true, output: `${pkg} failed to start: ${result.error.message}` };
  }
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { ok: result.status === 0, missing: false, output: clip(output) };
}

export function repositoryRoot(cwd) {
  return gitLine(cwd, ["rev-parse", "--show-toplevel"]);
}

export function changedFiles(root) {
  const diff = gitText(root, ["diff", "--name-only", "HEAD"]);
  const untracked = gitText(root, ["ls-files", "-o", "--exclude-standard"]);
  const names = [];
  for (const chunk of [diff, untracked]) {
    if (chunk === null) continue;
    for (const line of chunk.split(/\r?\n/)) {
      const name = line.trim();
      if (name.length === 0) continue;
      const abs = path.resolve(root, name);
      const relative = path.relative(root, abs);
      if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
      names.push(name);
    }
  }
  return [...new Set(names)];
}

export function loopCount(payload) {
  const value = payload.loop_count;
  if (value === undefined || value === null || value === "") return 0;
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

export function alreadyContinued(payload) {
  return payload.stop_hook_active === true || payload.stop_hook_active === "true" || loopCount(payload) !== 0;
}
