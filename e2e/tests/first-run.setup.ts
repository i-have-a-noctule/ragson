/**
 * The first minutes of a new user.
 *
 * Catches:
 * - a setup link that opens no form, so nobody can create the admin
 * - a token that stays in the address bar, where a screenshot shows it
 * - a new user who can not leave the welcome screen without a coding agent
 */
import {
	ADMIN,
	ADMIN_SESSION,
	requiredVariable,
} from "../fixtures/environment.js";
import { expect, expectNoSeriousViolation, test } from "../fixtures/ragson.js";

test("a new user creates the admin and reaches the experiments", async ({
	page,
}) => {
	await page.goto("/");
	await expect(
		page.getByRole("heading", { name: "Open your setup link" }),
	).toBeVisible();
	await expectNoSeriousViolation(page);

	await page.goto(`/setup#token=${requiredVariable("E2E_SETUP_TOKEN")}`);
	await expect(page).toHaveURL(/\/setup$/);
	await expectNoSeriousViolation(page);
	await page.getByLabel("Username").fill(ADMIN.username);
	await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
	await page.getByLabel("Repeat the password").fill(ADMIN.password);
	await page.getByRole("button", { name: "Create admin account" }).click();

	await expect(page).toHaveURL(/\/welcome/);
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Skip for now" }).click();

	await expect(page).toHaveURL(/\/experiments/);
	await expect(
		page.getByRole("heading", { name: "Experiments", level: 1 }),
	).toBeVisible();
	await expectNoSeriousViolation(page);
	await page.context().storageState({ path: ADMIN_SESSION });
});
