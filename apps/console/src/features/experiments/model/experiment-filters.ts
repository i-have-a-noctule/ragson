import { z } from "zod";

import type { ExperimentSummary } from "./experiment-types";

export const experimentsSearchSchema = z.object({
	knowledgeBase: z.string().min(1).optional().catch(undefined),
});

export type ExperimentsSearch = z.infer<typeof experimentsSearchSchema>;

export interface KnowledgeBaseFilterOption {
	knowledgeBaseId: string;
	label: string;
	experimentCount: number;
}

/** One option per knowledge base that saved experiments ran on, named when the name is known. */
export function knowledgeBaseFilterOptions(
	experiments: readonly ExperimentSummary[],
	nameOf: (knowledgeBaseId: string) => string | undefined,
): KnowledgeBaseFilterOption[] {
	const counts = new Map<string, number>();
	for (const experiment of experiments) {
		if (!experiment.knowledge_base_id) continue;
		counts.set(
			experiment.knowledge_base_id,
			(counts.get(experiment.knowledge_base_id) ?? 0) + 1,
		);
	}
	return [...counts]
		.map(([knowledgeBaseId, experimentCount]) => ({
			knowledgeBaseId,
			label: nameOf(knowledgeBaseId) ?? knowledgeBaseId,
			experimentCount,
		}))
		.sort((first, second) => first.label.localeCompare(second.label));
}

export const experimentsOnKnowledgeBase = (
	experiments: readonly ExperimentSummary[],
	knowledgeBaseId: string | undefined,
) =>
	knowledgeBaseId
		? experiments.filter(
				(experiment) => experiment.knowledge_base_id === knowledgeBaseId,
			)
		: [...experiments];
