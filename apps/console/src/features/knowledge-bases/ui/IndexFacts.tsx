import type { ReactNode } from "react";
import { STORAGE_LOGOS } from "@/features/infrastructure";
import { isProviderType, ModelName } from "@/features/providers";
import { BrandLogo } from "@/shared/ui/BrandLogo";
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
	extra,
}: {
	embeddingModel: string | null | undefined;
	embeddingProviderType: string | null | undefined;
	vectorStoreName: string;
	vectorStoreType: IndexInfo["vector_store_type"];
	extra?: ReactNode;
}) {
	const hoverText = [
		embeddingModel ?? NO_EMBEDDING_MODEL,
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
			<span className="logo-option">
				<BrandLogo logo={STORAGE_LOGOS[vectorStoreType]} />
				{vectorStoreName}
			</span>
			{extra && <span>{extra}</span>}
		</span>
	);
}
