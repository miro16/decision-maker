import type { APIRoute } from "astro";
import { LLM_MODEL } from "astro:env/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { suggestCriteria, type SuggestionRun } from "@/lib/criteria-suggestions";
import { createClient } from "@/lib/supabase";

const idSchema = z.uuid();
const MAX_CRITERIA = 20;

interface AiBinding {
  run: SuggestionRun;
}

function isAiBinding(binding: unknown): binding is AiBinding {
  return typeof binding === "object" && binding !== null && "run" in binding && typeof binding.run === "function";
}

/** Method call so `this` stays the binding. */
function suggestionRun(binding: unknown): SuggestionRun | undefined {
  if (!isAiBinding(binding)) return undefined;
  return (model, input) => binding.run(model, input);
}

function jsonResponse(status: number, body: { error: string } | { suggestions: string[] }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function logReadFailure(error: { name?: string; code?: string }): void {
  const name = typeof error.name === "string" ? error.name : "";
  const code = typeof error.code === "string" ? error.code : "";
  // Name and code only. The message and details can carry row contents.
  // eslint-disable-next-line no-console
  console.error("criteria suggestions read failed", name, code);
}

export const POST: APIRoute = async (context) => {
  const user = context.locals.user;
  if (!user) {
    return jsonResponse(401, { error: "unauthorized" });
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return jsonResponse(503, { error: "not_configured" });
  }

  const form = await context.request.formData();
  const decisionId = idSchema.safeParse(form.get("decision_id"));
  if (!decisionId.success) {
    return jsonResponse(409, { error: "no_decision" });
  }

  const { data: decision, error: decisionError } = await supabase
    .from("decisions")
    .select("id, title")
    .eq("id", decisionId.data)
    .eq("user_id", user.id)
    .maybeSingle<{ id: string; title: string }>();

  if (decisionError) {
    logReadFailure(decisionError);
    return jsonResponse(502, { error: "unavailable" });
  }
  if (!decision) {
    return jsonResponse(409, { error: "no_decision" });
  }

  const { data: criteria, error: criteriaError } = await supabase
    .from("criteria")
    .select("name")
    .eq("decision_id", decision.id)
    .overrideTypes<{ name: string }[], { merge: false }>();

  if (criteriaError) {
    logReadFailure(criteriaError);
    return jsonResponse(502, { error: "unavailable" });
  }

  const existing = criteria.map((row) => row.name);
  if (existing.length >= MAX_CRITERIA) {
    return jsonResponse(409, { error: "criteria_full" });
  }

  const result = await suggestCriteria({
    title: decision.title,
    existing,
    model: LLM_MODEL,
    run: suggestionRun(env.AI),
  });

  if (!result.ok) {
    if (result.reason === "not_configured") return jsonResponse(503, { error: "not_configured" });
    return jsonResponse(502, { error: "unavailable" });
  }

  return jsonResponse(200, { suggestions: result.names });
};
