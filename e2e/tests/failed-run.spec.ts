/**
 * An experiment whose provider refuses the key of one contender.
 *
 * Catches:
 * - a failed run that sends the user to the logs of the server for its cause
 * - an alert that does not say which contender or which question failed
 * - a message that repeats the key of the provider
 */
import {
	expect,
	expectNoSeriousViolation,
	PROVIDER,
	test,
} from "../fixtures/ragson.js";

test("a rejected key shows its contender, its question and its cause", async ({
	api,
	page,
}) => {
	const knowledgeBaseId = await api.createKnowledgeBase();
	const experimentId = await api.runExperiment({
		name: "One rejected key",
		knowledgeBaseId,
		testsetId: await api.createTestset(knowledgeBaseId),
		contenders: {
			first_team: { connectionId: PROVIDER, model: "careful" },
			second_team: {
				connectionId: await api.connectProvider("unauthorized", "sk-typed-key"),
				model: "careful",
			},
		},
	});

	await page.goto(`/experiments/${experimentId}`);
	await page.getByRole("tab", { name: /^Details/ }).click();

	const failure = page.getByRole("alert").filter({ hasText: "1 run failed" });
	await expect(failure).toContainText("second_team");
	await expect(failure).toContainText("How long does a refund take?");
	await expect(failure).toContainText("Incorrect API key provided");
	await expect(failure).not.toContainText("sk-typed-key");
	await expectNoSeriousViolation(page);
});
