import { useQuery } from "@tanstack/react-query";
import {
	indexesOfEveryEmbeddingModelQueryOptions,
	useIndexOptionCatalog,
} from "@/features/knowledge-bases";
import {
	enrichmentCatalogQueryOptions,
	type StrategyDirectory,
} from "@/features/strategies";
import {
	type ContenderIdentity,
	contenderIdentitiesOf,
} from "../model/contender-identity";
import {
	changedCountsOf,
	contenderSetupGroups,
} from "../model/contender-setup";
import type { Experiment } from "../model/experiment-types";

const NO_IDENTITIES: ReadonlyMap<string, ContenderIdentity> = new Map();

/** The identity of each contender, with the same changed count as the Setup tab. */
export function useContenderIdentities(
	experiment: Experiment | undefined,
	directory: StrategyDirectory,
): ReadonlyMap<string, ContenderIdentity> {
	const knowledgeBaseId = experiment?.knowledge_base_id ?? "";
	const indexesQuery = useQuery({
		...indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId),
		enabled: Boolean(knowledgeBaseId),
	});
	const enrichmentQuery = useQuery(enrichmentCatalogQueryOptions());
	const optionCatalog = useIndexOptionCatalog().data;
	if (!experiment) return NO_IDENTITIES;
	const indexes = indexesQuery.data ?? [];
	const groups = contenderSetupGroups({
		contenders: experiment.contenders,
		baselineContenderId: experiment.baseline_contender_id,
		enrichmentCatalog: enrichmentQuery.data ?? [],
		indexes,
		directory,
		optionCatalog,
	});
	return contenderIdentitiesOf(
		experiment,
		changedCountsOf(groups),
		indexes,
		directory,
	);
}
