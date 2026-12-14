// stop: lint changed files, run the unit suite, then astro check. One follow-up only.
// Files rewritten by the shell never hit postToolUse; git diff is the net for those edits.
import { existsSync } from "node:fs";
import path from "node:path";
import {
  alreadyContinued,
  changedFiles,
  clearRegistry,
  emit,
  LINT_EXTENSIONS,
  parsePayload,
  readStdin,
  registeredCheckouts,
  repositoryRoot,
  runTool,
} from "./lib.mjs";

process.env.NO_COLOR = "1";
process.env.FORCE_COLOR = "0";

function note(title, result) {
  const body = result.output || "(no output)";
  return `\n${title}:\n${body}\n`;
}

function sweep(root, sessionRoot) {
  const changed = changedFiles(root);
  if (changed.length === 0) return "";

  let report = "";
  const lintable = [];
  for (const name of changed) {
    const abs = path.resolve(root, name);
    if (!LINT_EXTENSIONS.has(path.extname(name).toLowerCase())) continue;
    if (!existsSync(abs)) continue;
    lintable.push(abs);
  }

  if (lintable.length > 0) {
    const eslint = runTool(root, sessionRoot, "eslint", ["--quiet", ...lintable]);
    if (eslint.missing) report += note(`ESLint did not run (${root})`, eslint);
    else if (!eslint.ok) report += note(`ESLint errors in changed files (${root})`, eslint);

    // The whole unit suite is about 2s, so it also catches a red test the turn only imported.
    const vitest = runTool(root, sessionRoot, "vitest", ["run"]);
    if (vitest.missing) report += note(`Unit tests did not run (${root})`, vitest);
    else if (!vitest.ok) report += note(`Unit tests fail (${root})`, vitest);
  }

  const astro = runTool(root, sessionRoot, "astro", ["check"]);
  if (astro.missing) report += note(`Typecheck did not run (${root})`, astro);
  else if (!astro.ok) report += note(`Typecheck fails (${root})`, astro);
  return report;
}

function main() {
  const payload = parsePayload(readStdin());
  const status = typeof payload.status === "string" && payload.status.length > 0 ? payload.status : "completed";
  // Already sent back once: let the turn finish. The commit gate catches the rest.
  if (status !== "completed" || alreadyContinued(payload)) return;

  const cwd = typeof payload.cwd === "string" && payload.cwd.length > 0 ? payload.cwd : process.cwd();
  const sessionRootText = repositoryRoot(cwd);
  const roots = new Set();
  if (sessionRootText !== null) roots.add(path.resolve(sessionRootText));
  for (const registered of registeredCheckouts(payload)) {
    if (existsSync(registered)) roots.add(path.resolve(registered));
  }

  if (roots.size === 0) {
    process.stderr.write(`end-of-turn.mjs: no git checkout at ${cwd}, nothing checked.\n`);
    return;
  }

  const sessionRoot = sessionRootText === null ? null : path.resolve(sessionRootText);
  let report = "";
  for (const root of roots) report += sweep(root, sessionRoot);
  if (report.length > 0) {
    emit("followup_message", `Fix these before you finish:${report}`);
    return;
  }
  clearRegistry(payload);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  emit("followup_message", `end-of-turn.mjs failed: ${message}`);
}
