import { describe, expect, it, vi } from "vitest";
import { suggestCriteria, type SuggestionRun } from "@/lib/criteria-suggestions";

// Expected names below are computed from the filter rules (trim, drop empty, drop length > 200,
// drop case-and-trim duplicates, keep at most min(8, 20 - existing.length) from the start of the list).
const title = "Which car to buy?";

interface RecordedCall {
  model: string;
  input: { messages: { role: string; content: string }[] };
}

function recordingRun(output: unknown): { run: SuggestionRun; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const run: SuggestionRun = (model, input) => {
    calls.push({ model, input });
    return Promise.resolve(output);
  };
  return { run, calls };
}

function loggedText(calls: unknown[][]): string {
  return calls
    .flat()
    .map((part) => {
      if (typeof part === "string" || typeof part === "number") return String(part);
      if (part instanceof Error) return `${part.name} ${part.message}`;
      return "";
    })
    .join(" ");
}

describe("suggestCriteria", () => {
  describe("not configured", () => {
    it("does not call run when the model is missing or blank", async () => {
      let called = false;
      const run: SuggestionRun = () => {
        called = true;
        return Promise.resolve({ response: "[]" });
      };

      const missing = await suggestCriteria({ title, existing: ["Price"], model: undefined, run });
      const empty = await suggestCriteria({ title, existing: ["Price"], model: "", run });
      const blank = await suggestCriteria({ title, existing: ["Price"], model: " \n ", run });

      expect(missing).toEqual({ ok: false, reason: "not_configured" });
      expect(empty).toEqual({ ok: false, reason: "not_configured" });
      expect(blank).toEqual({ ok: false, reason: "not_configured" });
      expect(called).toBe(false);
    });

    it("does not call run when run is missing", async () => {
      const result = await suggestCriteria({ title, existing: [], model: "model", run: undefined });

      expect(result).toEqual({ ok: false, reason: "not_configured" });
    });
  });

  describe("provider failure", () => {
    it("turns a thrown run into provider_error and does not log the error text", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const secret = "raw-provider-body-should-not-be-logged";
      try {
        const result = await suggestCriteria({
          title,
          existing: [],
          model: "model",
          run: () => {
            throw new Error(secret);
          },
        });

        expect(result).toEqual({ ok: false, reason: "provider_error" });
        const text = loggedText(spy.mock.calls);
        expect(text).toContain("criteria suggestions provider failed");
        expect(text).not.toContain(secret);
        expect(text).not.toContain(title);
      } finally {
        spy.mockRestore();
      }
    });

    it("turns a rejected run into provider_error and logs only the status code", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const secret = "rejected-provider-body";
      try {
        const result = await suggestCriteria({
          title,
          existing: ["Price"],
          model: "model",
          run: () => Promise.reject(Object.assign(new Error(secret), { status: 503 })),
        });

        expect(result).toEqual({ ok: false, reason: "provider_error" });
        const text = loggedText(spy.mock.calls);
        expect(text).toContain("503");
        expect(text).not.toContain(secret);
        expect(text).not.toContain(title);
        expect(text).not.toContain("Price");
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe("bad output", () => {
    it("rejects prose", async () => {
      const prose = "Mileage and safety are worth scoring.";
      const { run } = recordingRun({ response: prose });

      const result = await suggestCriteria({ title, existing: [], model: "model", run });

      expect(result).toEqual({ ok: false, reason: "bad_output" });
    });

    it("rejects a JSON object", async () => {
      const { run } = recordingRun({ response: JSON.stringify({ names: ["Mileage"] }) });

      const result = await suggestCriteria({ title, existing: [], model: "model", run });

      expect(result).toEqual({ ok: false, reason: "bad_output" });
    });

    it("rejects a JSON array that is not only strings, without keeping a partial list", async () => {
      const { run } = recordingRun({ response: '["Mileage",1]' });

      const result = await suggestCriteria({ title, existing: [], model: "model", run });

      expect(result).toEqual({ ok: false, reason: "bad_output" });
    });
  });

  describe("accepted names", () => {
    it("sends the title, the existing names, and the format rules", async () => {
      const { run, calls } = recordingRun({ response: JSON.stringify(["Mileage"]) });

      const result = await suggestCriteria({
        title,
        existing: ["Price"],
        model: "  model-under-test  ",
        run,
      });

      expect(result).toEqual({ ok: true, names: ["Mileage"] });
      expect(calls).toHaveLength(1);
      const call = calls[0];
      expect(call.model).toBe("model-under-test");
      expect(Object.keys(call.input)).toEqual(["messages"]);
      const text = call.input.messages.map((message) => message.content).join("\n");
      expect(text).toContain(title);
      expect(text).toContain("Price");
      expect(text.toLowerCase()).toContain("language of the decision title");
      expect(text.toLowerCase()).toContain("no explanations");
      expect(text.toLowerCase()).toContain("no weights");
      expect(text.toLowerCase()).toContain("no numbering");
      expect(text.toLowerCase()).toContain("json array of strings");
    });

    it("trims, drops empty and over-long names, and drops case-and-space duplicates", async () => {
      const kept = "k".repeat(200);
      const tooLong = "d".repeat(201);
      const { run } = recordingRun({
        response: JSON.stringify([`  ${kept}  `, tooLong, "", "   ", "Mileage", " mileage ", "  PRICE "]),
      });

      const result = await suggestCriteria({
        title,
        existing: ["Price"],
        model: "model",
        run,
      });

      expect(result).toEqual({ ok: true, names: [kept, "Mileage"] });
    });

    it("keeps the first new name when 19 criteria leave room for one", async () => {
      const existing = Array.from({ length: 19 }, (_, index) => `Held ${String(index + 1)}`);
      const { run } = recordingRun({ response: JSON.stringify(["North", "South", "East"]) });

      const result = await suggestCriteria({ title, existing, model: "model", run });

      expect(result).toEqual({ ok: true, names: ["North"] });
    });

    it("returns an empty list when every name is filtered out", async () => {
      const { run, calls } = recordingRun({
        response: JSON.stringify([" price ", "  ", "d".repeat(201)]),
      });

      const result = await suggestCriteria({
        title,
        existing: ["Price"],
        model: "model",
        run,
      });

      expect(calls).toHaveLength(1);
      expect(result).toEqual({ ok: true, names: [] });
    });

    it("reads choices[0].message.content when response is not a string", async () => {
      const { run } = recordingRun({
        response: { text: '["Ignored"]' },
        choices: [{ message: { content: JSON.stringify(["Safety"]) } }],
      });

      const result = await suggestCriteria({ title, existing: [], model: "model", run });

      expect(result).toEqual({ ok: true, names: ["Safety"] });
    });

    it("prefers a string response over choices", async () => {
      const { run } = recordingRun({
        response: JSON.stringify(["From response"]),
        choices: [{ message: { content: JSON.stringify(["From choices"]) } }],
      });

      const result = await suggestCriteria({ title, existing: [], model: "model", run });

      expect(result).toEqual({ ok: true, names: ["From response"] });
    });
  });
});
