function normalized(name: string): string {
  return name.trim().toLowerCase();
}

/** Drops suggestions already present on the decision, comparing like the criteria uniqueness rule. */
export function remainingSuggestionNames(suggestions: string[], taken: string[]): string[] {
  const seen = new Set(taken.map(normalized));
  const remaining: string[] = [];
  for (const suggestion of suggestions) {
    const key = normalized(suggestion);
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    remaining.push(suggestion);
  }
  return remaining;
}

export function suggestionStorageKey(decisionId: string): string {
  return `criteria-suggestions:${decisionId}`;
}

export function parseStoredSuggestions(raw: string | null): string[] {
  if (raw === null || raw.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) return [];
    return parsed;
  } catch (error: unknown) {
    // A corrupt session value is ignored; the owner can request suggestions again.
    // eslint-disable-next-line no-console
    console.error("stored criteria suggestions were unreadable", error);
    return [];
  }
}

export interface SelectedCriterionAdd {
  name: string;
  weight: number;
}

export type SelectedCriterionAdds = { ok: true; items: SelectedCriterionAdd[] } | { ok: false; message: string };

/** Collects the checked suggestions and the weights the owner typed. Weights stay 1–5, as on the criteria form. */
export function selectedCriterionAdds(
  suggestions: string[],
  selected: string[],
  weights: Record<string, string>,
): SelectedCriterionAdds {
  const chosen = new Set(selected.map(normalized));
  const items: SelectedCriterionAdd[] = [];
  for (const name of suggestions) {
    if (!chosen.has(normalized(name))) continue;
    const weight = Number(weights[name]);
    if (!Number.isInteger(weight) || weight < 1 || weight > 5) {
      return { ok: false, message: "Enter a weight from 1 to 5" };
    }
    items.push({ name, weight });
  }
  if (items.length === 0) return { ok: false, message: "Select at least one suggestion" };
  return { ok: true, items };
}
