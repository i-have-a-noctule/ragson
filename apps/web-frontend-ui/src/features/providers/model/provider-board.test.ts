import { expect, test } from "vitest";

import {
	connectionHealth,
	connectionUsage,
	orderedConnections,
	problemConnectionCount,
	verificationTag,
} from "./provider-board";
import type {
	ConnectionState,
	ProviderConnectionView,
	ProviderType,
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

test("connectionUsage names the default roles, or says there is none", () => {
	const openRouter = {
		...connectionOf("openrouter", "ok"),
		default_for_roles: ["llm" as const, "embedding" as const],
	};

	expect(connectionUsage(openRouter)).toBe("Default for LLM, Embedding");
	expect(connectionUsage(connectionOf("groq", "ok"))).toBe("No default role");
});

test("orderedConnections puts problems first, then connections in use, then the rest by name", () => {
	const inUse = {
		...connectionOf("openai", "ok"),
		default_for_roles: ["llm" as const],
	};
	const ordered = orderedConnections([
		connectionOf("mistral", "ok"),
		inUse,
		connectionOf("groq", "unverified"),
		connectionOf("cohere", "failing"),
	]);

	expect(ordered.map((connection) => connection.display_name)).toEqual([
		"cohere",
		"openai",
		"groq",
		"mistral",
	]);
});

test("problemConnectionCount counts failing, degraded and unsupported connections", () => {
	expect(
		problemConnectionCount([
			connectionOf("cohere", "failing"),
			connectionOf("groq", "degraded"),
			connectionOf("openai", "ok"),
			connectionOf("mistral", "unverified"),
		]),
	).toBe(2);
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
