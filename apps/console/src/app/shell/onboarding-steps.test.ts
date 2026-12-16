import { describe, expect, test } from "vitest";

import type { components } from "@/shared/api/schema.gen";
import { type OnboardingData, onboardingStepsOf } from "./onboarding-steps";

type Schemas = components["schemas"];

const LLM_CONNECTION_ID = "user:llm";
const EMBEDDING_CONNECTION_ID = "user:embedding";

function connection(
	connectionId: string,
	state: Schemas["ConnectionState"],
): Schemas["ProviderConnectionView"] {
	return {
		capabilities: [],
		connection_id: connectionId,
		created_at: null,
		default_for_roles: [],
		display_name: connectionId,
		editable: true,
		enabled_capabilities: [],
		provider_display_name: "OpenAI",
		provider_type: "openai",
		secret_hints: {},
		settings: {},
		source: "user",
		status: { checks: [], state },
		updated_at: null,
	};
}

function knowledgeBase(
	id: string,
	origin: Schemas["KnowledgeBaseOrigin"],
): Schemas["KnowledgeBaseInfo"] {
	return {
		chunks: 0,
		description: null,
		documents: 1,
		embedding_model: null,
		id,
		ingested: true,
		last_ingested_at: null,
		last_ingestion_error: null,
		name: id,
		origin,
		source_files: [],
		text_language: "english",
		preloaded: false,
	};
}

function testset(
	testsetId: string,
	source: Schemas["TestsetSummary"]["source"],
	knowledgeBaseIds: string[],
	caseCount = 5,
): Schemas["TestsetSummary"] {
	return {
		case_count: caseCount,
		created_at: "2026-12-01T00:00:00Z",
		description: "",
		knowledge_base_ids: knowledgeBaseIds,
		name: testsetId,
		source,
		testset_id: testsetId,
		updated_at: "2026-12-01T00:00:00Z",
	};
}

function experiment(
	status: Schemas["ExperimentSummary"]["status"],
): Schemas["ExperimentSummary"] {
	return {
		contender_names: [],
		created_at: "2026-12-01T00:00:00Z",
		experiment_id: `experiment-${status}`,
		name: status,
		status,
		strategies: [],
		testset_id: "user-testset",
	};
}

function mcpStatus(
	clientNames: string[],
	agentStep: Schemas["McpStatus"]["agent_step"] = "pending",
): Schemas["McpStatus"] {
	return {
		agent_step: clientNames.length > 0 ? "connected" : agentStep,
		active_window_minutes: 15,
		checked_at: "2026-12-01T00:00:00Z",
		clients: clientNames.map((clientName) => ({
			activity: "seen",
			client_name: clientName,
			client_version: null,
			first_seen_at: "2026-12-01T00:00:00Z",
			last_seen_at: "2026-12-01T00:00:00Z",
		})),
		mcp_url: "http://localhost:8765/mcp",
		server_state: "running",
		server_version: null,
		started_at: null,
		tools: [],
	};
}

function freshInstall(): OnboardingData {
	return {
		roleDefaults: {
			defaults: {
				llm: { connection_id: "env:openrouter", model: "openai/gpt-6-luna" },
				embedding: null,
			},
			sources: { llm: "fallback", embedding: "none" },
		},
		connections: [connection("env:openrouter", "unverified")],
		mcpStatus: mcpStatus([]),
		knowledgeBases: [
			{ ...knowledgeBase("handbook", "imported"), preloaded: true },
		],
		readyIndexCounts: new Map([["handbook", 1]]),
		testsets: [testset("seeded", "seed", ["handbook"])],
		experiments: [],
	};
}

function finishedInstall(): OnboardingData {
	return {
		roleDefaults: {
			defaults: {
				llm: { connection_id: LLM_CONNECTION_ID, model: "openai/gpt-6-luna" },
				embedding: {
					connection_id: EMBEDDING_CONNECTION_ID,
					model: "openai/text-embedding-3-small",
				},
			},
			sources: { llm: "user", embedding: "environment" },
		},
		connections: [
			connection(LLM_CONNECTION_ID, "ok"),
			connection(EMBEDDING_CONNECTION_ID, "ok"),
		],
		mcpStatus: mcpStatus(["claude-code"]),
		knowledgeBases: [
			knowledgeBase("handbook", "built_in"),
			knowledgeBase("policies", "uploaded"),
		],
		readyIndexCounts: new Map([
			["handbook", 1],
			["policies", 2],
		]),
		testsets: [testset("user-testset", "generated", ["policies"])],
		experiments: [experiment("completed")],
	};
}

