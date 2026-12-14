/** User-visible copy when a dashboard Supabase read fails. */
export const DASHBOARD_LOAD_ERROR = "Could not load your decision";

export interface DecisionSummary {
  id: string;
  title: string;
}

export interface OptionRow {
  id: string;
  name: string;
}
export interface CriterionRow {
  id: string;
  name: string;
  weight: number;
}
export interface ScoreRow {
  option_id: string;
  criterion_id: string;
  value: number;
}

/** Outcome of the decisions list query (before any child fetches). */
export function fromDecisionsQuery(
  result: { data: { id: string; title: string }[] | null; error: unknown },
  maxDecisions: number,
):
  | { ok: false; loadErrorMessage: typeof DASHBOARD_LOAD_ERROR; decisions: DecisionSummary[]; showForm: false }
  | { ok: true; loadErrorMessage: null; decisions: DecisionSummary[]; showForm: boolean } {
  if (result.error) {
    return { ok: false, loadErrorMessage: DASHBOARD_LOAD_ERROR, decisions: [], showForm: false };
  }

  const decisions = (result.data ?? []).map((row) => ({ id: row.id, title: row.title }));
  return {
    ok: true,
    loadErrorMessage: null,
    decisions,
    showForm: decisions.length < maxDecisions,
  };
}

/**
 * Outcome of options + criteria (+ optional scores) for the current decision.
 * Call only after fromDecisionsQuery succeeded and a current decision exists.
 */
export function fromChildrenQueries(input: {
  options: { data: OptionRow[] | null; error: unknown };
  criteria: { data: CriterionRow[] | null; error: unknown };
  scores?: { data: ScoreRow[] | null; error: unknown };
}):
  | { ok: false; loadErrorMessage: typeof DASHBOARD_LOAD_ERROR }
  | { ok: true; loadErrorMessage: null; options: OptionRow[]; criteria: CriterionRow[]; scores: ScoreRow[] } {
  if (input.options.error || input.criteria.error) {
    return { ok: false, loadErrorMessage: DASHBOARD_LOAD_ERROR };
  }

  const options = input.options.data ?? [];
  const criteria = input.criteria.data ?? [];

  if (options.length > 0) {
    if (!input.scores || input.scores.error) {
      return { ok: false, loadErrorMessage: DASHBOARD_LOAD_ERROR };
    }
    return {
      ok: true,
      loadErrorMessage: null,
      options,
      criteria,
      scores: input.scores.data ?? [],
    };
  }

  return { ok: true, loadErrorMessage: null, options, criteria, scores: [] };
}
