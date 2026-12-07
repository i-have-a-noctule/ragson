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
