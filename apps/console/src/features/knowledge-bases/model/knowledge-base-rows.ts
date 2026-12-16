import type { Benchmark } from "@/features/benchmarks";
import {
	countOfOrigin,
	filteredByOrigin,
	filteredByStage,
	type KnowledgeBaseOriginFilter,
	type KnowledgeBaseStage,
	type StagedKnowledgeBase,
} from "./knowledge-base-stages";

export interface KnowledgeBaseFilters {
	status: KnowledgeBaseStage | undefined;
	origin: KnowledgeBaseOriginFilter | undefined;
}

/** One row of the Knowledge bases table: a knowledge base on this server, or an official benchmark it can install. */
export type KnowledgeBaseRow =
	| { kind: "knowledge_base"; id: string; staged: StagedKnowledgeBase }
	| { kind: "benchmark_offer"; id: string; benchmark: Benchmark };

/** The benchmarks whose knowledge base is not in the list on screen, which a delete changes before the benchmark list reloads. */
export const offeredBenchmarks = (
	benchmarks: readonly Benchmark[] | undefined,
	knowledgeBaseIds: readonly string[],
): Benchmark[] =>
	(benchmarks ?? []).filter(
		(benchmark) => !knowledgeBaseIds.includes(benchmark.knowledge_base_id),
	);

/** An offer has no status of a knowledge base yet, so a status filter hides it, and so does "Your own". */
export function knowledgeBaseRows(
	staged: readonly StagedKnowledgeBase[],
	offers: readonly Benchmark[],
	{ status, origin }: KnowledgeBaseFilters,
): KnowledgeBaseRow[] {
	const shownKnowledgeBases = filteredByStage(
		filteredByOrigin(staged, origin),
		status,
	).map(
		(item): KnowledgeBaseRow => ({
			kind: "knowledge_base",
			id: item.knowledgeBase.id,
			staged: item,
		}),
	);
	const showsOffers = status === undefined && origin !== "yours";
	const shownOffers = showsOffers
		? offers.map(
				(benchmark): KnowledgeBaseRow => ({
					kind: "benchmark_offer",
					id: benchmark.knowledge_base_id,
					benchmark,
				}),
			)
		: [];
	return [...shownKnowledgeBases, ...shownOffers];
}

export const countOfOriginRows = (
	staged: readonly StagedKnowledgeBase[],
	offers: readonly Benchmark[],
	origin: KnowledgeBaseOriginFilter,
) =>
	countOfOrigin(staged, origin) + (origin === "benchmarks" ? offers.length : 0);
