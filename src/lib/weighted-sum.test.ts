import { describe, expect, it } from "vitest";
import { rankOptions, tieBreakCandidates, type RankedOption, type RankingScore } from "@/lib/weighted-sum";

// Oracle: every expected number below is a hand calculation of weight x score (PRD US-01), not output of the code
// under test. Criteria: Price weight 3, Space weight 2, Safety weight 5.
//
//   Option | Price | Space | Safety | Total
//   A      |   5   |   4   |   2    |  33   (15 + 8 + 10)
//   B      |   3   |   3   |   5    |  40   (9 + 6 + 25)
//   C      |   1   |   1   |   1    |  10   (3 + 2 + 5)
//   D      |   5   |   5   |   3    |  40   (15 + 10 + 15)
//   K      |   1   |   5   |   4    |  33   (3 + 10 + 20)
//   G      |   1   |   1   |   4    |  25   (3 + 2 + 20)
//   H      |   -   |   -   |   5    |  25   (25, two scores missing)
//   I      |   -   |   -   |   -    |   0   (no scores)
const criteria = [
  { id: "price", weight: 3 },
  { id: "space", weight: 2 },
  { id: "safety", weight: 5 },
];
const criterionIds = ["price", "space", "safety"] as const;

type CriterionId = (typeof criterionIds)[number];
type Grid = Record<string, Partial<Record<CriterionId, number>>>;

const fixtures = {
  A: { price: 5, space: 4, safety: 2 },
  B: { price: 3, space: 3, safety: 5 },
  C: { price: 1, space: 1, safety: 1 },
  D: { price: 5, space: 5, safety: 3 },
  K: { price: 1, space: 5, safety: 4 },
  G: { price: 1, space: 1, safety: 4 },
  H: { safety: 5 },
  I: {},
} satisfies Grid;

function pick(...ids: (keyof typeof fixtures)[]): Grid {
  return Object.fromEntries(ids.map((id) => [id, fixtures[id]]));
}

function scoresOf(grid: Grid): RankingScore[] {
  const scores: RankingScore[] = [];
  for (const [optionId, row] of Object.entries(grid)) {
    for (const criterionId of criterionIds) {
      const value = row[criterionId];
      if (value !== undefined) scores.push({ optionId, criterionId, value });
    }
  }
  return scores;
}

function rankGrid(grid: Grid): RankedOption[] {
  const options = Object.keys(grid).map((id) => ({ id }));
  const ranked = rankOptions(options, criteria, scoresOf(grid));
  if (!ranked) throw new Error("expected a ranking but got null");
  return ranked;
}

function entryFor(ranked: RankedOption[], optionId: string): RankedOption {
  const found = ranked.find((entry) => entry.optionId === optionId);
  if (!found) throw new Error(`option ${optionId} is missing from the ranking`);
  return found;
}

// Ids holding a rank, sorted: the order inside a tie carries no meaning, so tests never assert it.
function idsAtRank(ranked: RankedOption[], rank: number): string[] {
  return ranked
    .filter((entry) => entry.rank === rank)
    .map((entry) => entry.optionId)
    .sort();
}

