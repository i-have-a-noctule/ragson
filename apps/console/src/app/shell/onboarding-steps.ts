import { type McpStatus, mcpSummaryOf } from "@/features/mcp";
import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];
type RoleDefaults = Schemas["RoleDefaultsView"];
type ProviderConnection = Schemas["ProviderConnectionView"];
type KnowledgeBase = Schemas["KnowledgeBaseInfo"];
type Testset = Schemas["TestsetSummary"];
type Experiment = Schemas["ExperimentSummary"];

export type OnboardingStepId =
	| "providers"
	| "agent"
	| "knowledge-base"
	| "index"
	| "testset"
	| "experiment";

export type OnboardingStepState = "done" | "current" | "upcoming";

export type OnboardingLink =
	| { to: "/providers" }
	| { to: "/welcome" }
	| { to: "/knowledge-bases" }
	| { to: "/knowledge-bases/new" }
	| {
			to: "/knowledge-bases/new-index";
			search: { knowledgeBaseId: string };
	  }
	| { to: "/testsets/new"; search: { knowledgeBaseId?: string } }
	| {
			to: "/experiments/new";
			search: { knowledgeBaseId?: string; testsetId?: string };
	  };

export interface OnboardingStep {
	id: OnboardingStepId;
	label: string;
	state: OnboardingStepState;
	link: OnboardingLink;
}

export interface OnboardingData {
	roleDefaults: RoleDefaults;
	connections: readonly ProviderConnection[];
	mcpStatus: McpStatus;
	knowledgeBases: readonly KnowledgeBase[];
	readyIndexCounts: ReadonlyMap<string, number>;
	testsets: readonly Testset[];
	experiments: readonly Experiment[];
}

const STEP_LABELS: Record<OnboardingStepId, string> = {
	providers: "Configure your AI providers",
	agent: "Connect your AI agent",
	"knowledge-base": "Create a knowledge base",
	index: "Build an index",
	testset: "Create a test set",
	experiment: "Run your first experiment",
};

const STEP_ORDER: readonly OnboardingStepId[] = [
	"agent",
	"providers",
	"knowledge-base",
	"index",
	"testset",
	"experiment",
];

const REQUIRED_ROLES = ["llm", "embedding"] as const;
const USABLE_ROLE_SOURCES: ReadonlySet<string> = new Set([
	"user",
	"environment",
]);

export const isUserKnowledgeBase = (knowledgeBase: KnowledgeBase) =>
	!knowledgeBase.preloaded &&
	knowledgeBase.origin !== "built_in" &&
	knowledgeBase.origin !== "benchmark";

const SHIPPED_TESTSET_SOURCES: ReadonlySet<Testset["source"]> = new Set([
	"seed",
	"benchmark",
]);

function isRoleUsable(
	data: OnboardingData,
	role: (typeof REQUIRED_ROLES)[number],
): boolean {
	const source = data.roleDefaults.sources[role];
	const selection = data.roleDefaults.defaults[role];
	const isConfiguredByUser =
		source !== undefined && USABLE_ROLE_SOURCES.has(source);
	if (!isConfiguredByUser || !selection) return false;
	const connection = data.connections.find(
		(candidate) => candidate.connection_id === selection.connection_id,
	);
	return connection?.status.state === "ok";
}

function isUserTestset(
	testset: Testset,
	userKnowledgeBaseIds: ReadonlySet<string>,
): boolean {
	const isWrittenByUser =
		!SHIPPED_TESTSET_SOURCES.has(testset.source) && testset.case_count > 0;
	return (
		isWrittenByUser &&
		testset.knowledge_base_ids.some((id) => userKnowledgeBaseIds.has(id))
	);
}

function indexLinkOf(
	userKnowledgeBases: readonly KnowledgeBase[],
	indexedIds: ReadonlySet<string>,
): OnboardingLink {
	const unindexed = userKnowledgeBases.find(
		(knowledgeBase) => !indexedIds.has(knowledgeBase.id),
	);
	return unindexed
		? {
				to: "/knowledge-bases/new-index",
				search: { knowledgeBaseId: unindexed.id },
			}
		: { to: "/knowledge-bases" };
}

function experimentLinkOf(
	userTestsets: readonly Testset[],
	indexedIds: ReadonlySet<string>,
): OnboardingLink {
	for (const testset of userTestsets) {
		const knowledgeBaseId = testset.knowledge_base_ids.find((id) =>
			indexedIds.has(id),
		);
		if (knowledgeBaseId)
			return {
				to: "/experiments/new",
				search: { knowledgeBaseId, testsetId: testset.testset_id },
			};
	}
	return { to: "/experiments/new", search: {} };
}

/**
 * The setup order of a new install, each step done from live data. Built-in knowledge bases and
 * seeded test sets never count, because a fresh install already has them. The agent step shows only
 * until an agent connects; a skipped agent step stays open, but it is never the current one.
 */
export function onboardingStepsOf(data: OnboardingData): OnboardingStep[] {
	const userKnowledgeBases = data.knowledgeBases.filter(isUserKnowledgeBase);
	const userKnowledgeBaseIds = new Set(userKnowledgeBases.map(({ id }) => id));
	const indexedIds = new Set(
		userKnowledgeBases
			.filter(({ id }) => (data.readyIndexCounts.get(id) ?? 0) > 0)
			.map(({ id }) => id),
	);
	const userTestsets = data.testsets.filter((testset) =>
		isUserTestset(testset, userKnowledgeBaseIds),
	);
	const firstIndexedId = userKnowledgeBases.find(({ id }) =>
		indexedIds.has(id),
	)?.id;

	const isDone: Record<OnboardingStepId, boolean> = {
		providers: REQUIRED_ROLES.every((role) => isRoleUsable(data, role)),
		agent: mcpSummaryOf(data.mcpStatus).knownHosts > 0,
		"knowledge-base": userKnowledgeBases.length > 0,
		index: indexedIds.size > 0,
		testset: userTestsets.length > 0,
		experiment: data.experiments.some(
			(experiment) => experiment.status === "completed",
		),
	};
	const links: Record<OnboardingStepId, OnboardingLink> = {
		providers: { to: "/providers" },
		agent: { to: "/welcome" },
		"knowledge-base": { to: "/knowledge-bases/new" },
		index: indexLinkOf(userKnowledgeBases, indexedIds),
		testset: {
			to: "/testsets/new",
			search: firstIndexedId ? { knowledgeBaseId: firstIndexedId } : {},
		},
		experiment: experimentLinkOf(userTestsets, indexedIds),
	};
	const isAgentSkipped = data.mcpStatus.agent_step === "skipped";
	const currentId = STEP_ORDER.find(
		(id) => !isDone[id] && !(id === "agent" && isAgentSkipped),
	);
	return STEP_ORDER.filter((id) => !(id === "agent" && isDone.agent)).map(
		(id) => ({
			id,
			label: STEP_LABELS[id],
			state: isDone[id] ? "done" : id === currentId ? "current" : "upcoming",
			link: links[id],
		}),
	);
}