const statesOf = (data: OnboardingData) =>
	Object.fromEntries(
		onboardingStepsOf(data).map((step) => [step.id, step.state]),
	);

describe("onboardingStepsOf", () => {
	test("a fresh install starts at the agent and counts no built-in data", () => {
		expect(statesOf(freshInstall())).toEqual({
			agent: "current",
			providers: "upcoming",
			"knowledge-base": "upcoming",
			index: "upcoming",
			testset: "upcoming",
			experiment: "upcoming",
		});
	});

	test("every step is done on a finished install, which no longer lists the agent", () => {
		const steps = onboardingStepsOf(finishedInstall());

		expect(steps.map((step) => step.state)).toEqual(Array(5).fill("done"));
		expect(steps.map((step) => step.label)).toEqual([
			"Configure your AI providers",
			"Create a knowledge base",
			"Build an index",
			"Create a test set",
			"Run your first experiment",
		]);
	});

	test("providers need a usable llm and embedding connection", () => {
		const data = finishedInstall();
		const failingEmbedding = {
			...data,
			connections: [
				connection(LLM_CONNECTION_ID, "ok"),
				connection(EMBEDDING_CONNECTION_ID, "failing"),
			],
		};
		const fallbackSources: Schemas["RoleDefaultsView"]["sources"] = {
			llm: "fallback",
			embedding: "environment",
		};
		const fallbackLlm = {
			...data,
			roleDefaults: { ...data.roleDefaults, sources: fallbackSources },
		};

		expect(statesOf(failingEmbedding).providers).toBe("current");
		expect(statesOf(fallbackLlm).providers).toBe("current");
	});

	test("the agent step opens the welcome screen and leaves the list once an agent connects", () => {
		const agentStepOf = (data: OnboardingData) =>
			onboardingStepsOf(data).find((step) => step.id === "agent");

		expect(
			agentStepOf({ ...finishedInstall(), mcpStatus: mcpStatus([]) }),
		).toMatchObject({ state: "current", link: { to: "/welcome" } });
		expect(agentStepOf(finishedInstall())).toBeUndefined();
		expect(
			statesOf({ ...freshInstall(), mcpStatus: mcpStatus(["claude-code"]) }),
		).toEqual({
			providers: "current",
			"knowledge-base": "upcoming",
			index: "upcoming",
			testset: "upcoming",
			experiment: "upcoming",
		});
	});

	test("a skipped agent step stays open and the next step becomes current", () => {
		const states = statesOf({
			...freshInstall(),
			mcpStatus: mcpStatus([], "skipped"),
		});

		expect(states).toMatchObject({ agent: "upcoming", providers: "current" });
	});

	test("the index step links to the first user knowledge base without an index", () => {
		const data = {
			...finishedInstall(),
			readyIndexCounts: new Map([["handbook", 1]]),
		};
		const index = onboardingStepsOf(data).find((step) => step.id === "index");

		expect(index?.state).toBe("current");
		expect(index?.link).toEqual({
			to: "/knowledge-bases/new-index",
			search: { knowledgeBaseId: "policies" },
		});
	});

	test("seeded or empty test sets and test sets of built-in knowledge bases do not count", () => {
		const data = {
			...finishedInstall(),
			testsets: [
				testset("seeded", "seed", ["policies"]),
				testset("empty", "user", ["policies"], 0),
				testset("built-in", "user", ["handbook"]),
			],
		};
		const testsetStep = onboardingStepsOf(data).find(
			(step) => step.id === "testset",
		);

		expect(testsetStep?.state).toBe("current");
		expect(testsetStep?.link).toEqual({
			to: "/testsets/new",
			search: { knowledgeBaseId: "policies" },
		});
	});

	test("the experiment step needs a completed experiment and prefills the new experiment", () => {
		const data = { ...finishedInstall(), experiments: [experiment("failed")] };
		const experimentStep = onboardingStepsOf(data).find(
			(step) => step.id === "experiment",
		);

		expect(experimentStep?.state).toBe("current");
		expect(experimentStep?.link).toEqual({
			to: "/experiments/new",
			search: { knowledgeBaseId: "policies", testsetId: "user-testset" },
		});
	});

	test("only the first open step is current", () => {
		const data = {
			...finishedInstall(),
			mcpStatus: mcpStatus([]),
			experiments: [],
		};

		expect(statesOf(data)).toMatchObject({
			agent: "current",
			experiment: "upcoming",
		});
	});
});
