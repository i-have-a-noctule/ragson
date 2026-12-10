import { formatInt } from "@/shared/lib/format";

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

export interface ModelCallEstimate {
	/** Answering calls plus one judge call per answer. */
	total: number;
	isUpperBound: boolean;
}

/**
 * An estimate of the paid model calls before Start: every contender's calls on every question,
 * and one judge call per answer. Agentic architectures loop, so their count is an upper bound.
 */
export function modelCallEstimate(
	caseCount: number,
	contenders: readonly ContenderCallPlan[],
	isJudged: boolean,
): ModelCallEstimate {
	const answering = contenders.reduce(
		(total, contender) => total + contender.callsPerQuestion * caseCount,
		0,
	);
	const judging = isJudged ? caseCount * contenders.length : 0;
	return {
		total: answering + judging,
		isUpperBound: contenders.some((contender) => contender.isUpperBound),
	};
}

export const describeModelCalls = (estimate: ModelCallEstimate) =>
	`${estimate.isUpperBound ? "Up to" : "About"} ${counted(estimate.total, "model call", "model calls")}`;
