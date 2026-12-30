import {
	ActivityIcon,
	DatabaseIcon,
	FileUpIcon,
	FlaskIcon,
	type IconComponent,
	LayersIcon,
	MessageSquareIcon,
	NetworkIcon,
	RefreshIcon,
	ScaleIcon,
	SlidersIcon,
	TrashIcon,
	TrophyIcon,
} from "@/shared/ui/icons";
import type { RagsonSkillAction } from "./coding-agent-prompt";

export type CapabilityId =
	| "experiments"
	| "indexes"
	| "testsets"
	| "results"
	| "knowledge-bases"
	| "tune"
	| "questions"
	| "evaluators"
	| "entity-graphs"
	| "rescore"
	| "setup"
	| "clean-up";

export interface Capability {
	id: CapabilityId;
	title: string;
	/** What the user gets, in one short line. */
	detail: string;
	icon: IconComponent;
	/** The words under the picture of what the user has now. */
	before: string;
	/** The words under the picture of what the agent leaves. */
	after: string;
	/** The prompt to copy. */
	text: string;
	/** The action of the ragson skill that the prompt names; none for a single tool call. */
	action: RagsonSkillAction | null;
	tools: readonly string[];
}

export const TEST_PROMPT = "Give me the main capabilities of the Ragson MCP";

/** The actions people come for, shown first and larger. */
export const MAIN_CAPABILITIES: readonly Capability[] = [
	{
		id: "experiments",
		title: "Run an experiment",
		detail: "Compare setups on the same questions.",
		icon: FlaskIcon,
		before: "Which one?",
		after: "Ranked",
		text: "Use the ragson skill to compare configurations (its compare-configurations action): simple, hybrid BM25 and hybrid with rerank on my latest test set. Tell me how many model calls it needs before you start.",
		action: "compare-configurations",
		tools: [
			"get_status",
			"create_experiment",
			"get_experiment",
			"cancel_experiment",
		],
	},
	{
		id: "indexes",
		title: "Build an index",
		detail: "Make a knowledge base searchable.",
		icon: LayersIcon,
		before: "Long pages",
		after: "Easy to search",
		text: "Use the ragson skill to build an index (its build-index action) of Support docs, and show me the chunks first.",
		action: "build-index",
		tools: ["preview_chunking", "build_index"],
	},
	{
		id: "testsets",
		title: "Make a test set",
		detail: "Write the questions that test every setup.",
		icon: DatabaseIcon,
		before: "Documents",
		after: "Questions",
		text: "Use the ragson skill to make a test set (its make-testset action) of 20 questions for Support docs.",
		action: "make-testset",
		tools: ["create_testset", "get_testset", "edit_testset"],
	},
];

export const MORE_CAPABILITIES: readonly Capability[] = [
	{
		id: "results",
		title: "Find the winner",
		detail: "See who won, by how much and why.",
		icon: TrophyIcon,
		before: "Many numbers",
		after: "One answer",
		text: "Use the ragson skill to read an experiment result (its read-experiment-result action): who won my last experiment, and why?",
		action: "read-experiment-result",
		tools: ["get_experiment"],
	},
	{
		id: "knowledge-bases",
		title: "Add documents",
		detail: "Turn your files into a knowledge base.",
		icon: FileUpIcon,
		before: "Loose files",
		after: "Knowledge base",
		text: "Use the ragson skill to build a knowledge base (its build-knowledge-base action) from the files in my inbox.",
		action: "build-knowledge-base",
		tools: ["get_status", "upload_documents", "get_knowledge_base"],
	},
	{
		id: "tune",
		title: "Tune one setting",
		detail: "Try several values and keep the best.",
		icon: SlidersIcon,
		before: "One guess",
		after: "Best value",
		text: "Use the ragson skill to compare configurations (its compare-configurations action): sweep top_k over 3, 5, 8 and 12 on the hybrid baseline. Tell me how many model calls it needs before you start.",
		action: "compare-configurations",
		tools: ["create_experiment", "get_experiment"],
	},
	{
		id: "questions",
		title: "Ask one question",
		detail: "Try a quick answer from your documents.",
		icon: MessageSquareIcon,
		before: "A question",
		after: "An answer",
		text: "Use the ragson skill to ask Support docs how refunds work, with the hybrid architecture.",
		action: null,
		tools: ["ask_question"],
	},
	{
		id: "evaluators",
		title: "Add your own metric",
		detail: "Score every answer with your rule.",
		icon: ScaleIcon,
		before: "Answers",
		after: "Checked",
		text: "Use the ragson skill to write an evaluator (its write-evaluator action) that checks each answer names the policy number, then compare my contenders with it.",
		action: "write-evaluator",
		tools: ["save_evaluator", "create_experiment"],
	},
	{
		id: "entity-graphs",
		title: "Connect the facts",
		detail: "Link people, places and things across documents.",
		icon: NetworkIcon,
		before: "Separate facts",
		after: "Connected",
		text: "Use the ragson skill to build an entity graph (its build-entity-graph action) of my default index, with subagents.",
		action: "build-entity-graph",
		tools: [
			"get_knowledge_base",
			"get_entity_graph_batch",
			"save_entity_graph_batch",
			"build_entity_graph",
		],
	},
	{
		id: "rescore",
		title: "Score again",
		detail: "Check saved answers with new scoring.",
		icon: RefreshIcon,
		before: "Old scores",
		after: "New scores",
		text: "Use the ragson skill to read an experiment result (its read-experiment-result action), then re-score my last experiment with the hallucination check on. Tell me how many model calls it needs before you start.",
		action: "read-experiment-result",
		tools: ["get_experiment", "rescore_experiment"],
	},
	{
		id: "setup",
		title: "Check the setup",
		detail: "See what is ready and what is missing.",
		icon: ActivityIcon,
		before: "Is it ready?",
		after: "Now you know",
		text: "Use the ragson skill to check that Ragson is ready and tell me what is missing.",
		action: null,
		tools: ["get_status"],
	},
	{
		id: "clean-up",
		title: "Clean up",
		detail: "Delete old or failed work.",
		icon: TrashIcon,
		before: "Old work",
		after: "Tidy",
		text: "Use the ragson skill to delete my experiments that failed. Show me the list and wait for my yes first.",
		action: null,
		tools: ["get_experiment", "delete"],
	},
];

const CAPABILITIES = [...MAIN_CAPABILITIES, ...MORE_CAPABILITIES];

export interface FirstPrompt {
	text: string;
	icon: IconComponent;
	need: string | null;
}

const FIRST_CAPABILITIES: readonly { id: CapabilityId; need: string | null }[] =
	[
		{ id: "setup", need: null },
		{
			id: "knowledge-bases",
			need: "Put your files in data/inbox and add a model provider first.",
		},
		{ id: "experiments", need: "Needs a model provider and a test set." },
	];

/** The prompts of the onboarding, with what a new install must have before each one works. */
export const FIRST_PROMPTS: readonly FirstPrompt[] = FIRST_CAPABILITIES.flatMap(
	({ id, need }) =>
		CAPABILITIES.filter((capability) => capability.id === id).map(
			({ text, icon }) => ({ text, icon, need }),
		),
);
