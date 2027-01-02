import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type SyntheticEvent, useId, useRef, useState } from "react";
import {
	infrastructureConnectionsQueryOptions,
	STORAGE_LOGOS,
	unansweringVectorStoresOf,
	vectorStoreConnectionsOf,
} from "@/features/infrastructure";
import { CodingAgentMark, CodingAgentOption } from "@/features/mcp";
import {
	ModelName,
	PlanUsageNotice,
	type ProviderSelection,
	useProviders,
	useRoleDefault,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { useViewStart } from "@/shared/hooks/useViewStart";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	CpuIcon,
	FolderTreeIcon,
	HammerIcon,
	LayersIcon,
	LayoutGridIcon,
	PencilIcon,
	PlusIcon,
	ReplaceIcon,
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
	useKnowledgeBaseFiles,
} from "../api/knowledge-base-queries";
import { chunkContextReadiness } from "../model/chunk-context";
import {
	CHUNKERS,
	chunkerInfo,
	chunkerRecommendationOf,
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
import { pathsWithoutTextOf } from "../model/document-parsers";
import {
	cuttingSummary,
	describeEmbeddingWork,
	INDEX_BUILD_STEP_TITLES,
	type IndexBuildMode,
	type IndexBuildStep,
	indexAgentPrompt,
} from "../model/index-build-steps";
import {
	DEFAULT_INDEX_OPTIONS,
	DOCUMENT_PARSER_LABELS,
	describeParser,
	type IndexOptions,
	type ParserChoice,
	settledOptions,
	VECTOR_FORMAT_LABELS,
} from "../model/index-options";
import { displayNameOf } from "../model/knowledge-base-details";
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
import {
	ChunkingStrategyFields,
	parametersFailureOf,
} from "./ChunkingStrategyFields";
import { ChunkTotals } from "./ChunkTotals";
import { DocumentParserField } from "./DocumentParserField";
import { EmbeddingPicker } from "./EmbeddingPicker";
import { IndexStepTabs } from "./IndexStepTabs";
import { PickCard } from "./PickCard";
import { ReadinessHint } from "./ReadinessHint";
import { SmallerIndexField } from "./SmallerIndexField";
import { TabularStrategyField } from "./TabularStrategyField";
import { useChunkContextChoice, useContextSelection } from "./useChunkContext";
import { VectorStorePicker } from "./VectorStorePicker";

type IndexTarget = "new" | "replace";

const OTHER_STORE_HINT =
	"The default index lives in the default vector store, so an index in another store is always a new index.";

const UNANSWERING_STORE_HINT =
	"A vector store does not answer and may hold the default index, so this build adds a new index. Make it the default from the Indexes tab.";

const DEFAULT_IN_OTHER_STORE_HINT =
	"The default index lives in another vector store, so this build adds a new index. Make it the default from the Indexes tab.";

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
	parser: knowledgeBase.parser ?? "text_layer",
});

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

const HOW_TO_BUILD_TITLE = "How to build it";

