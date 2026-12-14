// postToolUse (Write): lint the edited file only.
// Cursor reads additional_context from stdout JSON. Exit 0. Exit 2 does not carry the lint text.
import { emit, LINT_EXTENSIONS, parsePayload, readStdin, registerCheckout, resolveEdit, runTool } from "./lib.mjs";

process.env.NO_COLOR = "1";
process.env.FORCE_COLOR = "0";

function main() {
  const payload = parsePayload(readStdin());
  const edit = resolveEdit(payload, LINT_EXTENSIONS);
  if (edit.action === "skip") return;

  registerCheckout(payload, edit.root);
  const result = runTool(edit.root, edit.sessionRoot, "eslint", ["--quiet", edit.file]);
  if (result.missing) {
    emit("additional_context", `ESLint did not run for ${edit.file}:\n${result.output}`);
    return;
  }
  if (!result.ok) {
    emit("additional_context", `ESLint reported errors in ${edit.file}:\n${result.output || "(no output)"}`);
  }
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  emit("additional_context", `lint-edited-file.mjs failed: ${message}`);
}
