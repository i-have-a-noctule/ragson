import type { ProviderSelection } from "@/features/providers";
import { checkBundleSelection } from "./bundle-selection";
import type { ChunkingDraft } from "./chunking-draft";
import type { CreationSetup } from "./creation-steps";
import type { OfferedComposer } from "./organisers";
import { checkUploadSelection } from "./upload-limits";

export type Readiness = { ready: true } | { ready: false; reason: string };

export const READY: Readiness = { ready: true };
export const NAME_FIRST_MESSAGE = "Name the knowledge base first.";
export const CHOOSE_ORGANISER_MESSAGE = "Choose who organises the documents.";
export const CHOOSE_LANGUAGE_MODEL_MESSAGE =
	"Pick a model for the agent, or choose the server default.";
export const CHOOSE_EMBEDDING_MODEL_MESSAGE =
	"Pick an embedding model or set Embedding back to Server default.";

const notReady = (reason: string): Readiness => ({ ready: false, reason });

export function sourceReadiness({
	setup,
	isAddingToExisting,
	idProblem,
	unsupportedFileNames = [],
}: {
	setup: CreationSetup;
	isAddingToExisting: boolean;
	idProblem: string | null;
	/** Documents in a format no route of the server reads. */
	unsupportedFileNames?: readonly string[];
}): Readiness {
	if (setup.source === "coding_agent") return READY;
	const isNameMissing = !isAddingToExisting && !setup.name.trim();
	if (isNameMissing) return notReady(NAME_FIRST_MESSAGE);
	if (idProblem) return notReady(idProblem);
	if (setup.source === "documents" && unsupportedFileNames.length > 0)
		return notReady(
			`Remove the files the server cannot read: ${unsupportedFileNames.join(", ")}.`,
		);
	const selection =
		setup.source === "documents"
			? checkUploadSelection(setup.documents)
			: checkBundleSelection(setup.bundle);
	return selection.ok ? READY : notReady(selection.message);
}

export function organiseReadiness(
	composer: OfferedComposer | null,
	languageModel: ProviderSelection | null = null,
): Readiness {
	if (!composer) return notReady(CHOOSE_ORGANISER_MESSAGE);
	const isModelMissing =
		composer === "agentic" &&
		languageModel !== null &&
		!languageModel.model.trim();
	return isModelMissing ? notReady(CHOOSE_LANGUAGE_MODEL_MESSAGE) : READY;
}

export const chunkingReadiness = (draft: ChunkingDraft): Readiness =>
	draft.ok ? READY : notReady(draft.message);

export function embeddingReadiness(
	embedding: ProviderSelection | null,
): Readiness {
	const isModelMissing = embedding !== null && !embedding.model.trim();
	return isModelMissing ? notReady(CHOOSE_EMBEDDING_MODEL_MESSAGE) : READY;
}

export const NO_VECTOR_STORE_MESSAGE =
	"Connect a working vector store in Storage first.";
export const DEFAULT_INDEX_NEEDS_DEFAULT_STORE_MESSAGE =
	"Build the default index in the default vector store.";

export function vectorStoreReadiness({
	workingStoreCount,
	isDefaultStore,
	isReplacingDefault,
}: {
	/** `null` while the connections load: the server then uses the default store. */
	workingStoreCount: number | null;
	isDefaultStore: boolean;
	isReplacingDefault: boolean;
}): Readiness {
	if (workingStoreCount === 0) return notReady(NO_VECTOR_STORE_MESSAGE);
	return isReplacingDefault && !isDefaultStore
		? notReady(DEFAULT_INDEX_NEEDS_DEFAULT_STORE_MESSAGE)
		: READY;
}

export const detailsReadiness = (name: string): Readiness =>
	name.trim() ? READY : notReady(NAME_FIRST_MESSAGE);

export const firstUnready = (...readinesses: Readiness[]): Readiness =>
	readinesses.find((readiness) => !readiness.ready) ?? READY;
