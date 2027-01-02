import { formatInt } from "@/shared/lib/format";
import type { ContenderTool } from "./contender-tools";

interface RunPlan {
	caseCount: number;
	contenderCount: number;
}

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

export const runCountOf = ({ caseCount, contenderCount }: RunPlan) =>
	caseCount * contenderCount;

export function describeRunPlan(plan: RunPlan): string {
	const factors = [
		counted(plan.caseCount, "question", "questions"),
		counted(plan.contenderCount, "contender", "contenders"),
	].join(" × ");
	return `${factors} = ${counted(runCountOf(plan), "run", "runs")}`;
}

/** The model calls one contender makes per question: its architecture, plus one per query technique. */
export interface ContenderCallPlan {
	callsPerQuestion: number;
	isUpperBound: boolean;
}

/**
 * The enrichment calls of one question: one per technique that is on. A search tool contender
 * searches the keywords of its answer model, unenriched, so it makes none.
 */
export const enrichmentCallsPerQuestion = (
	techniqueCount: number,
	answersWithSearchTool: boolean,
): number => (answersWithSearchTool ? 0 : techniqueCount);

/**
 * The extra calls of the fact filter: the architecture counts one for each question, and an
 * enriched plan searches several queries, each with its own filter call.
 */
export const extraFactFilterCalls = (
	isOn: boolean,
	searchCount: number,
): number => (isOn ? searchCount - 1 : 0);

/** Each table query is one more call of the answer model. Just grep counts its queries as turns. */
export const extraTableQueryCalls = (
	tools: readonly ContenderTool[],
	values: Readonly<Record<string, unknown>>,
): number => {
	const canQueryTables = tools.some(
		(tool) => tool.name === "query_table" && tool.offReason === null,
	);
	return canQueryTables ? Number(values.max_table_queries ?? 0) : 0;
};

export interface ModelCallEstimate {
	/** Answering calls plus the judge and evaluator calls of every answer. */
	total: number;
	isUpperBound: boolean;
}

/**
 * An estimate of the paid model calls before Start: every contender's calls on every question,
 * and the scoring calls of every answer. Just grep loops, so its count is an upper bound.
 */
export function modelCallEstimate(
	caseCount: number,
	contenders: readonly ContenderCallPlan[],
	scoringCallsPerAnswer: number,
): ModelCallEstimate {
	const answering = contenders.reduce(
		(total, contender) => total + contender.callsPerQuestion * caseCount,
		0,
	);
	const scoring = scoringCallsPerAnswer * caseCount * contenders.length;
	return {
		total: answering + scoring,
		isUpperBound: contenders.some((contender) => contender.isUpperBound),
	};
}

export const describeModelCalls = (estimate: ModelCallEstimate) =>
	`${estimate.isUpperBound ? "Up to" : "About"} ${counted(estimate.total, "model call", "model calls")}`;

/** One judge call per answer when a judge is set, plus one decision call per evaluator. */
export const scoringCallsPerAnswer = (
	isJudged: boolean,
	evaluatorCount: number,
): number => (isJudged ? 1 : 0) + evaluatorCount;

/** The scoring calls the estimate includes, said after it: "one judge call and 2 calls of your metrics per answer included". */
export function describeScoringCalls(
	isJudged: boolean,
	evaluatorCount: number,
): string {
	const parts = [
		...(isJudged ? ["one judge call"] : []),
		...(evaluatorCount > 0
			? [
					counted(
						evaluatorCount,
						"call of your metrics",
						"calls of your metrics",
					),
				]
			: []),
	];
	return parts.length === 0
		? ""
		: `, ${parts.join(" and ")} per answer included`;
}
