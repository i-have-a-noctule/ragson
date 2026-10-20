import { expect, test } from "vitest";

import {
	connectionsBySource,
	describeRoleCount,
	findConnection,
	providersSearchSchema,
} from "./provider-inventory";
import type { ProviderConnectionView } from "./provider-types";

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

test("groups connections by source, environment first, skipping empty sources", () => {
	expect(connectionsBySource([local, openRouter])).toEqual([
		{ source: "environment", connections: [openRouter] },
		{ source: "builtin", connections: [local] },
	]);
});

test("finds the selected connection, or none for the model catalog", () => {
	expect(findConnection([openRouter, local], "builtin:local")).toBe(local);
	expect(findConnection([openRouter, local], undefined)).toBeNull();
	expect(findConnection([openRouter], "deleted")).toBeNull();
});

test("counts the roles a connection serves by default", () => {
	expect(describeRoleCount(openRouter)).toBe("3 roles");
	expect(describeRoleCount({ ...openRouter, default_for_roles: ["llm"] })).toBe(
		"1 role",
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
