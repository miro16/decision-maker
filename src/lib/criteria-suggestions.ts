import { clearTimeout, setTimeout } from "node:timers";
import { z } from "zod";

const NAME_MAX_LENGTH = 200;
const SUGGESTION_MAX = 8;
const CRITERIA_MAX = 20;
const PROVIDER_TIMEOUT_MS = 20_000;

const stringArray = z.array(z.string());

const FORMAT_INSTRUCTIONS =
  "Suggest criterion names in the language of the decision title. No explanations, no weights, no numbering. Reply with a JSON array of strings only.";

export type SuggestionRun = (
  model: string,
  input: { messages: { role: string; content: string }[] },
) => Promise<unknown>;

export type SuggestionResult =
  { ok: true; names: string[] } | { ok: false; reason: "not_configured" | "provider_error" | "bad_output" };

/**
 * Turns a decision title and the criteria it already has into new criterion names.
 * A missing model or runner is not configured and does not call the runner.
 * A provider failure or an unusable reply is a reason, never a throw.
 */
export async function suggestCriteria(input: {
  title: string;
  existing: string[];
  model: string | undefined;
  run: SuggestionRun | undefined;
}): Promise<SuggestionResult> {
  const model = configuredModel(input.model);
  const run = input.run;
  if (!model || typeof run !== "function") {
    return { ok: false, reason: "not_configured" };
  }

  let output: unknown;
  try {
    output = await runProvider(run, model, suggestionInput(input.title, input.existing));
  } catch (error: unknown) {
    logProviderFailure(error);
    return { ok: false, reason: "provider_error" };
  }

  const text = completionText(output);
  if (text === undefined) return { ok: false, reason: "bad_output" };
  const parsed = parseNames(text);
  if (!parsed) return { ok: false, reason: "bad_output" };
  return { ok: true, names: keepNames(parsed, input.existing) };
}

function configuredModel(model: string | undefined): string | undefined {
  if (model === undefined) return undefined;
  const trimmed = model.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function suggestionInput(title: string, existing: string[]): { messages: { role: string; content: string }[] } {
  return {
    messages: [
      { role: "system", content: FORMAT_INSTRUCTIONS },
      {
        role: "user",
        content: `Decision title: ${title}\nExisting criteria: ${JSON.stringify(existing)}`,
      },
    ],
  };
}

async function runProvider(
  run: SuggestionRun,
  model: string,
  input: { messages: { role: string; content: string }[] },
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => run(model, input)),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error("timeout"));
        }, PROVIDER_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function logProviderFailure(error: unknown): void {
  const status = providerStatus(error);
  // The runner's own message can echo the prompt or the reply. Keep the log to a status or this phrase.
  // eslint-disable-next-line no-console
  console.error(status ?? "criteria suggestions provider failed");
}

function providerStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const status = error.status;
  if (typeof status !== "number" || !Number.isFinite(status)) return undefined;
  return status;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** String `response` when that field is a string; otherwise `choices[0].message.content` when that is a string. */
function completionText(output: unknown): string | undefined {
  if (!isRecord(output)) return undefined;
  if (typeof output.response === "string") return output.response;

  const choices: unknown = output.choices;
  const first: unknown = Array.isArray(choices) ? choices[0] : undefined;
  if (!isRecord(first)) return undefined;
  if (!isRecord(first.message)) return undefined;
  return typeof first.message.content === "string" ? first.message.content : undefined;
}

function parseNames(text: string): string[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
  const result = stringArray.safeParse(parsed);
  return result.success ? result.data : undefined;
}

function normalized(name: string): string {
  return name.trim().toLowerCase();
}

function keepNames(candidates: string[], existing: string[]): string[] {
  const seen = new Set(existing.map(normalized));
  const cap = Math.min(SUGGESTION_MAX, Math.max(0, CRITERIA_MAX - existing.length));
  const names: string[] = [];
  for (const candidate of candidates) {
    if (names.length >= cap) break;
    const trimmed = candidate.trim();
    if (trimmed.length === 0 || trimmed.length > NAME_MAX_LENGTH) continue;
    const key = normalized(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(trimmed);
  }
  return names;
}
