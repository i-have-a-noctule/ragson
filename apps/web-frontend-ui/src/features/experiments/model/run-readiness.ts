interface SetupReadiness {
	name: string;
	knowledgeBaseId: string | null;
	testsetId: string | null;
	parallelRunsProblem: string | null;
	callAttemptsProblem: string | null;
}

interface RunReadiness extends SetupReadiness {
	contenderCount: number;
	missingModel: string | null;
	contenderProblems: readonly string[];
}

/** What still blocks Continue on the setup step, in the order the step asks for it. */
export function missingSetupReasons(readiness: SetupReadiness): string[] {
	const reasons: string[] = [];
	if (!readiness.name.trim()) reasons.push("Enter a name");
	if (!readiness.knowledgeBaseId) {
		reasons.push("Choose a knowledge base with an index");
	} else if (!readiness.testsetId) {
		reasons.push("Choose a test set with at least one case");
	}
	if (readiness.parallelRunsProblem) {
		reasons.push(readiness.parallelRunsProblem);
	}
	if (readiness.callAttemptsProblem) {
		reasons.push(readiness.callAttemptsProblem);
	}
	return reasons;
}

/** What still blocks Start experiment: the setup first, then the contenders. */
export function missingRunReasons(readiness: RunReadiness): string[] {
	const reasons = missingSetupReasons(readiness);
	if (readiness.contenderCount === 0) reasons.push("Add a contender");
	if (readiness.missingModel) reasons.push(readiness.missingModel);
	reasons.push(...readiness.contenderProblems);
	return reasons;
}
