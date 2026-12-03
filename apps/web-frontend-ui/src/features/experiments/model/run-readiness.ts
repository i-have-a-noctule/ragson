interface RunReadiness {
	name: string;
	knowledgeBaseId: string | null;
	datasetId: string | null;
	strategyCount: number;
	indexCount: number;
	missingModel: string | null;
}

/** What still blocks Run experiment, in the order the form asks for it. */
export function missingRunReasons(readiness: RunReadiness): string[] {
	const reasons: string[] = [];
	if (!readiness.name.trim()) reasons.push("Enter a name");
	if (!readiness.knowledgeBaseId) {
		reasons.push("Choose a knowledge base with an index");
	} else if (!readiness.datasetId) {
		reasons.push("Choose a dataset with at least one case");
	}
	if (readiness.strategyCount === 0) {
		reasons.push("Choose at least one architecture");
	}
	if (readiness.knowledgeBaseId && readiness.indexCount === 0) {
		reasons.push("Choose at least one ready index");
	}
	if (readiness.missingModel) reasons.push(readiness.missingModel);
	return reasons;
}

/** The baseline is always one of the chosen architectures; Simple leads when it is chosen. */
export function effectiveBaseline<Strategy extends string>(
	chosen: readonly Strategy[],
	picked: Strategy | null,
	preferred: Strategy,
): Strategy | null {
	if (picked !== null && chosen.includes(picked)) return picked;
	if (chosen.includes(preferred)) return preferred;
	return chosen[0] ?? null;
}
