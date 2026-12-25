import { expect, test } from "vitest";

import { modelRowsOf } from "./compatible-models";
import {
	createRequest,
	draftTestRequest,
	groupedProviderTypes,
	initialValues,
	updateRequest,
	withCapability,
	withClearedSecret,
	withSecret,
} from "./connection-form";
import type {
	ProviderConnectionView,
	ProviderTypeView,
} from "./provider-types";

const typeView = (
	providerType: ProviderTypeView["provider_type"],
): ProviderTypeView => ({
	provider_type: providerType,
	display_name: providerType.toUpperCase(),
	capabilities: ["llm", "embedding"],
	credential_fields: [],
	documentation_url: "",
	environment_variables: [],
	supports_live_model_listing: false,
	user_selectable_capabilities: false,
});

const providerTypes = [
	typeView("local"),
	typeView("openai"),
	typeView("bedrock"),
	typeView("ollama"),
];

const connection: ProviderConnectionView = {
	connection_id: "openai-1",
	provider_type: "openai",
	provider_display_name: "OpenAI",
	display_name: "OpenAI",
	source: "user",
	editable: true,
	capabilities: ["llm", "embedding"],
	enabled_capabilities: ["llm"],
	settings: { base_url: "https://api" },
	secret_hints: { api_key: "sk-…1234" },
	status: { state: "ok", checks: [], checked_at: null },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
};

test("starts a new connection on the first type that is not local", () => {
	const values = initialValues(null, providerTypes);
	expect(values.providerType).toBe("openai");
	expect([...values.capabilities]).toEqual(["llm", "embedding"]);
});

test("groups provider types, hosted first, and leaves out the built-in local one", () => {
	const groups = groupedProviderTypes(providerTypes);
	expect(
		groups.map((group) => [
			group.label,
			group.providerTypes.map((providerType) => providerType.provider_type),
		]),
	).toEqual([
		["Hosted", ["openai"]],
		["Local runtime", ["ollama"]],
		["Cloud", ["bedrock"]],
		["Compatible endpoints", []],
	]);
});

test("sends only changed fields, empty values dropped and cleared secrets as null", () => {
	let values = initialValues(connection, providerTypes);
	values = withCapability(values, "embedding", true);
	values = withSecret(values, "organization", " ");
	values = withClearedSecret(values, "api_key");
	expect(updateRequest(values, connection)).toEqual({
		display_name: undefined,
		enabled_capabilities: ["llm", "embedding"],
		settings: { base_url: "https://api" },
		secrets: { api_key: null },
	});
});

test("typing a secret again undoes clearing it", () => {
	const values = withSecret(
		withClearedSecret(initialValues(connection, providerTypes), "api_key"),
		"api_key",
		"sk-new",
	);
	expect(updateRequest(values, connection).secrets).toEqual({
		api_key: "sk-new",
	});
});

test("builds a create request with a trimmed name", () => {
	const values = {
		...initialValues(null, providerTypes),
		displayName: " Mine ",
	};
	expect(createRequest(values)).toMatchObject({
		provider_type: "openai",
		display_name: "Mine",
	});
	expect(createRequest({ ...values, providerType: null })).toBeNull();
});

test("sends the rows of the models table, and keeps the saved text of untouched rows", () => {
	const compatible: ProviderConnectionView = {
		...connection,
		settings: { api_base: "https://api", models: "a,b", model_prices: "a:1/2" },
	};
	const values = initialValues(compatible, providerTypes);
	expect(updateRequest(values, compatible).settings).toEqual(
		compatible.settings,
	);

	const [first] = values.modelRows;
	const edited = {
		...values,
		modelRows: [{ ...first, use: "embedding" as const }],
	};
	expect(updateRequest(edited, compatible).settings).toEqual({
		api_base: "https://api",
		embedding_models: "a",
		model_prices: "a: 1 / 2",
	});
	expect(createRequest(edited)?.settings).toEqual(
		updateRequest(edited, compatible).settings,
	);
});

test("a new connection starts on the preselected provider type", () => {
	expect(initialValues(null, providerTypes, "bedrock").providerType).toBe(
		"bedrock",
	);
	expect(initialValues(null, providerTypes, "local").providerType).toBe(
		"openai",
	);
});

test("a draft test sends the form as it is and names the connection it edits", () => {
	const values = {
		...initialValues(null, providerTypes, "openai"),
		displayName: "  ",
		settings: { api_base: " " },
		modelRows: modelRowsOf({ models: "glm-5.4" }, ["llm"]),
		secrets: { api_key: "sk-new" },
	};

	expect(draftTestRequest(values, null)).toEqual({
		provider_type: "openai",
		display_name: "openai",
		enabled_capabilities: ["llm", "embedding"],
		settings: { models: "glm-5.4" },
		secrets: { api_key: "sk-new" },
		edited_connection_id: null,
	});
	expect(
		draftTestRequest(initialValues(connection, providerTypes), connection)
			?.edited_connection_id,
	).toBe("openai-1");
	expect(draftTestRequest({ ...values, providerType: null }, null)).toBeNull();
});
