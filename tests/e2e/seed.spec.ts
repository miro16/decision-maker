// risk: auth-gate-redirect — a signed-out request for /dashboard must land on the sign-in page.
// Numbered risks in context/foundation/test-plan.md stay on their cheaper layer.
// This seed is the rendered gate: middleware redirects /dashboard when there is no user.
import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("signed-out visit to the dashboard lands on sign-in", async ({ page }) => {
  await page.goto("/dashboard");

  await page.waitForURL("**/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  // Nothing was created. Do not sign the shared user out: that revokes the saved session.
});
