// Catches:
// - a plan that the picker shows twice, or that hides among the hosted providers
import { describe, expect, it } from "vitest";
import { groupedProviderTypes } from "./connection-form";
import type { ProviderType, ProviderTypeView } from "./provider-types";

const providerType = (provider_type: ProviderType): ProviderTypeView => ({
	provider_type,
	display_name: provider_type,
	capabilities: ["llm"],
	credential_fields: [],
	documentation_url: "https://example.com",
	supports_live_model_listing: true,
	signs_in_with_browser: false,
	subscription: null,
	environment_variables: [],
	user_selectable_capabilities: false,
});

describe("groupedProviderTypes", () => {
	it("shows each plan once, before the hosted providers", () => {
		const groups = groupedProviderTypes(
			(
				[
					"openai",
					"ollama",
					"ollama_cloud",
					"opencode_go",
					"chatgpt_plan",
				] as const
			).map(providerType),
		).map(({ label, providerTypes }) => [
			label,
			providerTypes.map((listed) => listed.provider_type),
		]);

		expect(groups).toEqual([
			["Subscriptions", ["chatgpt_plan", "opencode_go", "ollama_cloud"]],
			["Hosted", ["openai"]],
			["Local runtime", ["ollama"]],
			["Cloud", []],
			["Compatible endpoints", []],
		]);
	});
});
