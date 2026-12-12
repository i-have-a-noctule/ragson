import {
	ActivityIcon,
	DatabaseIcon,
	FlaskIcon,
	GaugeIcon,
	type IconComponent,
	LayersIcon,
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

// The skill folders of ragson_agent; Claude Code shows each one as /ragson:<skill>.
export const RAGSON_SKILLS: readonly string[] = [
	"compare-configurations",
	"build-knowledge-base",
	"make-testset",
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
				tools: [
					"get_status",
					"upload_documents",
					"finish_draft",
					"build_index",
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
				tools: ["create_testset", "get_job"],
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
				tools: ["get_catalog", "create_experiment"],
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
				tools: ["get_experiment", "get_experiment_case", "compare"],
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
				tools: ["get_catalog", "save_evaluator", "create_experiment"],
			},
		],
	},
];
