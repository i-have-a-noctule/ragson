import { formatParameterValue } from "./parameter-fields";
import { orderedCatalogs, strategyInfo } from "./strategy-catalog";
import type {
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

// Short names for the one-line summary of a closed architecture; keys are backend parameter names.
const SUMMARY_LABELS: Record<string, string> = {
	top_k: "passages",
	rank_fusion_smoothing_constant: "k",
	bm25_term_frequency_saturation: "k1",
	bm25_length_normalization: "b",
	retriever_candidate_count: "candidates",
	rerank_candidate_count: "rerank",
	judge_candidate_count: "judge",
	drop_irrelevant_passages: "drop irrelevant",
	seed_chunk_count: "seeds",
	max_hops: "hops",
	neighbor_score_decay: "decay",
	variant_count: "variants",
	include_original_query: "original",
	max_iterations: "turns",
	search_result_count: "results",
	max_tool_result_characters: "chars",
};

export interface SummaryItem {
	parameterName: string;
	text: string;
	isModified: boolean;
}

export interface LedgerEntry {
	strategy: StrategyName;
	strategyLabel: string;
	parameterName: string;
	title: string;
	defaultText: string;
	valueText: string;
}

export function summaryOf(
	catalog: StrategyParameterCatalog,
	overrides: StrategyParameterOverrides,
): SummaryItem[] {
	const strategyOverrides = overrides[catalog.strategy] ?? {};
	return catalog.parameters.map((spec) => {
		const override = strategyOverrides[spec.name];
		const label = SUMMARY_LABELS[spec.name] ?? spec.title.toLowerCase();
		return {
			parameterName: spec.name,
			text: `${label} ${formatParameterValue(spec, override ?? spec.default)}`,
			isModified: override !== undefined,
		};
	});
}

export function ledgerOf(
	catalogs: StrategyParameterCatalog[],
	overrides: StrategyParameterOverrides,
): LedgerEntry[] {
	return orderedCatalogs(catalogs).flatMap((catalog) => {
		const strategyOverrides = overrides[catalog.strategy] ?? {};
		return catalog.parameters.flatMap((spec) => {
			const override = strategyOverrides[spec.name];
			if (override === undefined) return [];
			return {
				strategy: catalog.strategy,
				strategyLabel: strategyInfo(catalog.strategy).label,
				parameterName: spec.name,
				title: spec.title,
				defaultText: formatParameterValue(spec, spec.default),
				valueText: formatParameterValue(spec, override),
			};
		});
	});
}
