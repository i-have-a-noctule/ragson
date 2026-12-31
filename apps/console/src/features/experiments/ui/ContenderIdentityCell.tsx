import { STORAGE_LOGOS } from "@/features/infrastructure";
import { IndexName, indexLabelOf } from "@/features/knowledge-bases";
import { isProviderType, ModelName } from "@/features/providers";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import type {
	ContenderIdentity,
	SearchedIndex,
} from "../model/contender-identity";

/** The Baseline tag, or the count of settings a contender changes against the baseline. */
export function ContenderChangeTag({
	identity,
}: {
	identity: ContenderIdentity;
}) {
	if (identity.isBaseline) return <span className="tag">Baseline</span>;
	if (identity.changedCount === 0) return null;
	return (
		<span className="tag tag-changed">{identity.changedCount} changed</span>
	);
}

/** One quiet line with the embedding model, the vector store and the index, each with its mark. */
export function ContenderFacts({ identity }: { identity: ContenderIdentity }) {
	return identity.searchedIndex ? (
		<IndexFactsLine searched={identity.searchedIndex} />
	) : (
		<span className="contender-identity-facts">Reads the files, no index</span>
	);
}

function IndexFactsLine({ searched }: { searched: SearchedIndex }) {
	const { embedding, vectorStore, indexId, chunking, options } = searched;
	const facts = [
		embedding?.model,
		vectorStore?.name,
		indexLabelOf(indexId, chunking, options).text,
	].filter(Boolean);
	return (
		<span className="contender-identity-facts" title={facts.join(" · ")}>
			{embedding && (
				<ModelName
					model={embedding.model}
					providerType={
						embedding.providerType && isProviderType(embedding.providerType)
							? embedding.providerType
							: null
					}
				/>
			)}
			{vectorStore && (
				<span className="logo-option">
					<BrandLogo logo={STORAGE_LOGOS[vectorStore.storeType]} />
					{vectorStore.name}
				</span>
			)}
			<IndexName indexId={indexId} chunking={chunking} options={options} />
		</span>
	);
}

/**
 * A contender on a result row: its marker and short name with the Baseline tag or its changed
 * count, then its facts. The second line cuts with an ellipsis, so a long setup never widens the
 * table; the full name is the hover text and sits in the contender key.
 */
export function ContenderIdentityCell({
	identity,
	fallbackName,
}: {
	identity: ContenderIdentity | undefined;
	/** The name a row shows when its contender is not in the experiment anymore. */
	fallbackName: string;
}) {
	if (!identity)
		return <span className="contender-identity-title">{fallbackName}</span>;
	return (
		<span className="contender-identity">
			<span className="contender-identity-name">
				<span className="contender-identity-title" title={identity.fullName}>
					{identity.name}
				</span>
				<ContenderChangeTag identity={identity} />
			</span>
			<ContenderFacts identity={identity} />
		</span>
	);
}
