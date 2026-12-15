import { IndexFacts, IndexName } from "@/features/knowledge-bases";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import type {
	StrategyDirectory,
	StrategyName,
	UnavailableStrategies,
} from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import { CompactField } from "@/shared/ui/CompactSetting";
import { InfoIcon, LayoutGridIcon, SlidersIcon } from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { type ContenderDraft, changesIndex } from "../model/contender-draft";
import {
	contenderEmbeddingModel,
	withIndexChoice,
} from "../model/contender-index";
import { useContenderIndexes } from "./useContenderIndexes";

/** The architecture as a select with its full name, the same name every other screen shows. */
export function ArchitectureSelect({
	id,
	strategy,
	directory,
	unavailableStrategies,
	onStrategyChange,
}: {
	id: string;
	strategy: StrategyName;
	directory: StrategyDirectory;
	unavailableStrategies: UnavailableStrategies;
	onStrategyChange: (strategy: StrategyName) => void;
}) {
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
						const unavailable = unavailableStrategies.get(option.strategy);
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
		</CompactField>
	);
}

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
					: undefined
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
							disabled={choice.embedding === undefined}
							description={
								choice.embedding === undefined ? (
									<span className="menu-item-reason">
										<InfoIcon aria-hidden="true" />
										No connection serves this embedding model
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
