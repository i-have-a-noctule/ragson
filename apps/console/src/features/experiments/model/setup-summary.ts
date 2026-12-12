interface BuiltIndex {
	status: string;
	embedding_model?: string | null;
}

interface CategorisedCase {
	category?: string | null;
}

/** The embedding models the contenders can search with: one per model that has a ready index. */
export const embeddingModelCountOf = (indexes: readonly BuiltIndex[]) =>
	new Set(
		indexes
			.filter((index) => index.status === "ready" && index.embedding_model)
			.map((index) => index.embedding_model),
	).size;

/** The categories the questions of a test set cover; a case without one adds none. */
export const categoryCountOf = (cases: readonly CategorisedCase[]) =>
	new Set(
		cases.flatMap((testsetCase) => {
			const category = testsetCase.category?.trim();
			return category ? [category] : [];
		}),
	).size;