export function IndexBuildForm({
	knowledgeBase,
	defaultIndex,
	onStarted,
}: IndexBuildFormProps) {
	const providers = useProviders();
	const roleDefaultEmbedding = useRoleDefault("embedding");
	const buildIndex = useBuildIndex();
	const [buildMode, setBuildMode] = useState<IndexBuildMode>("coding_agent");
	const usesCodingAgent = buildMode === "coding_agent";
	const agentPrompt = indexAgentPrompt(displayNameOf(knowledgeBase));
	const [step, setStep] = useState<IndexBuildStep>(1);
	const hasMovedStep = useRef(false);
	const recommendation = chunkerRecommendationOf(knowledgeBase.origin);
	const [chunker, setChunker] = useState<ChunkerName>(
		recommendation?.chunker ?? CHUNKERS[0].id,
	);
	const [drafts, setDrafts] = useState<ParameterDrafts>({});
	const [target, setTarget] = useState<IndexTarget>("new");
	const [embedding, setEmbedding] = useState<ProviderSelection | null>(null);
	const [chosenOptions, setChosenOptions] = useState<IndexOptions>(
		DEFAULT_INDEX_OPTIONS,
	);
	const [explorerPath, setExplorerPath] = useState<string | null>(null);
	const [isSmaller, setIsSmaller] = useState(false);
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

	const files = useKnowledgeBaseFiles(knowledgeBase.id);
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
	const contextSelection = useContextSelection();
	const contextModel = contextSelection?.model ?? null;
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
	const writesContexts =
		chunkContext.mode === "contextual" &&
		!(contextCalls.status === "counted" && contextCalls.calls === 0);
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
	useViewStart(`${buildMode}-${step}`);
	const focusStepTitle = (heading: HTMLHeadingElement | null) => {
		if (heading && hasMovedStep.current) {
			hasMovedStep.current = false;
			heading.focus({ preventScroll: true });
		}
	};

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (usesCodingAgent) return;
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

	return (
		<form
			className="index-form index-builder"
			noValidate
			aria-labelledby="index-build-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					usesCodingAgent ? (
						<span className="panel-title">
							<CodingAgentMark className="title-icon" />
							{HOW_TO_BUILD_TITLE}
						</span>
					) : (
						<IndexStepTabs
							step={step}
							stepTwoBlocker={cuttingStatus.ready ? null : cuttingStatus.reason}
							onStep={goToStep}
							summaries={{
								1: cuttingSummary(
									chunkerInfo(chunker).label,
									draft.ok
										? describeChunkingSettings({
												...draft.chunking,
												chunk_context: "none",
											})
										: "Fix the settings first",
									options,
								),
								2: (
									<>
										{shownEmbedding?.model ? (
											<ModelName
												model={shownEmbedding.model}
												providerType={providerTypeOf(
													shownEmbedding.connection_id,
												)}
											/>
										) : (
											"Server default"
										)}
										{vectorStore && (
											<span className="logo-option">
												<BrandLogo
													logo={STORAGE_LOGOS[vectorStore.infrastructure_type]}
												/>
												{vectorStore.display_name}
											</span>
										)}
									</>
								),
							}}
						/>
					)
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
						{!usesCodingAgent && (
							/* Both steps submit, so React can reuse this button without a click turning into a build. */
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
						)}
					</>
				}
			/>
			<h2
				className="sr-only"
				id="index-build-title"
				key={step}
				ref={focusStepTitle}
				tabIndex={-1}
			>
				{usesCodingAgent ? HOW_TO_BUILD_TITLE : INDEX_BUILD_STEP_TITLES[step]}
			</h2>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<fieldset className="choice-grid">
				<legend className="sr-only">{HOW_TO_BUILD_TITLE}</legend>
				<CodingAgentOption
					name="index-build-mode"
					value="coding_agent"
					checked={usesCodingAgent}
					summary="Your agent previews the chunks, asks you the chunking, the embedding model and the vector store, then builds the index through MCP."
					prompt={agentPrompt}
					onChoose={() => setBuildMode("coding_agent")}
				/>
				<ChoiceCard
					name="index-build-mode"
					value="here"
					checked={!usesCodingAgent}
					icon={<HammerIcon size={16} aria-hidden="true" />}
					title="Build it here"
					summary="Two steps on this screen: cut the documents and see the chunks, then embed and store them."
					facts={["Chunk explorer", "Every option"]}
					onChoose={() => setBuildMode("here")}
				/>
			</fieldset>

			{usesCodingAgent ? null : step === 1 ? (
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
							recommendedChunker={recommendation?.chunker}
							recommendationLabel={recommendation?.label}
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
								<ChunkTotals summary={summary} />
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
					<Section icon={FolderTreeIcon} title="Chunk explorer">
						<p className="hint chunk-explorer-lead">
							Open a document to see its real chunks with these settings.
							Nothing is embedded or saved.
						</p>
						<ChunkExplorer
							preview={preview}
							chosenPath={explorerPath}
							onChoose={setExplorerPath}
							parserLabel={parser?.label ?? null}
							pathsWithoutText={pathsWithoutTextOf(files.data ?? [])}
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
					<PlanUsageNotice
						selections={[
							embedding ?? roleDefaultEmbedding,
							writesContexts ? contextSelection : null,
						]}
					/>
					<div className="index-build-columns">
						<div className="index-build-choices">
							<ChunkContextField
								choice={chunkContext}
								contextCalls={contextCalls}
								contextSelection={contextSelection}
							/>
							<fieldset className="form-step">
								<legend className="form-step-title">
									<CpuIcon aria-hidden="true" />
									Embedding model
								</legend>
								<EmbeddingPicker
									providers={providers}
									selection={embedding}
									onSelectionChange={setEmbedding}
								/>
							</fieldset>
							<VectorStorePicker
								connections={vectorStoreConnections}
								catalog={optionCatalog.data}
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
							{hasDefaultIndex && (
								<fieldset className="form-step">
									<legend className="form-step-title">
										<LayersIcon aria-hidden="true" />
										Index
									</legend>
									<div className="pick-grid">
										<PickCard
											name="index_target"
											value="new"
											checked={!isReplacingDefault}
											mark={<PlusIcon size={16} aria-hidden="true" />}
											title="Add as a new index"
											summary="Built beside the others, to compare them in Experiments."
											onChoose={() => setTarget("new")}
										/>
										<PickCard
											name="index_target"
											value="replace"
											checked={isReplacingDefault}
											disabled={!canReplaceDefault}
											mark={<ReplaceIcon size={16} aria-hidden="true" />}
											title="Replace the default index"
											summary={
												canReplaceDefault
													? "Every run on the default index uses this chunking after the build."
													: isDefaultStore
														? DEFAULT_IN_OTHER_STORE_HINT
														: OTHER_STORE_HINT
											}
											onChoose={() => setTarget("replace")}
										/>
									</div>
								</fieldset>
							)}
							{!hasDefaultIndex && mayHoldDefaultElsewhere && (
								<p className="hint">{UNANSWERING_STORE_HINT}</p>
							)}
							<SmallerIndexField
								catalog={optionCatalog.data}
								embeddingModel={shownEmbedding?.model}
								storeType={vectorStore?.infrastructure_type ?? null}
								storeName={vectorStore?.display_name ?? null}
								options={options}
								chunks={summary?.chunks ?? null}
								isOn={isSmaller}
								onToggle={setIsSmaller}
								onChange={setOptions}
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
								<dd>{describeEmbeddingWork(options, chunksToEmbed)}</dd>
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
