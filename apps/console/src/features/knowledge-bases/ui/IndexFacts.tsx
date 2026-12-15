import type { ReactNode } from "react";
import { STORAGE_LOGOS } from "@/features/infrastructure";
import { isProviderType, ModelName } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import {
	VECTOR_FORMAT_LABELS,
	type VectorQuantization,
} from "../model/index-options";
import type { IndexInfo } from "../model/knowledge-base-types";

const NO_EMBEDDING_MODEL = "Server default";

/**
 * The quiet line under an index name: its embedding model and its vector store, each with its mark,
 * then an optional last fact. The line cuts with an ellipsis, and its hover text keeps all of it.
 */
export function IndexFacts({
	embeddingModel,
	embeddingProviderType,
	vectorStoreName,
	vectorStoreType,
	embeddingDimensions,
	quantization,
	extra,
}: {
	embeddingModel: string | null | undefined;
	embeddingProviderType: string | null | undefined;
	vectorStoreName: string;
	vectorStoreType: IndexInfo["vector_store_type"];
	/** How many numbers each stored vector has. */
	embeddingDimensions?: number | null;
	quantization?: VectorQuantization;
	extra?: ReactNode;
}) {
	const vectorText = embeddingDimensions
		? `${formatInt(embeddingDimensions)} × ${VECTOR_FORMAT_LABELS[quantization ?? "none"]}`
		: null;
	const hoverText = [
		embeddingModel ?? NO_EMBEDDING_MODEL,
		vectorText,
		vectorStoreName,
		typeof extra === "string" ? extra : null,
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<span className="index-facts" title={hoverText}>
			{embeddingModel ? (
				<ModelName
					model={embeddingModel}
					providerType={
						embeddingProviderType && isProviderType(embeddingProviderType)
							? embeddingProviderType
							: null
					}
				/>
			) : (
				<span>{NO_EMBEDDING_MODEL}</span>
			)}
			{vectorText && <span className="mc-mono">{vectorText}</span>}
			<span className="logo-option">
				<BrandLogo logo={STORAGE_LOGOS[vectorStoreType]} />
				{vectorStoreName}
			</span>
			{extra && <span>{extra}</span>}
		</span>
	);
}
