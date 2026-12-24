import {
	ActivityIcon,
	DatabaseIcon,
	FlaskIcon,
	GaugeIcon,
	type IconComponent,
	LayersIcon,
	MessageSquareIcon,
	NetworkIcon,
	ScaleIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import type { RagsonSkillAction } from "./coding-agent-prompt";

export interface CapabilityPrompt {
	text: string;
	/** The action of the ragson skill that the prompt names; none for a single tool call. */
	action: RagsonSkillAction | null;
	tools: readonly string[];
}

export interface CapabilityGroup {
	id: string;
	title: string;
	icon: IconComponent;
	summary: string;
	prompts: readonly CapabilityPrompt[];
}

export const TEST_PROMPT = "Give me the main capabilities of the Ragson MCP";

/** What a coding agent can do in Ragson, area by area, with a prompt to copy for each. */
export const CAPABILITY_GROUPS: readonly CapabilityGroup[] = [
	{
		id: "setup",
		title: "Check the setup",
		icon: ActivityIcon,
		summary: "See what Ragson has and what it still needs.",
		prompts: [
			{
				text: "Use the ragson skill to check that Ragson is ready and tell me what is missing.",
				action: null,
				tools: ["get_status"],
			},
		],
	},
	{
		id: "knowledge-bases",
		title: "Knowledge bases",
		icon: LayersIcon,
		summary: "Turn your files into a knowledge base.",
		prompts: [
			{
				text: "Use the ragson skill to build a knowledge base (its build-knowledge-base action) from the files in my inbox.",
				action: "build-knowledge-base",
				tools: ["get_status", "upload_documents", "get_knowledge_base"],
			},
		],
	},
	{
		id: "indexes",
		title: "Indexes",
		icon: LayersIcon,
		summary:
			"Cut a knowledge base into chunks and embed them in a search index.",
		prompts: [
			{
				text: "Use the ragson skill to build an index (its build-index action) of Support docs, and show me the chunks first.",
				action: "build-index",
				tools: ["preview_chunking", "build_index"],
			},
		],
	},
	{
		id: "entity-graphs",
		title: "Entity graphs",
		icon: NetworkIcon,
		summary:
			"Find the entities and facts of an index, for the entity graph architecture.",
		prompts: [
			{
				text: "Use the ragson skill to build an entity graph (its build-entity-graph action) of my default index, with subagents.",
				action: "build-entity-graph",
				tools: [
					"get_knowledge_base",
					"get_entity_graph_batch",
					"save_entity_graph_batch",
					"build_entity_graph",
				],
			},
		],
	},
	{
		id: "testsets",
		title: "Test sets",
		icon: DatabaseIcon,
		summary: "Write the questions that every contender answers.",
		prompts: [
			{
				text: "Use the ragson skill to make a test set (its make-testset action) of 20 questions for Support docs.",
				action: "make-testset",
				tools: ["create_testset", "get_testset", "edit_testset"],
			},
		],
	},
	{
		id: "experiments",
		title: "Experiments",
		icon: FlaskIcon,
		summary: "Compare configurations on one test set.",
		prompts: [
			{
				text: "Use the ragson skill to compare configurations (its compare-configurations action): simple, hybrid BM25 and hybrid with rerank on my latest test set.",
				action: "compare-configurations",
				tools: [
					"get_status",
					"create_experiment",
					"get_experiment",
					"cancel_experiment",
				],
			},
			{
				text: "Use the ragson skill to compare configurations (its compare-configurations action): sweep top_k over 3, 5, 8 and 12 on the hybrid baseline.",
				action: "compare-configurations",
				tools: ["create_experiment", "get_experiment"],
			},
		],
	},
	{
		id: "results",
		title: "Results",
		icon: GaugeIcon,
		summary: "Read who won, by how much, and why a contender lost cases.",
		prompts: [
			{
				text: "Use the ragson skill to read an experiment result (its read-experiment-result action): who won my last experiment, and why?",
				action: "read-experiment-result",
				tools: ["get_experiment"],
			},
			{
				text: "Use the ragson skill to read an experiment result (its read-experiment-result action), then re-score my last experiment with the hallucination check on.",
				action: "read-experiment-result",
				tools: ["get_experiment", "rescore_experiment"],
			},
		],
	},
	{
		id: "evaluators",
		title: "Evaluators",
		icon: ScaleIcon,
		summary: "Score every answer with a rule of your own.",
		prompts: [
			{
				text: "Use the ragson skill to write an evaluator (its write-evaluator action) that checks each answer names the policy number, then compare my contenders with it.",
				action: "write-evaluator",
				tools: ["save_evaluator", "create_experiment"],
			},
		],
	},
	{
		id: "questions",
		title: "One question",
		icon: MessageSquareIcon,
		summary: "Ask one knowledge base one question, outside an experiment.",
		prompts: [
			{
				text: "Use the ragson skill to ask Support docs how refunds work, with the hybrid architecture.",
				action: null,
				tools: ["ask_question"],
			},
		],
	},
	{
		id: "clean-up",
		title: "Clean up",
		icon: TrashIcon,
		summary: "Delete the records you no longer need.",
		prompts: [
			{
				text: "Use the ragson skill to delete my experiments that failed.",
				action: null,
				tools: ["get_experiment", "delete"],
			},
		],
	},
];

export interface FirstPrompt {
	text: string;
	icon: IconComponent;
	need: string | null;
}

const FIRST_PROMPT_GROUPS: readonly { groupId: string; need: string | null }[] =
	[
		{ groupId: "setup", need: null },
		{
			groupId: "knowledge-bases",
			need: "Put your files in data/inbox and add a model provider first.",
		},
		{ groupId: "experiments", need: "Needs a model provider and a test set." },
	];

/** The prompts of the onboarding, with what a new install must have before each one works. */
export const FIRST_PROMPTS: readonly FirstPrompt[] =
	FIRST_PROMPT_GROUPS.flatMap(({ groupId, need }) =>
		CAPABILITY_GROUPS.filter((group) => group.id === groupId).flatMap(
			({ icon, prompts }) =>
				prompts.slice(0, 1).map(({ text }) => ({ text, icon, need })),
		),
	);
