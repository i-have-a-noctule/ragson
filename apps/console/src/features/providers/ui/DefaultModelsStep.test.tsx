import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { providerKeys } from "../api/provider-queries";
import type { ProviderConnectionView } from "../model/provider-types";
import { DefaultModelsStep } from "./DefaultModelsStep";

const CONNECTION: ProviderConnectionView = {
	connection_id: "openai-work",
	provider_type: "openai",
	provider_display_name: "OpenAI",
	display_name: "OpenAI (work)",
	source: "user",
	editable: true,
	capabilities: ["llm", "embedding", "decision"],
	enabled_capabilities: ["llm", "decision"],
	settings: {},
	secret_hints: {},
	status: { state: "unverified", checks: [], checked_at: null },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
};
const onSkip = vi.fn();
const onSaved = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	for (const capability of ["llm", "decision"] as const) {
		client.setQueryData(
			providerKeys.connectionModels("openai-work", capability, false),
			[{ model: "gpt-5-mini", capability, source: "catalog" }],
		);
	}
	render(
		<QueryClientProvider client={client}>
			<DefaultModelsStep
				state={{
					status: "ready",
					catalog: { secrets_storage_available: true, types: [] },
					connections: [CONNECTION],
					defaults: {
						defaults: {
							embedding: { connection_id: "builtin:local", model: "bge" },
						},
						sources: { embedding: "user" },
					},
				}}
				connection={CONNECTION}
				onSkip={onSkip}
				onSaved={onSaved}
			/>
		</QueryClientProvider>,
	);
});

test("offers a model only for the roles the new connection serves", () => {
	expect(screen.getByText("LLM")).toBeTruthy();
	expect(screen.getByText("Judge")).toBeTruthy();
	expect(screen.queryByText("Embedding")).toBeNull();
});

test("Skip finishes the step without saving a default", () => {
	fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));

	expect(onSkip).toHaveBeenCalledOnce();
	expect(onSaved).not.toHaveBeenCalled();
});

test("Save stays off until a model is picked", () => {
	const save = screen.getByRole("button", { name: "Save default" });

	expect(save.hasAttribute("disabled")).toBe(true);
});
