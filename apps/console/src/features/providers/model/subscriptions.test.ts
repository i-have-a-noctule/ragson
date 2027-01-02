// Catches:
// - a job that runs on two plans and warns about one of them, or about one of them twice
// - an API connection that reads as covered by a plan
import { describe, expect, it } from "vitest";
import { subscriptionsOf } from "./subscriptions";

const plan = (name: string) => ({
	name,
	usage_url: `https://example.com/${name}`,
	usage_rule: null,
	usage_rule_url: null,
	overage_note: null,
});
const PROVIDER_TYPES = [
	{ provider_type: "openai", subscription: null },
	{ provider_type: "opencode_go", subscription: plan("OpenCode Go") },
	{ provider_type: "ollama_cloud", subscription: plan("Ollama Cloud") },
] as const;
const CONNECTIONS = [
	{ connection_id: "api", provider_type: "openai" },
	{ connection_id: "go", provider_type: "opencode_go" },
	{ connection_id: "cloud", provider_type: "ollama_cloud" },
] as const;

const namesOf = (connectionIds: string[]) =>
	subscriptionsOf(
		PROVIDER_TYPES,
		CONNECTIONS,
		connectionIds.map((connection_id) => ({ connection_id, model: "glm" })),
	).map(({ name }) => name);

describe("subscriptionsOf", () => {
	it("names each plan of a job once", () => {
		expect(namesOf(["go", "api", "cloud", "go"])).toEqual([
			"OpenCode Go",
			"Ollama Cloud",
		]);
	});

	it("names no plan for an API connection or a deleted one", () => {
		expect(namesOf(["api", "deleted"])).toEqual([]);
	});
});
