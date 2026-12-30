import type { JudgeCriterion } from "./evaluator-types";

/** The name of each judge criterion, on every screen that shows its score. */
export const JUDGE_CRITERION_LABELS: Record<JudgeCriterion, string> = {
	correctness_probability: "Correct",
	answer_completeness: "Complete",
	context_faithfulness: "Faithful",
	question_relevance: "Relevant",
};

export const isJudgeCriterion = (
	metricId: string,
): metricId is JudgeCriterion =>
	Object.hasOwn(JUDGE_CRITERION_LABELS, metricId);

export const JUDGE_CRITERION_SUMMARIES: Record<JudgeCriterion, string> = {
	correctness_probability: "The judge finds the answer correct.",
	answer_completeness: "The answer has every key fact of the expected answer.",
	context_faithfulness: "The passages support every claim of the answer.",
	question_relevance: "The answer responds to the question.",
};

/** The criterion whose score picks the best contender of an experiment. */
export const VERDICT_CRITERION: JudgeCriterion = "correctness_probability";

export interface JudgeDataField {
	name: string;
	description: string;
}

// Mirrors judge_context in ragson_sdk/evaluation/evaluators/decision_answer_judge.py.
export const JUDGE_DATA_FIELDS: readonly JudgeDataField[] = [
	{ name: "question", description: "The question of the case." },
	{ name: "answer", description: "The answer, without its citations." },
	{ name: "context", description: "The passages the answer model read." },
	{ name: "expected_answer", description: "The expected answer of the case." },
];