describe("rankOptions", () => {
  describe("total and order", () => {
    it("scores a single option as weight times score", () => {
      const ranked = rankOptions(
        [{ id: "only" }],
        [{ id: "c", weight: 4 }],
        [{ optionId: "only", criterionId: "c", value: 2 }],
      );

      expect(ranked).toEqual([{ optionId: "only", total: 8, scored: 1, missing: 0, complete: true, rank: 1 }]);
    });

    it("totals a fully scored grid and lists the highest total first", () => {
      const ranked = rankGrid(pick("A", "B", "C"));

      expect(ranked.map((entry) => entry.optionId)).toEqual(["B", "A", "C"]);
      expect(ranked.map((entry) => entry.total)).toEqual([40, 33, 10]);
      expect(ranked.map((entry) => entry.rank)).toEqual([1, 2, 3]);
      expect(ranked.every((entry) => entry.complete && entry.missing === 0)).toBe(true);
    });

    it("applies the weights, not just the sum of scores", () => {
      // Unweighted, X and Y would both sum to 6 and tie; weighted they are 26 and 10.
      const ranked = rankOptions(
        [{ id: "X" }, { id: "Y" }],
        [
          { id: "price", weight: 5 },
          { id: "space", weight: 1 },
        ],
        [
          { optionId: "X", criterionId: "price", value: 5 },
          { optionId: "X", criterionId: "space", value: 1 },
          { optionId: "Y", criterionId: "price", value: 1 },
          { optionId: "Y", criterionId: "space", value: 5 },
        ],
      );

      expect(ranked?.map((entry) => [entry.optionId, entry.total, entry.rank])).toEqual([
        ["X", 26, 1],
        ["Y", 10, 2],
      ]);
    });
  });

  describe("ties", () => {
    it("gives options with equal totals the same first place", () => {
      const ranked = rankGrid(pick("A", "B", "C", "D"));

      expect(idsAtRank(ranked, 1)).toEqual(["B", "D"]);
      expect(entryFor(ranked, "B").total).toBe(40);
      expect(entryFor(ranked, "D").total).toBe(40);
    });

    // Accepted behaviour from the code comment and the smoke test, not stated in the PRD.
    it("skips the places taken by a tied group (1, 1, 3, 4)", () => {
      const ranked = rankGrid(pick("A", "B", "C", "D"));

      expect(entryFor(ranked, "A").rank).toBe(3);
      expect(entryFor(ranked, "C").rank).toBe(4);
      expect(idsAtRank(ranked, 2)).toEqual([]);
    });

    it("shares a lower place without disturbing the leader", () => {
      const ranked = rankGrid(pick("A", "B", "K"));

      expect(idsAtRank(ranked, 1)).toEqual(["B"]);
      expect(idsAtRank(ranked, 2)).toEqual(["A", "K"]);
      expect(entryFor(ranked, "A").total).toBe(33);
      expect(entryFor(ranked, "K").total).toBe(33);
      expect(idsAtRank(ranked, 3)).toEqual([]);
    });
  });

  describe("partial scores", () => {
    it("totals only the scores that exist and flags the option as incomplete", () => {
      // Safety only: 5 x 5 = 25. Filling the two missing scores with 1 would give 30 and must not happen.
      const ranked = rankGrid(pick("H"));

      expect(entryFor(ranked, "H")).toEqual({
        optionId: "H",
        total: 25,
        scored: 1,
        missing: 2,
        complete: false,
        rank: 1,
      });
    });

    it("lets an incomplete option tie a complete one on its partial total", () => {
      const ranked = rankGrid(pick("G", "H"));

      expect(idsAtRank(ranked, 1)).toEqual(["G", "H"]);
      expect(entryFor(ranked, "G")).toMatchObject({ total: 25, missing: 0, complete: true });
      expect(entryFor(ranked, "H")).toMatchObject({ total: 25, missing: 2, complete: false });
    });

    it("ranks an option without any score last, with every score missing", () => {
      const ranked = rankGrid(pick("B", "I"));

      expect(entryFor(ranked, "B").rank).toBe(1);
      expect(entryFor(ranked, "I")).toEqual({
        optionId: "I",
        total: 0,
        scored: 0,
        missing: 3,
        complete: false,
        rank: 2,
      });
    });
  });

  describe("no ranking", () => {
    it("returns no ranking when there are no scores", () => {
      expect(rankOptions([{ id: "a" }], [{ id: "price", weight: 3 }], [])).toBeNull();
    });

    it("returns no ranking when there are no options and no criteria", () => {
      expect(rankOptions([], [], [])).toBeNull();
    });
  });

  describe("inputs", () => {
    it("does not change the options, criteria or scores it is given", () => {
      const grid = pick("A", "B", "C", "D");
      const options = Object.freeze(Object.keys(grid).map((id) => Object.freeze({ id })));
      const frozenCriteria = Object.freeze(criteria.map((criterion) => Object.freeze({ ...criterion })));
      const scores = Object.freeze(scoresOf(grid).map((score) => Object.freeze({ ...score })));
      const before = JSON.stringify({ options, frozenCriteria, scores });

      rankOptions(options, frozenCriteria, scores);

      expect(JSON.stringify({ options, frozenCriteria, scores })).toBe(before);
    });
  });
});

// Eligibility inputs are written by hand (rank and completeness set directly), so these expectations do not depend
// on rankOptions. Rule from the PRD (US-03, FR-012): the wheel is offered only when two or more options share first
// place and every one of them is fully scored.
function ranked(optionId: string, rank: number, complete = true): RankedOption {
  return complete
    ? { optionId, total: 40, scored: 3, missing: 0, complete: true, rank }
    : { optionId, total: 40, scored: 2, missing: 1, complete: false, rank };
}

describe("tieBreakCandidates", () => {
  it("offers the wheel for two fully scored options sharing first place", () => {
    expect(tieBreakCandidates([ranked("B", 1), ranked("D", 1), ranked("A", 3)]).sort()).toEqual(["B", "D"]);
  });

  it("offers every option of a three-way first place", () => {
    expect(tieBreakCandidates([ranked("B", 1), ranked("D", 1), ranked("K", 1)]).sort()).toEqual(["B", "D", "K"]);
  });

  it("offers nothing when a single option leads", () => {
    expect(tieBreakCandidates([ranked("B", 1), ranked("A", 2), ranked("C", 3)])).toEqual([]);
  });

  it("offers nothing when a first-place option is not fully scored", () => {
    expect(tieBreakCandidates([ranked("G", 1), ranked("H", 1, false), ranked("C", 3)])).toEqual([]);
  });

  it("still offers the wheel when only an option below first place is incomplete", () => {
    expect(tieBreakCandidates([ranked("B", 1), ranked("D", 1), ranked("H", 3, false)]).sort()).toEqual(["B", "D"]);
  });

  it("offers nothing for a tie below first place", () => {
    expect(tieBreakCandidates([ranked("B", 1), ranked("A", 2), ranked("K", 2)])).toEqual([]);
  });

  it("offers nothing when there is no ranking", () => {
    expect(tieBreakCandidates(null)).toEqual([]);
    expect(tieBreakCandidates([])).toEqual([]);
  });

  it("does not change the ranking it is given", () => {
    const input = Object.freeze([
      Object.freeze(ranked("B", 1)),
      Object.freeze(ranked("D", 1)),
      Object.freeze(ranked("A", 3)),
    ]);
    const before = JSON.stringify(input);

    tieBreakCandidates(input);

    expect(JSON.stringify(input)).toBe(before);
  });

  it("offers the tied options from a real ranking, but not when a tied option is incomplete", () => {
    expect(tieBreakCandidates(rankGrid(pick("A", "B", "C", "D"))).sort()).toEqual(["B", "D"]);
    expect(tieBreakCandidates(rankGrid(pick("G", "H")))).toEqual([]);
  });
});
