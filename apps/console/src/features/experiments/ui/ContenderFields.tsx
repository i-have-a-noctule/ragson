import { Link } from "@tanstack/react-router";
import {
	entityGraphSearchOf,
	IndexFacts,
	IndexName,
	indexLabelText,
} from "@/features/knowledge-bases";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import type {
	StrategyDirectory,
	StrategyName,
	UnavailableStrategies,
} from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import { CompactField } from "@/shared/ui/CompactSetting";
import {
	ArrowRightIcon,
	InfoIcon,
	LayoutGridIcon,
	SlidersIcon,
} from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { type ContenderDraft, changesIndex } from "../model/contender-draft";
import {
	type ContenderIndexChoice,
	contenderEmbeddingModel,
	withIndexChoice,
} from "../model/contender-index";
import {
	ENTITY_GRAPH_STRATEGY,
	entityGraphProblem,
} from "../model/entity-graph-choice";
import { useContenderIndexes } from "./useContenderIndexes";

/** The architecture as a select with its full name, the same name every other screen shows. */
export function ArchitectureSelect({
	id,
	strategy,
	directory,
	unavailableStrategies,
	currentIndex,
	otherGraphIndexes,
	knowledgeBaseId,
	onStrategyChange,
}: {
	id: string;
	strategy: StrategyName;
	directory: StrategyDirectory;
	unavailableStrategies: UnavailableStrategies;
	/** The index of this contender: only its own graph can serve the Entity graph architecture. */
	currentIndex: ContenderIndexChoice | null;
	otherGraphIndexes: readonly ContenderIndexChoice[];
	knowledgeBaseId: string | null;
	onStrategyChange: (strategy: StrategyName) => void;
}) {
	const graphProblem = entityGraphProblem(ENTITY_GRAPH_STRATEGY, currentIndex);
	const needsGraph =
		currentIndex !== null &&
		graphProblem !== null &&
		directory.has(ENTITY_GRAPH_STRATEGY) &&
		!unavailableStrategies.has(ENTITY_GRAPH_STRATEGY);
	return (
		<CompactField
			id={id}
			label="Architecture"
			icon={SlidersIcon}
			guidance="The pipeline this contender runs. A new architecture starts again from its saved settings."
			isChanged={false}
		>
			<Select
				value={strategy}
				onValueChange={(next) => {
					const option = [...directory.values()].find(
						(candidate) => candidate.strategy === next,
					);
					if (option) onStrategyChange(option.strategy);
				}}
			>
				<SelectTrigger id={id} className="contender-select">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{[...directory.values()].map((option) => {
						const unavailable =
							unavailableStrategies.get(option.strategy) ??
							entityGraphProblem(option.strategy, currentIndex);
						return (
							<SelectItem
								key={option.strategy}
								value={option.strategy}
								disabled={Boolean(unavailable)}
								description={
									unavailable && (
										<span className="menu-item-reason">
											<InfoIcon aria-hidden="true" />
											{unavailable}
										</span>
									)
								}
							>
								{option.label}
							</SelectItem>
						);
					})}
				</SelectContent>
			</Select>
			{needsGraph && knowledgeBaseId && (
				<EntityGraphHint
					problem={graphProblem}
					index={currentIndex}
					otherGraphIndexes={otherGraphIndexes}
					knowledgeBaseId={knowledgeBaseId}
				/>
			)}
		</CompactField>
	);
}

/** Why Entity graph is off for this contender, with the way to turn it on. */
function EntityGraphHint({
	problem,
	index,
	otherGraphIndexes,
	knowledgeBaseId,
}: {
	problem: string;
	index: ContenderIndexChoice;
	otherGraphIndexes: readonly ContenderIndexChoice[];
	knowledgeBaseId: string;
}) {
	const [other] = otherGraphIndexes;
	return (
		<p className="hint">
			{problem}, so Entity graph is off.{" "}
			{other &&
				`${indexLabelText(other.indexId, other.chunking, other.options)} has one. `}
			<Link
				to="/knowledge-bases/entity-graph"
				search={entityGraphSearchOf({
					knowledge_base_id: knowledgeBaseId,
					index_id: index.indexId,
					embedding_model: index.embeddingModel,
					vector_store_connection_id: index.vectorStoreConnectionId,
				})}
			>
				Open its entity graph
				<ArrowRightIcon size={12} aria-hidden="true" />
			</Link>
		</p>
	);
}

/** Why this contender can not search an index; null when it can. */
const indexProblem = (
	contender: ContenderDraft,
	choice: ContenderIndexChoice,
): string | null =>
	choice.embedding === undefined
		? "No connection serves this embedding model"
		: entityGraphProblem(contender.strategy, choice);

export function IndexControl({
	contender,
	knowledgeBaseId,
	sharedEmbedding,
	providers,
	onChange,
}: {
	contender: ContenderDraft;
	knowledgeBaseId: string | null;
	sharedEmbedding: ProviderSelection | null;
	providers: ProvidersState;
	onChange: (contender: ContenderDraft) => void;
}) {
	const { choices, isLoaded, indexValueOf } = useContenderIndexes(
		knowledgeBaseId,
		sharedEmbedding,
		providers,
	);
	const embeddingModel = contenderEmbeddingModel(contender, sharedEmbedding);
	const value = indexValueOf(contender);
	const isKnown = choices.some((choice) => choice.value === value);
	const current = choices.find((choice) => choice.value === value) ?? null;
	const graphProblem =
		current && entityGraphProblem(contender.strategy, current);
	const id = `${contender.contenderId}-index`;
	return (
		<CompactField
			id={id}
			label="Index"
			icon={LayoutGridIcon}
			guidance="The chunking and index this contender searches. Each index belongs to the embedding model it was built with, so the contender searches with that model."
			isChanged={changesIndex(contender)}
			error={
				isLoaded && !isKnown
					? "No ready index with this name for this embedding model and vector store."
					: (graphProblem ?? undefined)
			}
		>
			<Select
				value={value}
				onValueChange={(next) => {
					const choice = choices.find((candidate) => candidate.value === next);
					if (choice) onChange(withIndexChoice(contender, choice));
				}}
				disabled={!knowledgeBaseId || choices.length === 0}
			>
				<SelectTrigger id={id} className="contender-select">
					<SelectValue placeholder="No ready index" />
				</SelectTrigger>
				<SelectContent>
					{!isKnown && (
						<SelectItem
							value={value}
							disabled
							description={[
								embeddingModel ?? "Server default",
								contender.vectorStore?.name ?? "default vector store",
							].join(" · ")}
						>
							<IndexName indexId={contender.indexId} />
						</SelectItem>
					)}
					{choices.map((choice) => (
						<SelectItem
							key={choice.value}
							value={choice.value}
							disabled={indexProblem(contender, choice) !== null}
							description={
								indexProblem(contender, choice) !== null ? (
									<span className="menu-item-reason">
										<InfoIcon aria-hidden="true" />
										{indexProblem(contender, choice)}
									</span>
								) : (
									<IndexFacts
										embeddingModel={choice.embeddingModel}
										embeddingProviderType={choice.embeddingProviderType}
										vectorStoreName={choice.vectorStoreName}
										vectorStoreType={choice.vectorStoreType}
										embeddingDimensions={choice.embeddingDimensions}
										quantization={choice.options.quantization}
										extra={`${formatInt(choice.chunks)} chunks`}
									/>
								)
							}
						>
							<IndexName
								indexId={choice.indexId}
								chunking={choice.chunking}
								options={choice.options}
							/>
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</CompactField>
	);
}
