import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { infrastructureDefaultsQueryOptions } from "@/features/infrastructure";
import { CodingAgentOption } from "@/features/mcp";
import {
	PlanUsageNotice,
	type ProviderSelection,
	useRoleDefault,
	useSubscriptions,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { PERCENT_MAX, progressPercent } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import {
	ArrowRightIcon,
	CheckIcon,
	CoinsIcon,
	CpuIcon,
	FlaskIcon,
	HammerIcon,
	LayoutGridIcon,
	NetworkIcon,
	PlayIcon,
	TagsIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { Section } from "@/shared/ui/Section";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { StepBar } from "@/shared/ui/StepBar";
import {
	useBuildEntityGraph,
	useDeleteEntityGraph,
} from "../api/entity-graph-mutations";
import { entityGraphQueryOptions } from "../api/entity-graph-queries";
import {
	indexesOfEveryEmbeddingModelQueryOptions,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import {
	chunksToExtract,
	describeExtractionCalls,
	describeExtractors,
	type EntityGraphExtractor,
	type EntityGraphInfo,
	type EntityGraphSearch,
	entityGraphBuildProblem,
} from "../model/entity-graph";
import { entityGraphPrompt } from "../model/entity-graph-prompt";
import { indexLabelText } from "../model/index-label";
import { displayNameOf } from "../model/knowledge-base-details";
import { knowledgeBaseProgressCaption } from "../model/progress-steps";
import { EntityGraphStatusPill } from "./EntityGraphStatus";
import { INDEX_LOOPS } from "./index-loops";

/** The entity graph of one index: who finds its facts, what that costs, and the build. */
export function EntityGraphPage({ index }: { index: EntityGraphSearch }) {
	const knowledgeBases = useKnowledgeBases();
	const indexes = useQuery(
		indexesOfEveryEmbeddingModelQueryOptions(index.knowledgeBaseId),
	);
	const graph = useQuery(entityGraphQueryOptions(index));
	const knowledgeBase = knowledgeBases.data?.find(
		(each) => each.id === index.knowledgeBaseId,
	);
	const stored = indexes.data?.find(
		(each) =>
			each.index_id === index.indexId &&
			(index.embeddingModel === undefined ||
				each.embedding_model === index.embeddingModel) &&
			(index.vectorStoreConnectionId === undefined ||
				each.vector_store_connection_id === index.vectorStoreConnectionId),
	);
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="entity-graph-page-title">
				<BackLink
					to="/knowledge-bases/$knowledgeBaseId"
					params={{ knowledgeBaseId: index.knowledgeBaseId }}
					search={{ tab: "indexes" }}
					label={
						knowledgeBase ? displayNameOf(knowledgeBase) : index.knowledgeBaseId
					}
				/>
				<PageHeader
					icon={NetworkIcon}
					title={`Entity graph of ${indexLabelText(index.indexId, stored?.chunking, stored?.options)}`}
					titleId="entity-graph-page-title"
					description="The names and the facts of the documents, connected. The Entity graph architecture starts at the facts of a question and walks to the passages that they connect."
				/>
			</section>
			{graph.isError && (
				<Alert>
					{messageOf(graph.error, "Could not load the entity graph.")}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void graph.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{graph.isPending && (
				<Loader size="page" motion="fill" label="Loading the entity graph" />
			)}
			{graph.data && (
				<>
					<EntityGraphFigures graph={graph.data} />
					<EntityGraphBody index={index} graph={graph.data} />
				</>
			)}
		</div>
	);
}

function EntityGraphFigures({ graph }: { graph: EntityGraphInfo }) {
	const holdsGraph = graph.facts > 0;
	return (
		<StatTiles label="Entity graph totals">
			<StatTile
				icon={LayoutGridIcon}
				label="Chunks"
				value={formatInt(graph.chunks_total)}
			/>
			<StatTile
				icon={CheckIcon}
				label="With facts"
				value={formatInt(graph.chunks_extracted)}
			/>
			{holdsGraph ? (
				<>
					<StatTile
						icon={TagsIcon}
						label="Names"
						value={formatInt(graph.entities)}
					/>
					<StatTile
						icon={NetworkIcon}
						label="Facts"
						value={formatInt(graph.facts)}
					/>
				</>
			) : (
				<StatTile
					icon={PlayIcon}
					label="To extract"
					value={formatInt(chunksToExtract(graph))}
				/>
			)}
		</StatTiles>
	);
}

function EntityGraphBody({
	index,
	graph,
}: {
	index: EntityGraphSearch;
	graph: EntityGraphInfo;
}) {
	switch (graph.status) {
		case "building":
			return (
				<Section icon={HammerIcon} title="Building the entity graph">
					<ProgressBar
						motion="fill"
						percent={progressPercent(graph.progress)}
						label="Entity graph build progress"
						caption={knowledgeBaseProgressCaption(graph.progress)}
					/>
				</Section>
			);
		case "ready":
			return <ReadyEntityGraph index={index} graph={graph} />;
		default:
			return <EntityGraphBuildForm index={index} graph={graph} />;
	}
}

function ReadyEntityGraph({
	index,
	graph,
}: {
	index: EntityGraphSearch;
	graph: EntityGraphInfo;
}) {
	const deleteGraph = useDeleteEntityGraph(index);
	return (
		<Section
			icon={NetworkIcon}
			title={<LoopLabel loop={INDEX_LOOPS.entityGraph}>Entity graph</LoopLabel>}
			aside={<EntityGraphStatusPill status="ready" />}
		>
			<p className="hint">
				A contender on this index can use the Entity graph architecture. The
				facts come from {describeExtractors(graph.extractors)}.
			</p>
			{deleteGraph.isError && (
				<Alert>
					{messageOf(deleteGraph.error, "The graph could not be deleted.")}
				</Alert>
			)}
			<div className="run-actions">
				<ConfirmButton
					tone="danger"
					labelIcon={TrashIcon}
					label="Delete entity graph"
					confirmLabel="Delete for good"
					confirmNote="The facts stay saved, so a new build makes no paid extraction call."
					onConfirm={async () => {
						await deleteGraph.mutateAsync().catch(() => undefined);
					}}
				/>
				<Button asChild variant="secondary">
					<Link
						to="/experiments/new"
						search={{
							knowledgeBaseId: index.knowledgeBaseId,
						}}
					>
						<FlaskIcon size={14} aria-hidden="true" />
						New experiment
					</Link>
				</Button>
			</div>
		</Section>
	);
}

function useExtractionSelection(): ProviderSelection | null {
	const ownDefault = useRoleDefault("entity_extraction_llm");
	const languageModel = useRoleDefault("llm");
	return ownDefault ?? languageModel;
}

function EntityGraphBuildForm({
	index,
	graph,
}: {
	index: EntityGraphSearch;
	graph: EntityGraphInfo;
}) {
	// The agent comes first: the screen never chooses the paid way alone.
	const [extractor, setExtractor] = useState<EntityGraphExtractor>("agent");
	const extractionSelection = useExtractionSelection();
	const extractionModel = extractionSelection?.model ?? null;
	const [subscription] = useSubscriptions([extractionSelection]);
	const storeDefaults = useQuery(infrastructureDefaultsQueryOptions());
	const build = useBuildEntityGraph(index);
	const lacksGraphStore =
		storeDefaults.isSuccess && !storeDefaults.data.active.graph_store;
	const problem = entityGraphBuildProblem(extractor, graph, {
		hasGraphStore: !lacksGraphStore,
		extractionModel,
	});
	return (
		<>
			<StepBar
				heading={
					<div>
						<h2 className="block-title">
							<LoopLabel loop={INDEX_LOOPS.entityGraph}>
								Find the facts
							</LoopLabel>
						</h2>
						<p className="hint">
							{problem ??
								`Ready to build. It embeds every name and every fact${index.embeddingModel ? ` with ${index.embeddingModel}` : ""}.`}
						</p>
					</div>
				}
				actions={
					<>
						<Button asChild variant="quiet">
							<Link
								to="/knowledge-bases/$knowledgeBaseId"
								params={{ knowledgeBaseId: index.knowledgeBaseId }}
								search={{ tab: "indexes" }}
							>
								Cancel
							</Link>
						</Button>
						<Button
							type="button"
							variant="primary"
							disabled={problem !== null || build.isPending}
							aria-busy={build.isPending || undefined}
							onClick={() => build.mutate(extractor)}
						>
							<HammerIcon size={16} aria-hidden="true" />
							{build.isPending ? "Starting" : "Build entity graph"}
						</Button>
					</>
				}
			/>
			{lacksGraphStore && (
				<Alert tone="notice">
					An entity graph lives in a graph store, and none is active.
					<Button asChild variant="text">
						<Link
							to="/infrastructure/stores/$kind"
							params={{ kind: "graph_store" }}
						>
							Choose a graph store
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				</Alert>
			)}
			{graph.status === "out_of_date" && (
				<Alert tone="notice" announces={false}>
					The index changed after this graph was built. Only the changed chunks
					need new facts.
				</Alert>
			)}
			{graph.error && <Alert announces={false}>{graph.error}</Alert>}
			{build.isError && (
				<Alert>{messageOf(build.error, "The build could not start.")}</Alert>
			)}
			{extractor === "model" && graph.model_calls !== 0 && (
				<PlanUsageNotice selections={[extractionSelection]} />
			)}
			<fieldset className="form-step">
				<legend className="sr-only">Who finds the facts</legend>
				<div className="choice-grid">
					<CodingAgentOption
						name="extractor"
						value="agent"
						checked={extractor === "agent"}
						summary="Your agent reads the chunks through MCP and saves the facts in batches. It can stop at any batch and continue later."
						prompt={entityGraphPrompt(index)}
						copyVariant="secondary"
						facts={["No API price for the extraction", "Your own subscription"]}
						onChoose={() => setExtractor("agent")}
					>
						<ExtractionProgress graph={graph} />
					</CodingAgentOption>
					<ChoiceCard
						name="extractor"
						value="model"
						checked={extractor === "model"}
						icon={<CpuIcon size={16} aria-hidden="true" />}
						title="With an API model"
						summary="The server reads each chunk that has no facts: one call names the entities, and one writes the facts."
						facts={[
							subscription
								? `Uses your ${subscription.name}`
								: "Paid by the call",
							"Runs alone",
						]}
						onChoose={() => setExtractor("model")}
					>
						{extractor === "model" && (
							<ModelExtraction
								graph={graph}
								extractionModel={extractionModel}
							/>
						)}
					</ChoiceCard>
				</div>
			</fieldset>
		</>
	);
}

function ExtractionProgress({ graph }: { graph: EntityGraphInfo }) {
	return (
		<ProgressBar
			percent={
				graph.chunks_total === 0
					? 0
					: (graph.chunks_extracted / graph.chunks_total) * PERCENT_MAX
			}
			label="Chunks with facts"
			caption={`${formatInt(graph.chunks_extracted)} of ${formatInt(graph.chunks_total)} chunks have their facts`}
		/>
	);
}

function ModelExtraction({
	graph,
	extractionModel,
}: {
	graph: EntityGraphInfo;
	extractionModel: string | null;
}) {
	return (
		<div className="chunk-context-cost" aria-live="polite">
			<p className="chunk-context-note">
				<CpuIcon size={14} aria-hidden="true" />
				<span>
					{extractionModel ? (
						<>
							Model: <code>{extractionModel}</code>,{" "}
						</>
					) : (
						"No model yet, "
					)}
					<Link to="/providers">
						from Models
						<ArrowRightIcon size={12} aria-hidden="true" />
					</Link>
				</span>
			</p>
			<p className="chunk-context-note">
				<CoinsIcon size={14} aria-hidden="true" />
				<span>{describeExtractionCalls(graph)}</span>
			</p>
		</div>
	);
}
