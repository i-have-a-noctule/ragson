/**
 * The core flow: which model answers the questions of this user better.
 *
 * Catches:
 * - a comparison that a user can not finish
 * - an Overview that names the wrong winner
 * - a paid run that starts and never said how many calls it makes
 */
import type { Page } from "@playwright/test";
import { expect, expectNoSeriousViolation, test } from "../fixtures/ragson.js";

async function chooseModel(page: Page, position: number, model: string) {
	const contender = page
		.getByRole("list", { name: "Contenders" })
		.getByRole("listitem")
		.nth(position);
	await contender.getByLabel("Language model").click();
	await page.getByRole("dialog").getByLabel("Language model").click();
	await page.getByRole("option", { name: "OpenAI-compatible" }).click();
	const modelField = page.getByRole("dialog").getByRole("combobox").last();
	await modelField.fill(model);
	await expect(page.getByRole("option", { name: model })).toBeVisible();
	// The pointer can rest on a label whose concept card covers the option, so no click here.
	await modelField.press("Enter");
	await page.keyboard.press("Escape");
}

test("a user compares two models and sees which one is best", async ({
	api,
	page,
}) => {
	const knowledgeBaseId = await api.createKnowledgeBase();
	await page.goto(`/testsets/new?knowledgeBaseId=${knowledgeBaseId}`);
	await page.getByRole("radio", { name: /^Write/ }).check();
	await page.getByLabel("Test set name").fill("Refund questions");
	await page
		.getByLabel("Question", { exact: true })
		.fill("How long does a refund take?");
	await page.getByLabel("Expected answer").fill("Five days.");
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Create test set" }).click();
	await expect(
		page.getByRole("heading", { name: "Refund questions" }),
	).toBeVisible();
	await expectNoSeriousViolation(page);
	await page.getByRole("link", { name: "Run experiment" }).click();

	await page.getByLabel("Experiment name").fill("Which model is best");
	await page.getByRole("switch", { name: /Hallucination check/ }).uncheck();
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Continue to contenders" }).click();
	await chooseModel(page, 0, "careless");
	await page.getByRole("button", { name: /Hybrid BM25/ }).click();
	await chooseModel(page, 1, "careful");
	await expect(page.getByText(/model calls/)).toBeVisible();
	await expectNoSeriousViolation(page);
	await page.getByRole("button", { name: "Start experiment" }).click();

	await page.getByRole("button", { name: "Open the result" }).click();
	const best = page.getByRole("region", { name: "Who is best at what" });
	await expect(best).toContainText(/careful gives the best answers/);
	await expectNoSeriousViolation(page);
});
