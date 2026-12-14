import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hooksDir = path.join(repoRoot, ".cursor", "hooks");
const lintScript = path.join(hooksDir, "lint-edited-file.mjs");
const relatedScript = path.join(hooksDir, "related-tests.mjs");
const stopScript = path.join(hooksDir, "end-of-turn.mjs");

const ESLINT_STUB = `
const fs = require("node:fs");
const path = require("node:path");
fs.appendFileSync(path.join(process.cwd(), ".stub-log"), "eslint\\n");
const files = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const lines = [];
for (const file of files) {
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
  if (text.includes("HOOK_LINT_ERROR")) lines.push(file + ": error HOOK_LINT_ERROR is assigned a value but never used");
}
if (lines.length > 0) {
  console.log(lines.join("\\n"));
  process.exit(1);
}
`;

const VITEST_STUB = `
const fs = require("node:fs");
const path = require("node:path");
fs.appendFileSync(path.join(process.cwd(), ".stub-log"), "vitest\\n");
function walk(dir, hit) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".stub-log") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, hit);
    else if (fs.readFileSync(full, "utf8").includes("HOOK_TEST_FAIL")) hit.push(full);
  }
}
const positional = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const hit = [];
if (positional[0] === "related") {
  for (const file of positional.slice(1)) {
    try {
      if (fs.readFileSync(file, "utf8").includes("HOOK_TEST_FAIL")) hit.push(file);
    } catch { /* missing file */ }
  }
} else walk(process.cwd(), hit);
if (hit.length > 0) {
  console.log(hit.map((file) => "AssertionError: expected true to be false (" + file + ")").join("\\n"));
  process.exit(1);
}
`;

const ASTRO_STUB = `
const fs = require("node:fs");
const path = require("node:path");
fs.appendFileSync(path.join(process.cwd(), ".stub-log"), "astro\\n");
if (!process.argv.slice(2).includes("check")) {
  console.error("astro stub expected check");
  process.exit(1);
}
function walk(dir, hit) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".stub-log") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, hit);
    else if (fs.readFileSync(full, "utf8").includes("HOOK_TYPE_ERROR")) hit.push(full);
  }
}
const hit = [];
walk(process.cwd(), hit);
if (hit.length > 0) {
  console.log(hit.map((file) => file + "(1,1): error TS2322: HOOK_TYPE_ERROR").join("\\n"));
  process.exit(1);
}
`;

interface HookResult {
  code: number;
  stdout: string;
  stderr: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function runHook(script: string, payload: unknown, cwd: string, env: Record<string, string> = {}): HookResult {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const result = spawnSync(process.execPath, [script], {
    cwd,
    input,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", ...env },
  });
  return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
}

function field(stdout: string, name: "additional_context" | "followup_message"): string | null {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) return null;
  const parsed: unknown = JSON.parse(trimmed);
  if (!isRecord(parsed)) return null;
  const value = parsed[name];
  return typeof value === "string" ? value : null;
}

