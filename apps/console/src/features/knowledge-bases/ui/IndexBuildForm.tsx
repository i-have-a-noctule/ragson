import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type SyntheticEvent, useId, useState } from "react";
import {
	infrastructureConnectionsQueryOptions,
	vectorStoreConnectionsOf,
} from "@/features/infrastructure";
import { type ProviderSelection, useProviders } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	DatabaseIcon,
	HammerIcon,
	PlusIcon,
	ReplaceIcon,
} from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import { useContextCalls } from "../api/chunk-context-queries";
import { useFileHandling } from "../api/knowledge-base-draft-queries";
import { useBuildIndex } from "../api/knowledge-base-mutations";
import {
	chunkerCatalogQueryOptions,
	useHoldsSpreadsheet,
} from "../api/knowledge-base-queries";
import { chunkContextReadiness } from "../model/chunk-context";
import {
	CHUNKERS,
	DEFAULT_INDEX_ID,
	describeIndex,
	indexIdFor,
} from "../model/chunkers";
import {
	chunkerParametersOf,
	type ParameterDrafts,
	readChunkingDraft,
} from "../model/chunking-draft";
import type { TabularStrategy } from "../model/knowledge-base-draft-types";
import type {
	ChunkerName,
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import {
	chunkingReadiness,
	embeddingReadiness,
	firstUnready,
	vectorStoreReadiness,
} from "../model/step-readiness";
import { DEFAULT_TABULAR_STRATEGY } from "../model/tabular-strategy";
import { ChunkContextField } from "./ChunkContextField";
import { ChunkingPreviewDrawer } from "./ChunkingPreviewDrawer";
import {
	ChunkingStrategyFields,
	parametersFailureOf,
} from "./ChunkingStrategyFields";
import { EmbeddingPicker } from "./EmbeddingPicker";
import { ReadinessHint } from "./ReadinessHint";
import { TabularStrategyField } from "./TabularStrategyField";
import { useChunkContextChoice, useContextModel } from "./useChunkContext";
import { VectorStorePicker } from "./VectorStorePicker";

type IndexTarget = "new" | "replace";

const TARGET_HINTS: Record<IndexTarget, string> = {
	new: "Builds a separate index next to the default one. Select it in Experiments to compare it against the others.",
	replace:
		"Re-chunks and re-embeds the default index in place. Every run that uses the default index will use this chunking from now on.",
};

const OTHER_STORE_HINT =
	"The default index lives in the default vector store, so an index in another store is always a new index.";

const DEFAULT_IN_OTHER_STORE_HINT =
	"The default index lives in another vector store, so this build adds a new index. Make it the default from the Indexes tab.";

function targetHint(
	target: IndexTarget,
	isDefaultStore: boolean,
	canReplaceDefault: boolean,
): string {
	if (canReplaceDefault) return TARGET_HINTS[target];
	return isDefaultStore ? DEFAULT_IN_OTHER_STORE_HINT : OTHER_STORE_HINT;
}

export interface IndexBuildStart {
	indexId: string;
	embedding: ProviderSelection | null;
	vectorStoreConnectionId: string;
}

interface IndexBuildFormProps {
	knowledgeBase: KnowledgeBaseInfo;
	defaultIndex: IndexInfo | undefined;
	onStarted: (start: IndexBuildStart) => void;
}

export function IndexBuildForm({
	knowledgeBase,
	defaultIndex,
	onStarted,
}: IndexBuildFormProps) {
	const providers = useProviders();
	const buildIndex = useBuildIndex();
	const [chunker, setChunker] = useState<ChunkerName>(CHUNKERS[0].id);
	const [drafts, setDrafts] = useState<ParameterDrafts>({});
	const [target, setTarget] = useState<IndexTarget>("new");
	const [embedding, setEmbedding] = useState<ProviderSelection | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const infrastructureConnections = useQuery(
		infrastructureConnectionsQueryOptions(),
	);
	const vectorStoreConnections = vectorStoreConnectionsOf(
		infrastructureConnections.data ?? [],
	);
	const [chosenVectorStoreId, setChosenVectorStoreId] = useState<string | null>(
		null,
	);
	const vectorStore =
		vectorStoreConnections.find(
			(connection) => connection.connection_id === chosenVectorStoreId,
		) ??
		vectorStoreConnections[0] ??
		null;
	const isDefaultStore = vectorStore?.active ?? true;
	const chosenEmbedding = embedding?.model.trim()
		? { ...embedding, model: embedding.model.trim() }
		: null;

	const [includeBreadcrumb, setIncludeBreadcrumb] = useState(false);
	const [chosenTabularStrategy, setChosenTabularStrategy] =
		useState<TabularStrategy | null>(null);
	const fileHandling = useFileHandling();
	const tabularStrategy =
		chosenTabularStrategy ??
		fileHandling.data?.default_tabular_strategy ??
		DEFAULT_TABULAR_STRATEGY;
	const holdsSpreadsheet = useHoldsSpreadsheet(knowledgeBase.id);
	const chunkContext = useChunkContextChoice(chosenEmbedding);
	const contextModel = useContextModel();
	const chunkerCatalog = useQuery(chunkerCatalogQueryOptions());
	const parameters = chunkerParametersOf(chunkerCatalog.data, chunker);
	const draft = readChunkingDraft(
		chunker,
		parameters,
		drafts,
		includeBreadcrumb,
		holdsSpreadsheet ? tabularStrategy : DEFAULT_TABULAR_STRATEGY,
		chunkContext.mode,
	);
	const contextCalls = useContextCalls(
		knowledgeBase.id,
		knowledgeBase.documents,
		draft.ok ? draft.chunking : null,
	);
	const invalidKey = draft.ok ? null : draft.invalidKey;
	const isStarting = buildIndex.isPending;
	const hasDefaultIndex = defaultIndex !== undefined;
	const canReplaceDefault =
		isDefaultStore && defaultIndex?.in_default_vector_store === true;
	const isReplacingDefault = canReplaceDefault && target === "replace";
	const buildsDefault = !hasDefaultIndex || isReplacingDefault;
	const readiness = firstUnready(
		chunkingReadiness(draft),
		chunkContextReadiness(chunkContext.mode, contextModel, contextCalls),
		embeddingReadiness(embedding),
		vectorStoreReadiness({
			workingStoreCount: infrastructureConnections.data
				? vectorStoreConnections.length
				: null,
			isDefaultStore,
			isReplacingDefault,
		}),
	);
	const readinessHintId = useId();
	const isBlocked = !isStarting && !readiness.ready;
	const indexIdPreview = buildsDefault
		? DEFAULT_INDEX_ID
		: draft.ok
			? indexIdFor(draft.chunking)
			: "fix the parameters first";

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setFailureMessage(null);
		if (!draft.ok) return;
		try {
			const submission = await buildIndex.mutateAsync({
				knowledgeBaseId: knowledgeBase.id,
				build: {
					chunking: draft.chunking,
					replace_default: isReplacingDefault,
					embedding: chosenEmbedding,
					vector_store_connection_id: vectorStore?.connection_id ?? null,
				},
			});
			onStarted({
				indexId: submission.index_id,
				embedding: chosenEmbedding,
				vectorStoreConnectionId: submission.vector_store_connection_id,
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "The build could not start."));
		}
	};

	return (
		<form
			className="index-form"
			noValidate
			aria-labelledby="index-build-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="index-build-title">
						<DatabaseIcon className="title-icon" aria-hidden="true" />
						{hasDefaultIndex ? "Build a new index" : "Build the first index"}
					</h2>
				}
				actions={
					<>
						<Button asChild variant="quiet">
							<Link to="/knowledge-bases">Cancel</Link>
						</Button>
						<ChunkingPreviewDrawer
							knowledgeBaseId={knowledgeBase.id}
							documentCount={knowledgeBase.documents}
							chunking={draft.ok ? draft.chunking : null}
							embedding={chosenEmbedding}
						/>
						{isBlocked && (
							<ReadinessHint id={readinessHintId} readiness={readiness} />
						)}
						<Button
							type="submit"
							variant="primary"
							disabled={isStarting || !readiness.ready}
							aria-busy={isStarting || undefined}
							aria-describedby={isBlocked ? readinessHintId : undefined}
						>
							<HammerIcon size={14} aria-hidden="true" />
							{isStarting ? "Starting build" : "Build index"}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<dl className="knowledge-base-facts">
				<dt>Documents</dt>
				<dd className="metric-value">{formatInt(knowledgeBase.documents)}</dd>
				<dt>Current default</dt>
				<dd>{defaultIndex ? describeIndex(defaultIndex) : "No index yet"}</dd>
				<dt>New index id</dt>
				<dd>
					<code className="index-chip">{indexIdPreview}</code>
				</dd>
			</dl>
			<p className="hint">
				Building re-embeds every chunk, so it takes as long as the first
				ingestion. Semantic chunking also embeds every sentence first.
			</p>

			<ChunkingStrategyFields
				chunker={chunker}
				parameters={parameters}
				parametersFailure={parametersFailureOf(chunkerCatalog.error)}
				onRetryParameters={() => void chunkerCatalog.refetch()}
				drafts={drafts}
				includeBreadcrumb={includeBreadcrumb}
				invalidKey={invalidKey}
				firstStepNumber={1}
				onChunkerChange={(nextChunker) => {
					setChunker(nextChunker);
					setDrafts({});
				}}
				onDraftChange={(key, value) => setDrafts({ ...drafts, [key]: value })}
				onIncludeBreadcrumbChange={setIncludeBreadcrumb}
			/>
			{holdsSpreadsheet && (
				<TabularStrategyField
					value={tabularStrategy}
					onChange={setChosenTabularStrategy}
				/>
			)}

			<ChunkContextField
				choice={chunkContext}
				contextModel={contextModel}
				contextCalls={contextCalls}
				stepNumber={3}
			/>

			<fieldset className="form-step">
				<legend className="form-step-title">
					<span className="side-index">4</span>
					{hasDefaultIndex ? "Embedding and where it goes" : "Embedding"}
				</legend>
				{hasDefaultIndex && (
					<>
						<div className="segmented">
							<label>
								<input
									type="radio"
									name="index_target"
									value="new"
									checked={target === "new"}
									onChange={() => setTarget("new")}
								/>
								<PlusIcon size={14} aria-hidden="true" />
								Add as a new index
							</label>
							<label>
								<input
									type="radio"
									name="index_target"
									value="replace"
									checked={target === "replace"}
									disabled={!canReplaceDefault}
									onChange={() => setTarget("replace")}
								/>
								<ReplaceIcon size={14} aria-hidden="true" />
								Replace the default index
							</label>
						</div>
						<p className="hint">
							{targetHint(target, isDefaultStore, canReplaceDefault)}
						</p>
					</>
				)}
				<VectorStorePicker
					connections={vectorStoreConnections}
					value={vectorStore?.connection_id ?? ""}
					onValueChange={(connectionId) => {
						setChosenVectorStoreId(connectionId);
						const isChoosingDefault = vectorStoreConnections.some(
							(connection) =>
								connection.connection_id === connectionId && connection.active,
						);
						if (!isChoosingDefault) setTarget("new");
					}}
				/>
				<EmbeddingPicker
					providers={providers}
					selection={embedding}
					onSelectionChange={setEmbedding}
				/>
			</fieldset>
		</form>
	);
}
