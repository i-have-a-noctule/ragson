// Catches:
// - an experiment on two plans that sends the user to the usage of the plan that still works
// - a stop of an API account that offers the usage page of a plan
import { describe, expect, it } from "vitest";
import { stoppedPlanOf } from "./stopped-plan";

const plan = (name: string) => ({
	name,
	usage_url: `https://example.com/${name}`,
	usage_rule: null,
	usage_rule_url: null,
	overage_note: null,
});
const PROVIDER_TYPES = [
	{ provider_type: "openai", subscription: null },
	{
		provider_type: "chatgpt_plan",
		subscription: plan("ChatGPT subscription"),
	},
	{
		provider_type: "opencode_go",
		subscription: plan("OpenCode Go subscription"),
	},
] as const;
const provider = (provider_type: string, connection_id: string) => ({
	role: "llm",
	connection_id,
	provider_type,
	model: "glm",
	via_fallback: false,
});

describe("stoppedPlanOf", () => {
	it("picks the plan that the reason names", () => {
		const stopped = stoppedPlanOf(
			{
				providers_used: [
					provider("chatgpt_plan", "chatgpt"),
					provider("opencode_go", "go"),
				],
				stopped_reason: "Your OpenCode Go subscription can not run more calls.",
			},
			PROVIDER_TYPES,
		);

		expect(stopped?.connectionId).toBe("go");
	});

	it("offers no plan when only an API account ran", () => {
		expect(
			stoppedPlanOf(
				{
					providers_used: [provider("openai", "api")],
					stopped_reason: "The account is suspended.",
				},
				PROVIDER_TYPES,
			),
		).toBeNull();
	});
});
