import { expect, test } from "vitest";

import {
	describeReadOnlySource,
	secretPlaceholderFor,
} from "./connection-form";
import { describeDownloadSize, describeModelOption } from "./model-catalog";
import {
	describeConnectionForRole,
	describeRoleDefault,
} from "./provider-roles";
import type {
	ProviderConnectionView,
	RoleDefaultsView,
} from "./provider-types";

const connection: ProviderConnectionView = {
	connection_id: "openai",
	provider_type: "openai",
	provider_display_name: "OpenAI",
	display_name: "OpenAI prod",
	source: "environment",
	editable: false,
	capabilities: ["llm"],
	enabled_capabilities: ["llm"],
	settings: {},
	secret_hints: {},
	status: { state: "ok", checks: [] },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
};

const defaults: RoleDefaultsView = {
	defaults: { llm: { connection_id: "openai", model: "gpt-5" } },
	sources: { llm: "user" },
};

test("describes role defaults and listwise rerank connections", () => {
	expect(describeRoleDefault("llm", defaults, [connection])).toBe(
		"OpenAI prod, gpt-5",
	);
	expect(describeRoleDefault("rerank", defaults, [connection])).toBe(
		"LLM reorders passages",
	);
	expect(describeRoleDefault("embedding", defaults, [connection])).toBe("none");
	expect(describeConnectionForRole("rerank", connection)).toBe(
		"OpenAI prod (LLM reorders passages)",
	);
	expect(describeConnectionForRole("llm", connection)).toBe("OpenAI prod");
});

test("describes model options and download sizes", () => {
	expect(
		describeModelOption({ model: "m", capability: "llm", source: "live" }),
	).toBe("from the provider");
	expect(
		describeModelOption({
			model: "m",
			capability: "llm",
			source: "catalog",
			context_window_tokens: 200000,
		}),
	).toBe("200,000 tokens");
	expect(
		describeModelOption({
			model: "m",
			capability: "llm",
			source: "catalog",
			supports_tool_calling: false,
		}),
	).toBe("catalog, can't call tools");
	expect(
		describeModelOption({
			model: "m",
			capability: "embedding",
			source: "local",
			downloaded: false,
		}),
	).toBe("not downloaded");
	expect(
		describeModelOption({
			model: "m",
			capability: "llm",
			source: "live",
			input_cost_per_million_tokens: 4,
			output_cost_per_million_tokens: 20,
			supports_tool_calling: false,
		}),
	).toBe("$4 / $20 per M, can't call tools");
	expect(
		describeModelOption({
			model: "m",
			capability: "embedding",
			source: "local",
			downloaded: true,
			hardware: {
				parameter_count: 22_700_000,
				estimated_memory_megabytes: 1200,
				accelerator: "cpu_ok",
				is_estimated: true,
			},
		}),
	).toBe("~1.2 GB RAM");
	const localModel = {
		model_id: "bge",
		capability: "embedding" as const,
		display_name: "BGE",
		curated: true,
		huggingface_url: "",
		remote_code_accepted: false,
		requires_remote_code: false,
		state: "ready" as const,
	};
	expect(
		describeDownloadSize({
			...localModel,
			size_bytes: 2_300_000_000,
			size_is_approximate: true,
		}),
	).toBe("2.3 GB (approx.)");
	expect(
		describeDownloadSize({ ...localModel, size_is_approximate: false }),
	).toBe("Unknown");
});

test("describes secret placeholders and read-only sources", () => {
	const field = {
		name: "api_key",
		label: "API key",
		kind: "secret" as const,
		required: true,
		environment_variable: null,
		placeholder: "sk-…",
	};
	expect(secretPlaceholderFor(field, undefined, true)).toBe("Cleared on save");
	expect(secretPlaceholderFor(field, "…1234", false)).toBe(
		"Saved: …1234. Leave empty to keep it.",
	);
	expect(secretPlaceholderFor(field, undefined, false)).toBe("sk-…");
	expect(
		describeReadOnlySource(connection, {
			provider_type: "openai",
			display_name: "OpenAI",
			capabilities: [],
			credential_fields: [],
			documentation_url: "",
			environment_variables: ["OPENAI_API_KEY"],
			supports_live_model_listing: true,
			user_selectable_capabilities: false,
		}),
	).toBe("Configured from environment variables: OPENAI_API_KEY");
	expect(
		describeReadOnlySource({ ...connection, source: "builtin" }, undefined),
	).toMatch(/Always available/);
});
