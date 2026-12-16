import { describe, expect, it } from "vitest";
import {
	chosenDefaults,
	rolesServedBy,
	setupStepHeading,
	setupSteps,
} from "./connection-setup";
import type { ProviderConnectionView } from "./provider-types";

const progress = {
	current: "provider" as const,
	providerName: null,
	connectionName: null,
	savedDefaults: null,
};

describe("setupSteps", () => {
	it("marks the first step current and the rest upcoming at the start", () => {
		expect(setupSteps(progress).map((step) => step.state)).toEqual([
			"current",
			"upcoming",
			"upcoming",
			"upcoming",
		]);
	});

	it("says the default models step is optional before it is finished", () => {
		const steps = setupSteps({
			...progress,
			current: "models",
			providerName: "OpenAI",
			connectionName: "OpenAI (work)",
		});
		expect(steps.map((step) => [step.state, step.summary])).toEqual([
			["done", "OpenAI"],
			["done", "OpenAI (work)"],
			["current", "Optional"],
			["upcoming", "Ready for experiments"],
		]);
	});

	it("marks the default models step skipped when the user skipped it", () => {
		const models = setupSteps({
			...progress,
			current: "done",
			savedDefaults: [],
		})[2];
		expect(models).toMatchObject({ state: "skipped", summary: "Skipped" });
	});

	it("names the roles that got a new default", () => {
		const models = setupSteps({
			...progress,
			current: "done",
			savedDefaults: ["llm", "decision"],
		})[2];
		expect(models).toMatchObject({ state: "done", summary: "LLM, Judge" });
	});
});

describe("setupStepHeading", () => {
	it("counts the steps from one", () => {
		expect(setupStepHeading("connect")).toBe("Step 2 of 4");
	});
});

describe("rolesServedBy", () => {
	it("lists the roles whose capability the connection keeps", () => {
		const connection: ProviderConnectionView = {
			connection_id: "openai-work",
			provider_type: "openai",
			provider_display_name: "OpenAI",
			display_name: "OpenAI (work)",
			source: "user",
			editable: true,
			capabilities: ["llm", "embedding", "rerank"],
			enabled_capabilities: ["llm", "rerank"],
			settings: {},
			secret_hints: {},
			status: { state: "ok", checks: [], checked_at: null },
			default_for_roles: [],
			created_at: null,
			updated_at: null,
		};
		expect(rolesServedBy(connection)).toEqual(["llm", "rerank"]);
	});
});

describe("chosenDefaults", () => {
	it("keeps only the roles with a model and trims it", () => {
		expect(
			chosenDefaults("openai-work", {
				llm: " gpt-5-mini ",
				embedding: "",
				decision: "gpt-5",
			}),
		).toEqual([
			{
				role: "llm",
				selection: { connection_id: "openai-work", model: "gpt-5-mini" },
			},
			{
				role: "decision",
				selection: { connection_id: "openai-work", model: "gpt-5" },
			},
		]);
	});

	it("returns nothing when the user chose no model", () => {
		expect(chosenDefaults("openai-work", {})).toEqual([]);
	});
});