function git(cwd: string, args: readonly string[]): void {
  const result = spawnSync(
    "git",
    ["-c", "commit.gpgsign=false", "-c", "user.email=hook@example.com", "-c", "user.name=Hook Test", ...args],
    { cwd, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
}

function createRepo(): string {
  const root = mkdtempSync(path.join(tmpdir(), "agent-hooks-"));
  git(root, ["init", "-b", "main"]);
  writeFileSync(path.join(root, ".gitignore"), "node_modules/\n.stub-log\n");
  writeFileSync(path.join(root, "README.md"), "ok\n");
  git(root, ["add", ".gitignore", "README.md"]);
  git(root, ["commit", "-m", "init"]);
  return root;
}

function removeRepo(root: string, worktree?: string): void {
  if (worktree !== undefined) spawnSync("git", ["worktree", "remove", "--force", worktree], { cwd: root });
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  if (worktree !== undefined) rmSync(worktree, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

function installStub(root: string, pkg: string, source: string): void {
  const dir = path.join(root, "node_modules", pkg);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "stub.cjs"), source);
  writeFileSync(path.join(dir, "package.json"), `${JSON.stringify({ name: pkg, bin: { [pkg]: "./stub.cjs" } })}\n`);
}

function installAllStubs(root: string): void {
  installStub(root, "eslint", ESLINT_STUB);
  installStub(root, "vitest", VITEST_STUB);
  installStub(root, "astro", ASTRO_STUB);
}

function writeRel(root: string, rel: string, body: string): string {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, body);
  return file;
}

function stubLog(root: string): string {
  const file = path.join(root, ".stub-log");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function lintPayload(cwd: string, file: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { cwd, tool_name: "Write", tool_input: { file_path: file }, ...extra };
}

describe("lint-edited-file", () => {
  it("reports a lint error as additional_context", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      const file = writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(lintScript, lintPayload(root, file), root);
      const message = field(result.stdout, "additional_context");
      expect(result.code).toBe(0);
      expect(message).toContain("bad.ts");
      expect(message).toContain("HOOK_LINT_ERROR");
    } finally {
      removeRepo(root);
    }
  });

  it("stays quiet on a clean file", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      const file = writeRel(root, "src/clean.ts", "export const label = 'ok';\n");
      const result = runHook(lintScript, lintPayload(root, file), root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toContain("eslint");
    } finally {
      removeRepo(root);
    }
  });

  it("skips a file type the linter does not cover", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      const result = runHook(lintScript, lintPayload(root, path.join(root, "README.md")), root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("skips a path that does not exist", () => {
    const root = createRepo();
    try {
      const result = runHook(lintScript, lintPayload(root, path.join(root, "src", "missing.ts")), root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("accepts an empty object, unparseable input, and a tool call without a path", () => {
    const root = createRepo();
    try {
      for (const payload of [{}, "not json", { tool_name: "Write", tool_input: { contents: "x" } }]) {
        const result = runHook(lintScript, payload, root);
        expect(result.code).toBe(0);
        expect(result.stdout.trim()).toBe("");
      }
    } finally {
      removeRepo(root);
    }
  });

  it("resolves a relative path against cwd", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(lintScript, lintPayload(root, "src/bad.ts"), root);
      expect(field(result.stdout, "additional_context")).toContain("HOOK_LINT_ERROR");
    } finally {
      removeRepo(root);
    }
  });

  it("skips a broken file that belongs to another repository", () => {
    const session = createRepo();
    const other = createRepo();
    try {
      installStub(other, "eslint", ESLINT_STUB);
      const file = writeRel(other, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(lintScript, lintPayload(session, file), session);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(other)).toBe("");
    } finally {
      removeRepo(session);
      removeRepo(other);
    }
  });

  it("checks the session checkout when CURSOR_PROJECT_DIR points at another checkout", () => {
    const session = createRepo();
    const other = createRepo();
    try {
      installStub(session, "eslint", ESLINT_STUB);
      installStub(other, "eslint", ESLINT_STUB);
      const clean = writeRel(session, "src/clean.ts", "export const label = 'ok';\n");
      writeRel(other, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(lintScript, lintPayload(session, clean), session, { CURSOR_PROJECT_DIR: other });
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(session)).toContain("eslint");
      expect(stubLog(other)).toBe("");
    } finally {
      removeRepo(session);
      removeRepo(other);
    }
  });

  it("fails visibly when eslint is not installed", () => {
    const root = createRepo();
    try {
      const file = writeRel(root, "src/clean.ts", "export const label = 'ok';\n");
      const result = runHook(lintScript, lintPayload(root, file), root);
      const message = field(result.stdout, "additional_context");
      expect(result.code).toBe(0);
      expect(message).toContain("not installed");
      expect(message).toContain("eslint");
      expect(message).toContain("clean.ts");
    } finally {
      removeRepo(root);
    }
  });

  it("reads tool_input.path and a JSON-string tool_input", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      const file = writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const byPath = runHook(lintScript, { cwd: root, tool_name: "StrReplace", tool_input: { path: file } }, root);
      expect(field(byPath.stdout, "additional_context")).toContain("HOOK_LINT_ERROR");
      const byString = runHook(
        lintScript,
        { cwd: root, tool_name: "Write", tool_input: JSON.stringify({ file_path: file }) },
        root,
      );
      expect(field(byString.stdout, "additional_context")).toContain("bad.ts");
    } finally {
      removeRepo(root);
    }
  });

  it("does not rewrite the file with --fix", () => {
    expect(readFileSync(lintScript, "utf8")).not.toContain("--fix");
  });
});

describe("related-tests", () => {
  it("reports a failing assertion as additional_context", () => {
    const root = createRepo();
    try {
      installStub(root, "vitest", VITEST_STUB);
      const file = writeRel(root, "src/math.test.ts", "expect(true).toBe(false); // HOOK_TEST_FAIL\n");
      const result = runHook(relatedScript, lintPayload(root, file), root);
      const message = field(result.stdout, "additional_context");
      expect(result.code).toBe(0);
      expect(message).toContain("math.test.ts");
      expect(message).toContain("AssertionError");
    } finally {
      removeRepo(root);
    }
  });

  it("stays quiet when related tests pass", () => {
    const root = createRepo();
    try {
      installStub(root, "vitest", VITEST_STUB);
      const file = writeRel(root, "src/math.ts", "export const label = 'ok';\n");
      const result = runHook(relatedScript, lintPayload(root, file), root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toContain("vitest");
    } finally {
      removeRepo(root);
    }
  });

  it("fails visibly when vitest is not installed", () => {
    const root = createRepo();
    try {
      const file = writeRel(root, "src/math.ts", "export const label = 'ok';\n");
      const message = field(runHook(relatedScript, lintPayload(root, file), root).stdout, "additional_context");
      expect(message).toContain("not installed");
      expect(message).toContain("vitest");
    } finally {
      removeRepo(root);
    }
  });
});

describe("end-of-turn", () => {
  it("catches a lint error written on disk without a per-edit payload", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(stopScript, { cwd: root, status: "completed", loop_count: 0 }, root);
      const message = field(result.stdout, "followup_message");
      expect(result.code).toBe(0);
      expect(message).toContain("bad.ts");
      expect(message).toContain("HOOK_LINT_ERROR");
    } finally {
      removeRepo(root);
    }
  });

  it("does nothing when the checkout has no changes", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      const result = runHook(stopScript, { cwd: root, status: "completed", loop_count: 0 }, root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("stays quiet when a changed file is clean", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/clean.ts", "export const label = 'ok';\n");
      const result = runHook(stopScript, { cwd: root, status: "completed", loop_count: 0 }, root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toContain("eslint");
      expect(stubLog(root)).toContain("vitest");
      expect(stubLog(root)).toContain("astro");
    } finally {
      removeRepo(root);
    }
  });

  it("lets the turn finish when loop_count is already set", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(stopScript, { cwd: root, status: "completed", loop_count: 1 }, root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("lets the turn finish when stop_hook_active is set", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(stopScript, { cwd: root, status: "completed", stop_hook_active: true }, root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("does not follow up after an aborted turn", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const result = runHook(stopScript, { cwd: root, status: "aborted", loop_count: 0 }, root);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(stubLog(root)).toBe("");
    } finally {
      removeRepo(root);
    }
  });

  it("reports a type error from the whole-project check", () => {
    const root = createRepo();
    try {
      installAllStubs(root);
      writeRel(root, "src/typed.ts", "export const label: string = 1; // HOOK_TYPE_ERROR\n");
      const message = field(
        runHook(stopScript, { cwd: root, status: "completed", loop_count: 0 }, root).stdout,
        "followup_message",
      );
      expect(message).toContain("Typecheck fails");
      expect(message).toContain("typed.ts");
      expect(message).toContain("HOOK_TYPE_ERROR");
      expect(message).not.toContain("ESLint errors");
    } finally {
      removeRepo(root);
    }
  });

  it("fails visibly when the typechecker is not installed", () => {
    const root = createRepo();
    try {
      installStub(root, "eslint", ESLINT_STUB);
      installStub(root, "vitest", VITEST_STUB);
      writeRel(root, "src/clean.ts", "export const label = 'ok';\n");
      const message = field(
        runHook(stopScript, { cwd: root, status: "completed", loop_count: 0 }, root).stdout,
        "followup_message",
      );
      expect(message).toContain("not installed");
      expect(message).toContain("astro");
    } finally {
      removeRepo(root);
    }
  });

  it("says so when there is no git checkout", () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "agent-hooks-nogit-"));
    try {
      const result = runHook(stopScript, { cwd, status: "completed", loop_count: 0 }, cwd);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe("");
      expect(result.stderr).toContain("nothing checked");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("sweeps a lint error in a sibling worktree", () => {
    const root = createRepo();
    const worktree = `${root}-wt`;
    try {
      git(root, ["worktree", "add", "--detach", worktree]);
      installStub(worktree, "eslint", ESLINT_STUB);
      installStub(worktree, "vitest", VITEST_STUB);
      installStub(worktree, "astro", ASTRO_STUB);
      const file = writeRel(worktree, "src/bad.ts", "export const forgotten = 1; // HOOK_LINT_ERROR\n");
      const edited = runHook(lintScript, lintPayload(root, file, { conversation_id: "wt-sweep" }), root);
      expect(field(edited.stdout, "additional_context")).toContain("HOOK_LINT_ERROR");
      const stopped = runHook(
        stopScript,
        { cwd: root, status: "completed", loop_count: 0, conversation_id: "wt-sweep" },
        root,
      );
      expect(field(stopped.stdout, "followup_message")).toContain("bad.ts");
    } finally {
      removeRepo(root, worktree);
    }
  }, 20000);

  it("runs every configured command from a worktree when the project dir is missing", () => {
    const root = createRepo();
    const worktree = `${root}-wt`;
    const missing = path.join(tmpdir(), "cursor-project-dir-missing");
    try {
      cpSync(path.join(repoRoot, ".cursor"), path.join(root, ".cursor"), { recursive: true });
      git(root, ["add", ".cursor"]);
      git(root, ["commit", "-m", "hooks"]);
      git(root, ["worktree", "add", "--detach", worktree]);
      const config: unknown = JSON.parse(readFileSync(path.join(repoRoot, ".cursor", "hooks.json"), "utf8"));
      if (!isRecord(config) || !isRecord(config.hooks)) throw new Error("hooks.json has no hooks object");
      const commands: string[] = [];
      for (const group of Object.values(config.hooks)) {
        if (!Array.isArray(group)) continue;
        for (const hook of group) {
          if (isRecord(hook) && typeof hook.command === "string") commands.push(hook.command);
        }
      }
      expect(commands.length).toBeGreaterThan(0);
      for (const command of commands) {
        expect(command).not.toContain("CURSOR_PROJECT_DIR");
        const result = spawnSync(command, {
          cwd: worktree,
          input: "{}",
          encoding: "utf8",
          shell: true,
          env: {
            ...process.env,
            CURSOR_PROJECT_DIR: missing,
            CLAUDE_PROJECT_DIR: missing,
            NO_COLOR: "1",
            FORCE_COLOR: "0",
          },
        });
        expect(result.status, command).toBe(0);
        expect(result.stderr).not.toContain("Cannot find module");
        expect(result.stdout.trim()).not.toContain("failed");
      }
    } finally {
      removeRepo(root, worktree);
    }
  }, 20000);
});
