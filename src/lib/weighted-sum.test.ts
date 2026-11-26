import { describe, expect, it } from "vitest";
import { rankOptions } from "@/lib/weighted-sum";

describe("rankOptions", () => {
  it("returns no ranking when there are no scores", () => {
    expect(rankOptions([{ id: "a" }], [{ id: "price", weight: 3 }], [])).toBeNull();
  });
});
