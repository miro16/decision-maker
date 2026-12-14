// risk: #6 — the score-entry form posts and the total survives a reload.
// facet: a signed-in user saves a score in the rendered table and still sees it after a full page load.
// The load-error branch is covered by src/lib/dashboard-load.test.ts. scripts/smoke.mjs covers the HTTP post.
// seed: tests/e2e/seed.spec.ts (auth-gate-redirect, the signed-out path).
import { expect, test, type Page } from "@playwright/test";

// weight 3 × score 4 = 12, from the PRD (weight × score), not from the implementation.
const WEIGHT = "3";
const SCORE = "4";
const TOTAL = "Total 12";

async function removeDecision(page: Page, title: string) {
  const heading = page.getByRole("heading", { level: 2, name: title });
  if (await heading.isVisible()) {
    await page.getByRole("button", { name: "Edit decision" }).click();
    await page.getByRole("link", { name: "Delete decision" }).click();
    await page.getByRole("button", { name: "Delete permanently" }).click();
  }
  await expect(heading).toBeHidden();
  await expect(page.getByRole("link", { name: title })).toBeHidden();
}

test("saved score is still on the dashboard after reload", async ({ page }, testInfo) => {
  const token = Date.now().toString();
  const title = `E2E persist ${token}`;
  const option = `E2E option ${token}`;
  const criterion = `E2E price ${token}`;

  // Open the empty dashboard for this account and create a decision only this test owns.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New decision" }).click();
  const titleBox = page.getByRole("textbox", { name: "What are you deciding?" });
  await expect(titleBox).toBeVisible();
  await titleBox.fill(title);
  await page.getByRole("button", { name: "Add decision" }).click();
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();

  const decisionId = new URL(page.url()).searchParams.get("decision");
  expect(decisionId, "the new decision url should carry its id").toBeTruthy();
  testInfo.annotations.push({ type: "decision-id", description: decisionId ?? "" });
  testInfo.annotations.push({ type: "test-data", description: title });

  // Add the one option and the one criterion (weight 3) the total is computed from.
  await page.getByRole("button", { name: "Options (0)" }).click();
  const optionBox = page.getByRole("textbox", { name: "Option" });
  await expect(optionBox).toBeVisible();
  await optionBox.fill(option);
  await page.getByRole("button", { name: "Add option" }).click();
  await expect(page.getByRole("textbox", { name: `Name of ${option}` })).toBeVisible();
  await page.getByRole("dialog", { name: "Manage options" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Criteria (0)" }).click();
  const criterionBox = page.getByRole("textbox", { name: "Criterion" });
  await expect(criterionBox).toBeVisible();
  await criterionBox.fill(criterion);
  await page.getByRole("spinbutton", { name: "Weight" }).fill(WEIGHT);
  await page.getByRole("button", { name: "Add criterion" }).click();
  await expect(page.getByRole("columnheader", { name: `${criterion} (${WEIGHT})` })).toBeVisible();
  await page.getByRole("dialog", { name: "Manage criteria" }).getByRole("button", { name: "Close" }).click();

  // Enter score 4 and save. The cell is named "option, criterion".
  const scoreBox = page.getByRole("spinbutton", { name: `${option}, ${criterion}` });
  await expect(scoreBox).toBeVisible();
  await scoreBox.fill(SCORE);
  await page.getByRole("button", { name: "Save scores" }).click();
  await expect(page.getByText(TOTAL)).toBeVisible();

  // Reload. The risk is that the saved score is gone and the user still trusts the page.
  await page.reload();
  await expect(scoreBox).toHaveValue(SCORE);
  await expect(page.getByText(TOTAL)).toBeVisible();

  await removeDecision(page, title);
});

test.afterEach(async ({ page }, testInfo) => {
  const title = testInfo.annotations.find((annotation) => annotation.type === "test-data")?.description;
  const decisionId = testInfo.annotations.find((annotation) => annotation.type === "decision-id")?.description;
  if (!title || !decisionId) return;

  await page.goto(`/dashboard?decision=${decisionId}`);
  await removeDecision(page, title);
});
