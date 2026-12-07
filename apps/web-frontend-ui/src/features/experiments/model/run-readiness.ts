interface RunReadiness {
	name: string;
	knowledgeBaseId: string | null;
	datasetId: string | null;
	contenderCount: number;
	missingModel: string | null;
	contenderProblems: readonly string[];
	parallelRunsProblem: string | null;
}

/** What still blocks Start experiment, in the order the screen asks for it. */
export function missingRunReasons(readiness: RunReadiness): string[] {
	const reasons: string[] = [];
	if (!readiness.name.trim()) reasons.push("Enter a name");
	if (!readiness.knowledgeBaseId) {
		reasons.push("Choose a knowledge base with an index");
	} else if (!readiness.datasetId) {
		reasons.push("Choose a dataset with at least one case");
	}
	if (readiness.contenderCount === 0) reasons.push("Add a contender");
	if (readiness.missingModel) reasons.push(readiness.missingModel);
	reasons.push(...readiness.contenderProblems);
	if (readiness.parallelRunsProblem) {
		reasons.push(readiness.parallelRunsProblem);
	}
	return reasons;
}
