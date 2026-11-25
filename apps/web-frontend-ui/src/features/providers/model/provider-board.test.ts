import { expect, test } from "vitest";

import {
	connectionHealth,
	connectionNote,
	unconnectedProviderTypes,
	verificationTag,
} from "./provider-board";
import type {
	ConnectionState,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "./provider-types";

const connectionOf = (
	providerType: ProviderType,
	state: ConnectionState,
): ProviderConnectionView => ({
	connection_id: `env:${providerType}`,
	provider_type: providerType,
	provider_display_name: `${providerType} provider`,
	display_name: providerType,
	source: "environment",
	editable: false,
	capabilities: ["llm"],
	enabled_capabilities: ["llm"],
	settings: {},
	secret_hints: {},
	status: { state, checks: [], checked_at: null },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
});

const typeOf = (providerType: ProviderType): ProviderTypeView => ({
	provider_type: providerType,
	display_name: providerType,
	capabilities: ["llm"],
	credential_fields: [],
	documentation_url: "",
	environment_variables: [],
	supports_live_model_listing: false,
	user_selectable_capabilities: false,
});

test("connectionHealth counts each state in a fixed order and drops empty states", () => {
	const health = connectionHealth([
		connectionOf("groq", "failing"),
		connectionOf("openai", "ok"),
		connectionOf("anthropic", "ok"),
	]);

	expect(health).toEqual([
		{ state: "ok", count: 2 },
		{ state: "failing", count: 1 },
	]);
});

test("connectionNote names the default roles, or the provider when it has none", () => {
	const openRouter = {
		...connectionOf("openrouter", "ok"),
		default_for_roles: ["llm" as const, "embedding" as const],
	};

	expect(connectionNote(openRouter)).toBe("Default for LLM, Embedding");
	expect(connectionNote(connectionOf("groq", "ok"))).toBe("groq provider");
});

test("unconnectedProviderTypes leaves out connected and local providers", () => {
	const types = [typeOf("openai"), typeOf("local"), typeOf("groq")];

	const available = unconnectedProviderTypes(types, [
		connectionOf("groq", "ok"),
	]);

	expect(available.map((providerType) => providerType.provider_type)).toEqual([
		"openai",
	]);
});

test("verificationTag marks unverified and missing models, and nothing else", () => {
	expect(
		verificationTag({ status: "unverified", reason: "No catalog." }),
	).toEqual({ label: "Not verified", tone: "warn", reason: "No catalog." });
	expect(verificationTag({ status: "not_found", reason: null })).toEqual({
		label: "Not found",
		tone: "alert",
		reason: "The provider does not list this model.",
	});
	expect(verificationTag({ status: "verified", reason: null })).toBeNull();
	expect(verificationTag(undefined)).toBeNull();
});
