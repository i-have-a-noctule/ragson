import {
	ActivityIcon,
	DatabaseIcon,
	FlaskIcon,
	GaugeIcon,
	type IconComponent,
	LayersIcon,
	NetworkIcon,
	ScaleIcon,
} from "@/shared/ui/icons";

export interface ExamplePrompt {
	text: string;
	tools: readonly string[];
}

export interface ExamplePromptGroup {
	id: string;
	title: string;
	icon: IconComponent;
	prompts: readonly ExamplePrompt[];
}

export const TEST_PROMPT = "Give me the main capabilities of the Ragson MCP";

// The action files of the one ragson skill of ragson_cli (skills/ragson/actions/<action>.md).
export const RAGSON_SKILL_ACTIONS: readonly string[] = [
	"build-knowledge-base",
	"build-index",
	"build-entity-graph",
	"make-testset",
	"write-evaluator",
	"compare-configurations",
	"read-experiment-result",
];

export const EXAMPLE_PROMPT_GROUPS: readonly ExamplePromptGroup[] = [
	{
		id: "get-started",
		title: "Get started",
		icon: ActivityIcon,
		prompts: [
			{
				text: "Check that Ragson is ready and tell me what is missing.",
				tools: ["get_status"],
			},
		],
	},
	{
		id: "knowledge-base",
		title: "Build a knowledge base",
		icon: LayersIcon,
		prompts: [
			{
				text: "Create a knowledge base from the files in my inbox and build its default index.",
				tools: ["get_status", "upload_documents", "build_index"],
			},
		],
	},
	{
		id: "entity-graph",
		title: "Build an entity graph",
		icon: NetworkIcon,
		prompts: [
			{
				text: "Build the entity graph of the default index of my knowledge base, and use subagents.",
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
		id: "testset",
		title: "Make a testset",
		icon: DatabaseIcon,
		prompts: [
			{
				text: "Generate a 20-question testset for the Support docs knowledge base.",
				tools: ["create_testset", "get_testset"],
			},
		],
	},
	{
		id: "compare",
		title: "Compare architectures",
		icon: FlaskIcon,
		prompts: [
			{
				text: "Compare simple, hybrid BM25 and hybrid with rerank on my latest testset.",
				tools: ["get_status", "create_experiment"],
			},
			{
				text: "Sweep top_k over 3, 5, 8 and 12 on the hybrid baseline.",
				tools: ["create_experiment"],
			},
		],
	},
	{
		id: "results",
		title: "Read results",
		icon: GaugeIcon,
		prompts: [
			{
				text: "Which contender won my last experiment, and why did it lose cases?",
				tools: ["get_experiment"],
			},
		],
	},
	{
		id: "evaluators",
		title: "Score your own rule",
		icon: ScaleIcon,
		prompts: [
			{
				text: "Write an evaluator that checks each answer names the policy number, and compare my contenders with it.",
				tools: ["get_status", "save_evaluator", "create_experiment"],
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
		{ groupId: "get-started", need: null },
		{
			groupId: "knowledge-base",
			need: "Put your files in data/inbox and add a model provider first.",
		},
		{ groupId: "compare", need: "Needs a model provider and a test set." },
	];

/** The prompts of the onboarding, with what a new install must have before each one works. */
export const FIRST_PROMPTS: readonly FirstPrompt[] =
	FIRST_PROMPT_GROUPS.flatMap(({ groupId, need }) =>
		EXAMPLE_PROMPT_GROUPS.filter((group) => group.id === groupId).flatMap(
			({ icon, prompts }) =>
				prompts.slice(0, 1).map(({ text }) => ({ text, icon, need })),
		),
	);
