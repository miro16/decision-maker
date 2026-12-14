import { describe, expect, it } from "vitest";
import { DASHBOARD_LOAD_ERROR, fromChildrenQueries, fromDecisionsQuery } from "./dashboard-load";

describe("fromDecisionsQuery", () => {
  it("failed decisions read sets the visible load error and not the happy-empty create path", () => {
    const result = fromDecisionsQuery({ data: null, error: { message: "boom" } }, 20);

    expect(result.ok).toBe(false);
    expect(result.loadErrorMessage).toBe(DASHBOARD_LOAD_ERROR);
    expect(result.loadErrorMessage).toBe("Could not load your decision");
    expect(result.decisions).toEqual([]);
    expect(result.showForm).toBe(false);
  });

  it("successful empty account has no load error and offers create", () => {
    const result = fromDecisionsQuery({ data: [], error: null }, 20);

    expect(result.ok).toBe(true);
    expect(result.loadErrorMessage).toBeNull();
    expect(result.decisions).toEqual([]);
    expect(result.showForm).toBe(true);
  });

  it("successful load with rows has no load error", () => {
    const result = fromDecisionsQuery(
      {
        data: [{ id: "11111111-1111-4111-8111-111111111111", title: "Which laptop?" }],
        error: null,
      },
      20,
    );

    expect(result.ok).toBe(true);
    expect(result.loadErrorMessage).toBeNull();
    expect(result.decisions).toEqual([{ id: "11111111-1111-4111-8111-111111111111", title: "Which laptop?" }]);
    expect(result.showForm).toBe(true);
  });

  it("at the decision cap, showForm is false without a load error", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
      title: `D${i}`,
    }));
    const result = fromDecisionsQuery({ data: rows, error: null }, 20);

    expect(result.ok).toBe(true);
    expect(result.loadErrorMessage).toBeNull();
    expect(result.showForm).toBe(false);
  });
});

describe("fromChildrenQueries", () => {
  const options = [{ id: "o1", name: "MacBook" }];
  const criteria = [{ id: "c1", name: "Price", weight: 3 }];
  const scores = [{ option_id: "o1", criterion_id: "c1", value: 5 }];

  it("options read failure sets the visible load error", () => {
    const result = fromChildrenQueries({
      options: { data: null, error: { message: "boom" } },
      criteria: { data: criteria, error: null },
    });

    expect(result.ok).toBe(false);
    expect(result.loadErrorMessage).toBe("Could not load your decision");
  });

  it("criteria read failure sets the visible load error", () => {
    const result = fromChildrenQueries({
      options: { data: options, error: null },
      criteria: { data: null, error: { message: "boom" } },
    });

    expect(result.ok).toBe(false);
    expect(result.loadErrorMessage).toBe("Could not load your decision");
  });

  it("scores read failure sets the visible load error when options exist", () => {
    const result = fromChildrenQueries({
      options: { data: options, error: null },
      criteria: { data: criteria, error: null },
      scores: { data: null, error: { message: "boom" } },
    });

    expect(result.ok).toBe(false);
    expect(result.loadErrorMessage).toBe("Could not load your decision");
  });

  it("successful children load has no load error and keeps rows", () => {
    const result = fromChildrenQueries({
      options: { data: options, error: null },
      criteria: { data: criteria, error: null },
      scores: { data: scores, error: null },
    });

    expect(result.ok).toBe(true);
    expect(result.loadErrorMessage).toBeNull();
    if (result.ok) {
      expect(result.options).toEqual(options);
      expect(result.criteria).toEqual(criteria);
      expect(result.scores).toEqual(scores);
    }
  });

  it("no options skips scores and still succeeds without a load error", () => {
    const result = fromChildrenQueries({
      options: { data: [], error: null },
      criteria: { data: criteria, error: null },
    });

    expect(result.ok).toBe(true);
    expect(result.loadErrorMessage).toBeNull();
    if (result.ok) {
      expect(result.options).toEqual([]);
      expect(result.scores).toEqual([]);
    }
  });
});
