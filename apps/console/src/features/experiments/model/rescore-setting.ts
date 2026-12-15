import {
	type IndexInfo,
	type IndexOptionCatalog,
	vectorFormatsOf,
} from "@/features/knowledge-bases";

// Mirrors StrategyParameters.rescore_quantized of ragson_sdk.strategies.schemas.
export const RESCORE_PARAMETER = "rescore_quantized";
export const ALWAYS_RESCORED = "Always on";

/** Selectable: each search chooses. Always: the store rescores every search. Null: the index holds float32 vectors, so there is nothing to rescore. */
export type RescoreControl = "selectable" | "always" | null;

export function rescoreControlOf(
	index: Pick<IndexInfo, "options" | "vector_store_type"> | null | undefined,
	catalog: IndexOptionCatalog | undefined,
): RescoreControl {
	if (!index || index.options.quantization === "none") return null;
	return (
		vectorFormatsOf(catalog, index.vector_store_type).find(
			(format) => format.quantization === index.options.quantization,
		)?.rescore ?? null
	);
}
