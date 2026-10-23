import { expect, test } from "vitest";

import {
	ALL_MODELS_ITEM_ID,
	activeProviderTab,
	availableItemId,
	availableProviderTypes,
	connectedInventoryOrder,
	describeRoleCount,
	findConnection,
	inventorySelectionOf,
	providersSearchSchema,
} from "./provider-inventory";
import type {
	ProviderConnectionView,
	ProviderTypeView,
} from "./provider-types";

const openRouter: ProviderConnectionView = {
	connection_id: "env:openrouter",
	provider_type: "openrouter",
	provider_display_name: "OpenRouter",
	display_name: "OpenRouter (env)",
	source: "environment",
	editable: false,
	capabilities: ["llm", "embedding", "decision"],
	enabled_capabilities: ["llm", "embedding", "decision"],
	settings: {},
	secret_hints: { api_key: "sk-…a217" },
	status: { state: "ok", checks: [], checked_at: null },
	default_for_roles: ["llm", "embedding", "decision"],
	created_at: null,
	updated_at: null,
};

const local: ProviderConnectionView = {
	...openRouter,
	connection_id: "builtin:local",
	provider_type: "local",
	display_name: "Local",
	source: "builtin",
	default_for_roles: [],
};

const anthropic: ProviderConnectionView = {
	...openRouter,
	connection_id: "user:anthropic",
	provider_type: "anthropic",
	display_name: "Anthropic",
	source: "user",
	default_for_roles: [],
};

test("lists connections in use first, then by name", () => {
	expect(connectedInventoryOrder([local, anthropic, openRouter])).toEqual([
		openRouter,
		anthropic,
		local,
	]);
});

test("offers only provider types without a connection, never local", () => {
	const typeOf = (
		providerType: ProviderTypeView["provider_type"],
	): ProviderTypeView => ({
		provider_type: providerType,
		display_name: providerType,
		capabilities: ["llm"],
		credential_fields: [],
		documentation_url: "",
		environment_variables: [],
		supports_live_model_listing: false,
		user_selectable_capabilities: false,
	});
	const available = availableProviderTypes(
		[
			typeOf("openrouter"),
			typeOf("local"),
			typeOf("openai"),
			typeOf("anthropic"),
		],
		[openRouter, local, anthropic],
	);
	expect(available.map((providerType) => providerType.provider_type)).toEqual([
		"openai",
	]);
});

test("reads which inventory item was chosen", () => {
	expect(inventorySelectionOf(ALL_MODELS_ITEM_ID)).toEqual({ kind: "catalog" });
	expect(inventorySelectionOf(availableItemId("openai"))).toEqual({
		kind: "available",
		providerType: "openai",
	});
	expect(inventorySelectionOf("env:openrouter")).toEqual({
		kind: "connection",
		connectionId: "env:openrouter",
	});
});

test("finds the selected connection, or none for the model catalog", () => {
	expect(findConnection([openRouter, local], "builtin:local")).toBe(local);
	expect(findConnection([openRouter, local], undefined)).toBeNull();
	expect(findConnection([openRouter], "deleted")).toBeNull();
});

test("counts the roles a connection serves by default", () => {
	expect(describeRoleCount(openRouter)).toBe("In use · 3 roles");
	expect(describeRoleCount({ ...openRouter, default_for_roles: ["llm"] })).toBe(
		"In use · 1 role",
	);
	expect(describeRoleCount(local)).toBeUndefined();
});

test("drops an unknown view from the URL", () => {
	expect(
		providersSearchSchema.parse({ connection: "a", view: "billing" }),
	).toEqual({ connection: "a", view: undefined });
	expect(providersSearchSchema.parse({ view: "models" })).toEqual({
		view: "models",
	});
});

test("the page opens on the answer LLM, or on connections when one is chosen", () => {
	expect(activeProviderTab({})).toBe("llm");
	expect(activeProviderTab({ connection: "env:openrouter" })).toBe(
		"connections",
	);
	expect(activeProviderTab({ tab: "rerank" })).toBe("rerank");
	expect(providersSearchSchema.parse({ tab: "billing" })).toEqual({
		tab: undefined,
	});
});
