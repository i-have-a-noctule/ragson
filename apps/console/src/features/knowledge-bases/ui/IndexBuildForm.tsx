import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type SyntheticEvent, useId, useRef, useState } from "react";
import {
	infrastructureConnectionsQueryOptions,
	STORAGE_LOGOS,
	unansweringVectorStoresOf,
	vectorStoreConnectionsOf,
} from "@/features/infrastructure";
import {
	ModelName,
	type ProviderSelection,
	useProviders,
	useRoleDefault,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	DatabaseIcon,
	FolderTreeIcon,
	HammerIcon,
	LayoutGridIcon,
	PencilIcon,
	PlusIcon,
	ReplaceIcon,
	SplitIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { StepBar } from "@/shared/ui/StepBar";
import { useContextCalls } from "../api/chunk-context-queries";
import {
	useIndexOptionCatalog,
	useParsePageCounts,
} from "../api/index-option-queries";
import { useFileHandling } from "../api/knowledge-base-draft-queries";
import { useBuildIndex } from "../api/knowledge-base-mutations";
import {
	chunkerCatalogQueryOptions,
	useDocumentChunking,
	useHoldsSpreadsheet,
} from "../api/knowledge-base-queries";
import {
	CHUNK_CONTEXT_COPY,
	chunkContextReadiness,
} from "../model/chunk-context";
import {
	CHUNKERS,
	chunkerInfo,
	DEFAULT_INDEX_ID,
	describeChunking,
	describeChunkingSettings,
	describeIndex,
	indexIdFor,
} from "../model/chunkers";
import {
	chunkerParametersOf,
	type ParameterDrafts,
	readChunkingDraft,
} from "../model/chunking-draft";
import { describeParserWork, parserReadiness } from "../model/document-parser";
import {
	contextStageMeta,
	embedStageMeta,
	INDEX_BUILD_STEP_COUNT,
	INDEX_BUILD_STEP_TITLES,
	type IndexBuildStep,
	splitStageMeta,
	storeStageMeta,
} from "../model/index-build-steps";
import {
	DEFAULT_INDEX_OPTIONS,
	DOCUMENT_PARSER_LABELS,
	describeParser,
	embeddingSizesOf,
	type IndexOptions,
	type ParserChoice,
	settledOptions,
	VECTOR_FORMAT_LABELS,
} from "../model/index-options";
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
import { ChunkExplorer } from "./ChunkExplorer";
import { ChunkingSummary } from "./ChunkingPreview";
import {
	ChunkingStrategyFields,
	parametersFailureOf,
} from "./ChunkingStrategyFields";
import { DocumentParserField } from "./DocumentParserField";
import { EmbeddingDimensionsField } from "./EmbeddingDimensionsField";
import { EmbeddingPicker } from "./EmbeddingPicker";
import { IndexPipelineMap } from "./IndexPipelineMap";
import { ReadinessHint } from "./ReadinessHint";
import { TabularStrategyField } from "./TabularStrategyField";
import { useChunkContextChoice, useContextModel } from "./useChunkContext";
import { VectorFormatField } from "./VectorFormatField";
import { VectorStorePicker } from "./VectorStorePicker";

type IndexTarget = "new" | "replace";

const TARGET_HINTS: Record<IndexTarget, string> = {
	new: "Builds a separate index next to the default one. Select it in Experiments to compare it against the others.",
	replace:
		"Re-chunks and re-embeds the default index in place. Every run that uses the default index will use this chunking from now on.",
};

const OTHER_STORE_HINT =
	"The default index lives in the default vector store, so an index in another store is always a new index.";

const UNANSWERING_STORE_HINT =
	"A vector store does not answer and may hold the default index, so this build adds a new index. Make it the default from the Indexes tab.";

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

const parserOf = ({ parser, parser_model }: IndexOptions): ParserChoice => ({
	parser,
	parser_model,
});

const inheritedParserCopy = (knowledgeBase: KnowledgeBaseInfo) => ({
	label: "Knowledge base parse",
	description: `The parse the knowledge base was created with: ${
		knowledgeBase.parser
			? DOCUMENT_PARSER_LABELS[knowledgeBase.parser]
			: "Text layer"
	}.`,
});

const STEP_ICONS = { 1: SplitIcon, 2: DatabaseIcon } as const;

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
	const roleDefaultEmbedding = useRoleDefault("embedding");
	const buildIndex = useBuildIndex();
	const [step, setStep] = useState<IndexBuildStep>(1);
	const hasMovedStep = useRef(false);
	const [chunker, setChunker] = useState<ChunkerName>(CHUNKERS[0].id);
	const [drafts, setDrafts] = useState<ParameterDrafts>({});
	const [target, setTarget] = useState<IndexTarget>("new");
	const [embedding, setEmbedding] = useState<ProviderSelection | null>(null);
	const [chosenOptions, setChosenOptions] = useState<IndexOptions>(
		DEFAULT_INDEX_OPTIONS,
	);
	const [explorerPath, setExplorerPath] = useState<string | null>(null);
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

	const optionCatalog = useIndexOptionCatalog();
	const shownEmbedding = chosenEmbedding ?? roleDefaultEmbedding;
	const { options, notices: optionNotices } = settledOptions(chosenOptions, {
		catalog: optionCatalog.data,
		embeddingModel: shownEmbedding?.model,
		storeType: vectorStore?.infrastructure_type,
		storeName: vectorStore?.display_name,
	});
	const setOptions = (changed: Partial<IndexOptions>) =>
		setChosenOptions({ ...options, ...changed });
	const pageCounts = useParsePageCounts(
		knowledgeBase.id,
		optionCatalog.data,
		options,
	);
	const parser = optionCatalog.data?.parsers.find(
		(candidate) => candidate.parser === options.parser,
	);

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
		{ ...DEFAULT_INDEX_OPTIONS, ...parserOf(options) },
	);
	// The context changes what the search reads, not where the cuts fall, so the explorer ignores it.
	const preview = useDocumentChunking(
		knowledgeBase.id,
		draft.ok ? { ...draft.chunking, chunk_context: "none" } : null,
		chosenEmbedding,
		explorerPath,
		parserOf(options),
	);
	const summary = preview.data?.knowledge_base_summary ?? null;
	const invalidKey = draft.ok ? null : draft.invalidKey;
	const isStarting = buildIndex.isPending;
	const hasDefaultIndex = defaultIndex !== undefined;
	const canReplaceDefault =
		isDefaultStore && defaultIndex?.in_default_vector_store === true;
	const isReplacingDefault = canReplaceDefault && target === "replace";
	const mayHoldDefaultElsewhere =
		unansweringVectorStoresOf(infrastructureConnections.data ?? []).length > 0;
	const isFirstIndexDefault = !hasDefaultIndex && !mayHoldDefaultElsewhere;
	const buildsDefault = isFirstIndexDefault || isReplacingDefault;
	const chunkingStatus = chunkingReadiness(draft);
	const cuttingStatus = firstUnready(
		parserReadiness(
			options,
			parser,
			options.parser ? pageCounts[options.parser] : undefined,
		),
		chunkingStatus,
	);
	const readiness =
		step === 1
			? cuttingStatus
			: firstUnready(
					cuttingStatus,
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
			? indexIdFor(draft.chunking, options)
			: "fix the parameters first";
	const embeddingSizes = embeddingSizesOf(
		optionCatalog.data,
		shownEmbedding?.model,
	);
	const storedDimensions =
		options.embedding_dimensions ?? embeddingSizes?.full_size ?? null;
	const providerTypeOf = (connectionId: string) =>
		providers.status === "ready"
			? (providers.connections.find(
					(connection) => connection.connection_id === connectionId,
				)?.provider_type ?? null)
			: null;
	const chunksToEmbed = summary
		? `${formatInt(summary.chunks)} chunks to embed`
		: draft.ok && draft.chunking.chunker === "semantic"
			? "Counted during the build"
			: "Counting the chunks";

	const goToStep = (nextStep: IndexBuildStep) => {
		if (nextStep === step) return;
		if (nextStep === 2 && !cuttingStatus.ready) return;
		hasMovedStep.current = true;
		setStep(nextStep);
	};
	const focusStepTitle = (heading: HTMLHeadingElement | null) => {
		if (heading && hasMovedStep.current) {
			hasMovedStep.current = false;
			heading.focus();
		}
	};

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (step === 1) {
			goToStep(2);
			return;
		}
		setFailureMessage(null);
		if (!draft.ok || !readiness.ready) return;
		try {
			const submission = await buildIndex.mutateAsync({
				knowledgeBaseId: knowledgeBase.id,
				build: {
					chunking: draft.chunking,
					options,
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

	const StepIcon = STEP_ICONS[step];
	return (
		<form
			className="index-form"
			noValidate
			aria-labelledby="index-build-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<div className="form-step-heading">
						<span className="form-step-number">
							Step {step} of {INDEX_BUILD_STEP_COUNT}
						</span>
						<h2
							className="panel-title"
							id="index-build-title"
							key={step}
							ref={focusStepTitle}
							tabIndex={-1}
						>
							<StepIcon className="title-icon" aria-hidden="true" />
							{INDEX_BUILD_STEP_TITLES[step]}
						</h2>
					</div>
				}
				actions={
					<>
						{step === 1 ? (
							<Button asChild variant="quiet">
								<Link to="/knowledge-bases">Cancel</Link>
							</Button>
						) : (
							<Button type="button" variant="quiet" onClick={() => goToStep(1)}>
								<ArrowLeftIcon size={14} aria-hidden="true" />
								Back
							</Button>
						)}
						{isBlocked && (
							<ReadinessHint id={readinessHintId} readiness={readiness} />
						)}
						{/* Both steps submit, so React can reuse this button without a click turning into a build. */}
						<Button
							type="submit"
							variant="primary"
							disabled={isStarting || !readiness.ready}
							aria-busy={isStarting || undefined}
							aria-describedby={isBlocked ? readinessHintId : undefined}
						>
							{step === 1 ? (
								<>
									Continue
									<ArrowRightIcon size={14} aria-hidden="true" />
								</>
							) : (
								<>
									<HammerIcon size={14} aria-hidden="true" />
									{isStarting ? "Starting build" : "Build index"}
								</>
							)}
						</Button>
					</>
				}
			/>
			<IndexPipelineMap
				step={step}
				stepTwoBlocker={cuttingStatus.ready ? null : cuttingStatus.reason}
				onStep={goToStep}
				stages={{
					split: {
						value: chunkerInfo(chunker).label,
						meta: splitStageMeta(
							options,
							draft.ok
								? describeChunkingSettings({
										...draft.chunking,
										chunk_context: "none",
									}) || "No settings"
								: "Fix the settings first",
						),
					},
					context: {
						value: CHUNK_CONTEXT_COPY[chunkContext.mode].label,
						meta: contextStageMeta(chunkContext.mode, contextCalls),
						callsModel: chunkContext.mode === "contextual",
					},
					embed: {
						value: shownEmbedding?.model ? (
							<ModelName
								model={shownEmbedding.model}
								providerType={providerTypeOf(shownEmbedding.connection_id)}
							/>
						) : (
							"Server default"
						),
						meta: embedStageMeta(options, chunksToEmbed),
					},
					store: {
						value: vectorStore ? (
							<span className="logo-option">
								<BrandLogo
									logo={STORAGE_LOGOS[vectorStore.infrastructure_type]}
								/>
								{vectorStore.display_name}
							</span>
						) : (
							"Default store"
						),
						meta: storeStageMeta(
							options,
							isFirstIndexDefault
								? "The first index, made the default"
								: isReplacingDefault
									? "Replaces the default index"
									: "A new index",
						),
					},
				}}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}

			{step === 1 ? (
				<>
					<DocumentParserField
						parsers={optionCatalog.data?.parsers ?? []}
						value={options}
						pageCounts={pageCounts}
						inherited={inheritedParserCopy(knowledgeBase)}
						hiddenParser={knowledgeBase.parser ? undefined : "text_layer"}
						onChange={setOptions}
					/>
					<div className="index-chunking-layout">
						<ChunkingStrategyFields
							chunker={chunker}
							parameters={parameters}
							parametersFailure={parametersFailureOf(chunkerCatalog.error)}
							onRetryParameters={() => void chunkerCatalog.refetch()}
							drafts={drafts}
							includeBreadcrumb={includeBreadcrumb}
							invalidKey={invalidKey}
							onChunkerChange={(nextChunker) => {
								setChunker(nextChunker);
								setDrafts({});
							}}
							onDraftChange={(key, value) =>
								setDrafts({ ...drafts, [key]: value })
							}
							onIncludeBreadcrumbChange={setIncludeBreadcrumb}
						/>
						<Section
							icon={LayoutGridIcon}
							title={`What it makes of ${formatInt(knowledgeBase.documents)} documents`}
							className="index-chunking-totals"
						>
							{preview.data ? (
								<ChunkingSummary summary={summary} />
							) : preview.isError ? (
								<p className="hint">The totals could not be counted.</p>
							) : (
								<Loader
									size="inline"
									motion="trace"
									label="Counting the chunks"
								/>
							)}
						</Section>
						{holdsSpreadsheet && (
							<TabularStrategyField
								value={tabularStrategy}
								onChange={setChosenTabularStrategy}
							/>
						)}
					</div>
					<Section icon={FolderTreeIcon} title="Chunks of each document">
						<p className="hint chunk-explorer-lead">
							Pick a document to see the chunks it makes with these settings.
							Nothing is embedded or saved.
						</p>
						<ChunkExplorer
							preview={preview}
							chosenPath={explorerPath}
							onChoose={setExplorerPath}
							parserLabel={parser?.label ?? null}
						/>
					</Section>
				</>
			) : (
				<>
					{optionNotices.map((notice) => (
						<Alert key={notice} tone="notice">
							{notice}
						</Alert>
					))}
					<div className="index-build-columns">
						<div className="index-build-choices">
							<ChunkContextField
								choice={chunkContext}
								contextModel={contextModel}
								contextCalls={contextCalls}
							/>
							<fieldset className="form-step">
								<legend className="form-step-title">Embedding</legend>
								<EmbeddingPicker
									providers={providers}
									selection={embedding}
									onSelectionChange={setEmbedding}
								/>
								<EmbeddingDimensionsField
									catalog={optionCatalog.data}
									embeddingModel={shownEmbedding?.model}
									value={options.embedding_dimensions ?? null}
									onChange={(embedding_dimensions) =>
										setOptions({ embedding_dimensions })
									}
								/>
							</fieldset>
							<fieldset className="form-step">
								<legend className="form-step-title">Where it goes</legend>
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
								{!hasDefaultIndex && mayHoldDefaultElsewhere && (
									<p className="hint">{UNANSWERING_STORE_HINT}</p>
								)}
								<VectorStorePicker
									connections={vectorStoreConnections}
									value={vectorStore?.connection_id ?? ""}
									onValueChange={(connectionId) => {
										setChosenVectorStoreId(connectionId);
										const isChoosingDefault = vectorStoreConnections.some(
											(connection) =>
												connection.connection_id === connectionId &&
												connection.active,
										);
										if (!isChoosingDefault) setTarget("new");
									}}
								/>
							</fieldset>
							<VectorFormatField
								catalog={optionCatalog.data}
								storeType={vectorStore?.infrastructure_type ?? null}
								storeName={vectorStore?.display_name ?? null}
								value={options.quantization}
								size={
									summary && storedDimensions
										? { chunks: summary.chunks, dimensions: storedDimensions }
										: null
								}
								onChange={(quantization) => setOptions({ quantization })}
							/>
						</div>
						<Section
							icon={HammerIcon}
							title="What the build does"
							className="index-build-plan"
						>
							<dl className="knowledge-base-facts">
								<dt>Documents</dt>
								<dd className="metric-value">
									{formatInt(knowledgeBase.documents)}
								</dd>
								<dt>Document parser</dt>
								<dd>
									{describeParser(options)}
									{parser &&
										` (${describeParserWork(parser, pageCounts[parser.parser])})`}
								</dd>
								<dt>Chunking</dt>
								<dd>
									{draft.ok ? describeChunking(draft.chunking) : "Not set"}{" "}
									<Button
										type="button"
										variant="text"
										onClick={() => goToStep(1)}
									>
										<PencilIcon size={14} aria-hidden="true" />
										Change
									</Button>
								</dd>
								<dt>Embedding</dt>
								<dd>{embedStageMeta(options, chunksToEmbed)}</dd>
								<dt>Vector format</dt>
								<dd>{VECTOR_FORMAT_LABELS[options.quantization]}</dd>
								<dt>Current default</dt>
								<dd>
									{defaultIndex ? describeIndex(defaultIndex) : "No index yet"}
								</dd>
								<dt>New index id</dt>
								<dd>
									<code className="index-chip">{indexIdPreview}</code>
								</dd>
							</dl>
							<p className="hint">
								Building embeds every chunk, so it takes as long as the first
								ingestion.
								{chunker === "semantic" &&
									" Semantic chunking also embeds every sentence first."}
							</p>
						</Section>
					</div>
				</>
			)}
		</form>
	);
}
