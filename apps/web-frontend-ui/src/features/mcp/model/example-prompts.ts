import {
	ActivityIcon,
	DatabaseIcon,
	FlaskIcon,
	GaugeIcon,
	type IconComponent,
	LayersIcon,
	PlugIcon,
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
					"list_inbox_files",
					"create_knowledge_base_draft",
					"publish_knowledge_base_draft",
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
				tools: ["generate_testset", "get_testset_generation"],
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
				tools: ["list_architectures", "create_experiment"],
			},
			{
				text: "Sweep top_k over 3, 5, 8 and 12 on the hybrid baseline.",
				tools: ["create_parameter_sweep"],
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
				tools: ["get_experiment", "list_experiment_cases", "get_duel"],
			},
		],
	},
	{
		id: "models",
		title: "Tune models",
		icon: PlugIcon,
		prompts: [
			{
				text: "Which models does each role use, and which local models are downloaded?",
				tools: ["get_role_defaults", "list_local_models"],
			},
		],
	},
];
