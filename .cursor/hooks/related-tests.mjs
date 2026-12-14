// postToolUse (Write): tests related to the edited file.
// Cursor reads additional_context from stdout JSON. A miss (no related test) is success.
import { emit, parsePayload, readStdin, registerCheckout, resolveEdit, runTool, TEST_EXTENSIONS } from "./lib.mjs";

process.env.NO_COLOR = "1";
process.env.FORCE_COLOR = "0";

function main() {
  const payload = parsePayload(readStdin());
  const edit = resolveEdit(payload, TEST_EXTENSIONS);
  if (edit.action === "skip") return;

  registerCheckout(payload, edit.root);
  const result = runTool(edit.root, edit.sessionRoot, "vitest", ["related", edit.file, "--run"]);
  if (result.missing) {
    emit("additional_context", `Related tests did not run for ${edit.file}:\n${result.output}`);
    return;
  }
  if (!result.ok) {
    emit("additional_context", `Tests related to ${edit.file} fail:\n${result.output || "(no output)"}`);
  }
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  emit("additional_context", `related-tests.mjs failed: ${message}`);
}
