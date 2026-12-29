/** The step of the RAG pipeline that a metric tells about. */
export type MetricStage =
	"answer" | "grounding" | "retrieval" | "agent" | "cost";

export interface MetricStageInfo {
	stage: MetricStage;
	label: string;
	question: string;
}

/** The most relevant step first: people ask if the answer is right before they ask why. */
export const METRIC_STAGES: readonly MetricStageInfo[] = [
	{ stage: "answer", label: "Answer", question: "Is the final answer good?" },
	{
		stage: "grounding",
		label: "Grounding",
		question: "Does the answer come from the passages?",
	},
	{
		stage: "retrieval",
		label: "Retrieval",
		question: "Did the search find the right passages?",
	},
	{
		stage: "agent",
		label: "Agent",
		question: "Did the agent take useful steps?",
	},
	{
		stage: "cost",
		label: "Cost",
		question: "How long does it take, and what does it cost?",
	},
];

const ANSWER_VARIABLES = ["answer", "cited_answer"];
const SEARCH_VARIABLES = ["passages", "expected_sources"];

/** A prompt tells about the step whose texts it reads; with no variable the model reads only the answer. */
export function stageOfVariables(names: readonly string[]): MetricStage {
	const readsSearch = names.some((name) => SEARCH_VARIABLES.includes(name));
	if (!readsSearch) return "answer";
	return names.some((name) => ANSWER_VARIABLES.includes(name))
		? "grounding"
		: "retrieval";
}
