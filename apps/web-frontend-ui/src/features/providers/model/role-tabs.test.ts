import { expect, test } from "vitest";

import type {
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
	RoleDefaultsView,
} from "./provider-types";
import {
	filteredRoleProviders,
	initialRoleConnectionId,
	isRoleDefault,
	listingCapabilityFor,
	providerFiltersOf,
	roleProviders,
} from "./role-tabs";

const connectionOf = (
	providerType: ProviderType,
	capabilities: ProviderCapability[],
): ProviderConnectionView => ({
	connection_id: `env:${providerType}`,
	provider_type: providerType,
	provider_display_name: providerType,
	display_name: providerType,
	source: "environment",
	editable: false,
	capabilities,
	enabled_capabilities: capabilities,
	settings: {},
	secret_hints: {},
	status: { state: "ok", checks: [], checked_at: null },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
});

const typeOf = (
	providerType: ProviderType,
	capabilities: ProviderCapability[],
): ProviderTypeView => ({
	provider_type: providerType,
	display_name: providerType,
	capabilities,
	credential_fields: [],
	documentation_url: "",
	environment_variables: [],
	supports_live_model_listing: false,
	user_selectable_capabilities: false,
});

const cohere = connectionOf("cohere", ["llm", "embedding", "rerank"]);
const anthropic = connectionOf("anthropic", ["llm"]);
const local = {
	...connectionOf("local", ["embedding", "rerank"]),
	connection_id: "builtin:local",
};
const providerTypes = [
	typeOf("voyage", ["embedding", "rerank"]),
	typeOf("jina_ai", ["embedding", "rerank"]),
	typeOf("openai", ["llm", "embedding"]),
	typeOf("cohere", ["llm", "embedding", "rerank"]),
	typeOf("local", ["embedding", "rerank"]),
];

const defaults = (
	rerank: RoleDefaultsView["defaults"]["rerank"],
): RoleDefaultsView => ({
	defaults: { rerank },
	sources: {
		llm: "none",
		judge_llm: "fallback",
		embedding: "none",
		rerank: rerank ? "user" : "fallback",
		decision: "none",
	},
});

test("rerank separates dedicated rerankers, LLM listwise and providers to add", () => {
	const providers = roleProviders(
		"rerank",
		[local, anthropic, cohere],
		providerTypes,
	);
	expect(
		providers.dedicated.map((connection) => connection.provider_type),
	).toEqual(["cohere", "local"]);
	expect(providers.listwise).toEqual([anthropic]);
	expect(
		providers.available.map((providerType) => providerType.provider_type),
	).toEqual(["voyage", "jina_ai"]);
});

test("provider filters list every provider of the role, most used first", () => {
	const providers = roleProviders(
		"rerank",
		[local, anthropic, cohere],
		providerTypes,
	);
	expect(providerFiltersOf(providers)).toEqual([
		"anthropic",
		"cohere",
		"voyage",
		"jina_ai",
		"local",
	]);
	const onlyCohere = filteredRoleProviders(providers, "cohere");
	expect(onlyCohere.dedicated).toEqual([cohere]);
	expect(onlyCohere.listwise).toEqual([]);
	expect(onlyCohere.available).toEqual([]);
});

test("an LLM-only connection lists its LLM models for rerank", () => {
	expect(listingCapabilityFor("rerank", anthropic)).toBe("llm");
	expect(listingCapabilityFor("rerank", cohere)).toBe("rerank");
});

test("the role opens on its default, else the first remote connection", () => {
	const providers = roleProviders(
		"rerank",
		[local, anthropic, cohere],
		providerTypes,
	);
	const cohereDefault = defaults({
		connection_id: cohere.connection_id,
		model: "rerank-v3.5",
	});
	expect(initialRoleConnectionId("rerank", cohereDefault, providers)).toBe(
		cohere.connection_id,
	);
	expect(initialRoleConnectionId("rerank", defaults(null), providers)).toBe(
		cohere.connection_id,
	);
	expect(isRoleDefault("rerank", cohereDefault, cohere.connection_id)).toBe(
		true,
	);
	expect(isRoleDefault("rerank", defaults(null), cohere.connection_id)).toBe(
		false,
	);
});
