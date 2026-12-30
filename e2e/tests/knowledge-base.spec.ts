/**
 * From a folder of the user to an index that an experiment can search.
 *
 * Catches:
 * - a wizard that a user can not finish
 * - a folder whose files lose their text or their paths on the way to the server
 * - an index build that ends and never shows as ready
 */
import {
	expect,
	expectNoSeriousViolation,
	test,
	uniqueName,
} from "../fixtures/ragson.js";

test("a user turns a folder into a ready index", async ({ page }) => {
	const name = uniqueName("Delivery policy");
	await page.goto("/knowledge-bases/new");
	await page.getByRole("radio", { name: /^Ready-made bundle/ }).check();
	await page.getByLabel(/^Name/).fill(name);
	const folderPicker = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "Choose a folder" }).click();
	await (await folderPicker).setFiles("fixtures/delivery-policy");
	await expectNoSeriousViolation(page);
	await page
		.getByRole("form")
		.getByRole("button", { name: /^(Continue|Check|Import)/ })
		.click();

	await page.getByRole("button", { name: "Publish knowledge base" }).click();
	await expect(page.getByText(`${name} is published`)).toBeVisible();
	await expectNoSeriousViolation(page);
	await page.getByRole("link", { name: "Create index" }).click();

	await page.getByRole("radio", { name: /^Build it here/ }).check();
	await expect(page.getByText("Shipping takes two days.")).toBeVisible();
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Continue" }).click();
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Build index" }).click();

	await page.goto("/knowledge-bases");
	const row = page.getByRole("row").filter({ hasText: name });
	await expect(row.getByText("Ready", { exact: true })).toBeVisible();
	await expectNoSeriousViolation(page);
});
