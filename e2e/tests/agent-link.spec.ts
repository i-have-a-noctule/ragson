/**
 * The hand-over from a coding agent to its user.
 *
 * Catches:
 * - an MCP container that can not reach the server that it ships with
 * - a link of a tool that opens another address, or another experiment
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { requiredVariable } from "../fixtures/environment.js";
import {
	expect,
	expectNoSeriousViolation,
	PROVIDER,
	test,
} from "../fixtures/ragson.js";

test("the link of an agent opens its experiment", async ({ api, page }) => {
	const knowledgeBaseId = await api.createKnowledgeBase();
	const experimentId = await api.runExperiment({
		name: "Asked by an agent",
		knowledgeBaseId,
		testsetId: await api.createTestset(knowledgeBaseId),
		contenders: { only: { connectionId: PROVIDER, model: "careful" } },
	});
	const agent = new Client({ name: "claude-code", version: "1.0.0" });
	await agent.connect(
		new StreamableHTTPClientTransport(new URL(requiredVariable("E2E_MCP_URL"))),
	);

	const answer = await agent.callTool({
		name: "get_experiment",
		arguments: { experiment_id: experimentId },
	});
	await agent.close();
	const { result } = answer.structuredContent as {
		result: { results_url: string };
	};
	await page.goto(result.results_url);

	expect(result.results_url).toContain(requiredVariable("E2E_WEB_URL"));
	await expect(
		page.getByRole("heading", { name: "Asked by an agent" }),
	).toBeVisible();
	await expectNoSeriousViolation(page);
});
