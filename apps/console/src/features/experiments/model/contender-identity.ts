import type { IndexInfo } from "@/features/knowledge-bases";
import {
	type StrategyDirectory,
	strategyUsesIndex,
} from "@/features/strategies";
import {
	contenderLabel,
	contenderShortLabel,
	markerAt,
} from "./contender-labels";
import { contenderIndexOf } from "./contender-setup";
import type { Contender } from "./experiment-types";

const EMBEDDING_ROLE = "embedding";

type StoreProvenance = NonNullable<Contender["vector_store"]>;

/**
 * What a result row shows for one contender: its short name on the first line, its Baseline tag or
 * the count of settings it changes against the baseline, then the facts that tell two contenders
 * apart at a glance on the second line.
 */
export interface ContenderIdentity {
	/** The marker and short label every screen shows ("▲ Simple + Rewrite"). */
	name: string;
	shortLabel: string;
	/** The full name the contender was saved with, for the contender key and the hover text. */
	fullName: string;
	isBaseline: boolean;
	changedCount: number;
	/** The index it searched; null for an architecture that reads the files. */
	searchedIndex: SearchedIndex | null;
}

export interface SearchedIndex {
	/** The embedding model it searched with; null for an experiment that did not record it. */
	embedding: { model: string; providerType: string | null } | null;
	vectorStore: {
		name: string;
		storeType: StoreProvenance["store_type"];
	} | null;
	indexId: string;
	/** The chunking of that index as the knowledge base holds it now, which names a `default` index. */
	chunking: IndexInfo["chunking"];
	options: IndexInfo["options"] | undefined;
}

function embeddingOf(contender: Contender): SearchedIndex["embedding"] {
	const used = contender.providers_used?.find(
		(provenance) => provenance.role === EMBEDDING_ROLE,
	);
	if (used) return { model: used.model, providerType: used.provider_type };
	const selected = contender.provider_selections.embedding?.model;
	return selected ? { model: selected, providerType: null } : null;
}

function searchedIndexOf(
	contender: Contender,
	indexes: readonly IndexInfo[],
): SearchedIndex {
	const store = contender.vector_store;
	const index = contenderIndexOf(indexes, contender);
	return {
		embedding: embeddingOf(contender),
		vectorStore: store
			? { name: store.display_name, storeType: store.store_type }
			: null,
		indexId: contender.index_id,
		chunking: index?.chunking ?? null,
		options: index?.options,
	};
}

export function contenderIdentitiesOf(
	experiment: {
		contenders: readonly Contender[];
		baseline_contender_id: string;
	},
	changedCounts: readonly number[],
	indexes: readonly IndexInfo[],
	directory: StrategyDirectory,
): Map<string, ContenderIdentity> {
	return new Map(
		experiment.contenders.map((contender, position) => {
			const shortLabel = contenderShortLabel(contender, directory);
			return [
				contender.contender_id,
				{
					name: `${markerAt(position)} ${shortLabel}`,
					shortLabel,
					fullName: contenderLabel(contender, directory),
					isBaseline:
						contender.contender_id === experiment.baseline_contender_id,
					changedCount: changedCounts[position] ?? 0,
					searchedIndex: strategyUsesIndex(directory, contender.strategy)
						? searchedIndexOf(contender, indexes)
						: null,
				},
			];
		}),
	);
}
