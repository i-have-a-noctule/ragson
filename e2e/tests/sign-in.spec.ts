/**
 * The way back in for a user with no session.
 *
 * Catches:
 * - a screen that opens for a visitor
 * - a wrong password that gives no reason, or that signs the user in
 * - a link from a teammate that opens the home page and not its own page
 */
import { ADMIN } from "../fixtures/environment.js";
import { expect, expectNoSeriousViolation, test } from "../fixtures/ragson.js";

test.use({ storageState: { cookies: [], origins: [] } });

test("a deep link opens its own page after the sign-in", async ({ page }) => {
	await page.goto("/providers?section=connections");
	await expect(page).toHaveURL(/\/sign-in/);
	await expectNoSeriousViolation(page);

	await page.getByLabel("Username").fill(ADMIN.username);
	await page.getByLabel("Password", { exact: true }).fill("a wrong password");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("alert")).toBeVisible();
	await expect(page).toHaveURL(/\/sign-in/);

	await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
	await page.getByRole("button", { name: "Sign in" }).click();

	await expect(page).toHaveURL(/\/providers\?section=connections$/);
	await expect(
		page.getByRole("tab", { name: /Connections/ }),
	).toHaveAttribute("aria-selected", "true");
});
