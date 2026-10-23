import { formatInt } from "@/shared/lib/format";

interface RunPlan {
	caseCount: number;
	strategyCount: number;
	indexCount: number;
}

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

export const runCountOf = ({ caseCount, strategyCount, indexCount }: RunPlan) =>
	caseCount * strategyCount * indexCount;

export function describeRunPlan(plan: RunPlan): string {
	const factors = [
		counted(plan.caseCount, "question", "questions"),
		counted(plan.strategyCount, "architecture", "architectures"),
		counted(plan.indexCount, "index", "indexes"),
	].join(" × ");
	return `${factors} = ${counted(runCountOf(plan), "run", "runs")}`;
}
