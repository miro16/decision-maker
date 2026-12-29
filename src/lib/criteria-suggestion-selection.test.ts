import { describe, expect, it } from "vitest";
import {
  parseStoredSuggestions,
  remainingSuggestionNames,
  selectedCriterionAdds,
} from "@/lib/criteria-suggestion-selection";

describe("remainingSuggestionNames", () => {
  it("keeps the unused suggestions after one generated name is added", () => {
    const generated = ["Mileage", "Running costs", "Safety"];

    expect(remainingSuggestionNames(generated, ["Price", "Mileage"])).toEqual(["Running costs", "Safety"]);
  });

  it("keeps the unused suggestions after two generated names are added together", () => {
    const generated = ["Mileage", "Running costs", "Safety"];

    expect(remainingSuggestionNames(generated, ["Price", "Mileage", "Safety"])).toEqual(["Running costs"]);
  });

  it("drops a suggestion that matches an existing criterion in any letter case", () => {
    expect(remainingSuggestionNames(["Mileage", "Running costs"], ["mileage"])).toEqual(["Running costs"]);
  });
});

describe("parseStoredSuggestions", () => {
  it("returns the stored names so a reload can show the unused suggestions", () => {
    expect(parseStoredSuggestions(JSON.stringify(["Running costs", "Safety"]))).toEqual(["Running costs", "Safety"]);
  });
});

describe("selectedCriterionAdds", () => {
  it("returns every checked suggestion with the weight the owner typed", () => {
    expect(
      selectedCriterionAdds(["Mileage", "Running costs", "Safety"], ["Mileage", "Safety"], {
        Mileage: "4",
        "Running costs": "2",
        Safety: "5",
      }),
    ).toEqual({
      ok: true,
      items: [
        { name: "Mileage", weight: 4 },
        { name: "Safety", weight: 5 },
      ],
    });
  });

  it("rejects a checked suggestion whose weight is outside 1 to 5", () => {
    expect(selectedCriterionAdds(["Mileage", "Safety"], ["Mileage"], { Mileage: "6" })).toEqual({
      ok: false,
      message: "Enter a weight from 1 to 5",
    });
  });
});
