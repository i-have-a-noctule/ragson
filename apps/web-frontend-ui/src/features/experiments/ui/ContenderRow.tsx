import { useQuery } from "@tanstack/react-query";
import { Copy, Cpu, Info, LayoutGrid, RotateCcw, X } from "lucide-react";
import {
	DEFAULT_INDEX_ID,
	indexesOfEveryEmbeddingModelQueryOptions,
} from "@/features/knowledge-bases";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import {
	type EnrichmentTechnique,
	type EnrichmentTechniqueCatalog,
	type StrategyDirectory,
	type StrategyName,
	type StrategyParameterCatalog,
	strategyLabelOf,
	type UnavailableStrategies,
} from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import { CompactField } from "@/shared/ui/CompactSetting";
import { IconButton } from "@/shared/ui/IconButton";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	type ContenderDraft,
	type ContenderSetting,
	changedSettingCount,
	contenderName,
	contenderParameterErrors,
	parameterValueOf,
	withDefaults,
	withParameter,
} from "../model/contender-draft";
import {
	contenderEmbeddingModel,
	contenderIndexChoices,
	indexChoiceValue,
	withIndexChoice,
} from "../model/contender-index";
import { contenderColumns } from "../model/contender-pipeline";
import { ContenderModelPicker } from "./ContenderModelPicker";
import { ParameterSettingControl } from "./ParameterSettingControl";
import { QueryEnrichmentControl } from "./QueryEnrichmentControl";

interface ContenderRowProps {
	position: number;
	contender: ContenderDraft;
	catalog: StrategyParameterCatalog | undefined;
	directory: StrategyDirectory;
	unavailableStrategies: UnavailableStrategies;
	knowledgeBaseId: string | null;
	sharedEmbedding: ProviderSelection | null;
	sharedLanguageModel: string | null;
	sharedEnrichmentModel: string | null;
	enrichmentCatalog: readonly EnrichmentTechniqueCatalog[];
	providers: ProvidersState;
	canRemove: boolean;
	onChange: (contender: ContenderDraft) => void;
	onStrategyChange: (strategy: StrategyName) => void;
	onDuplicate: () => void;
	onRemove: () => void;
	onExplainEnrichment: (technique: EnrichmentTechnique) => void;
}

function ArchitectureSwitch({
	position,
	strategy,
	directory,
	unavailableStrategies,
	onStrategyChange,
}: {
	position: number;
	strategy: StrategyName;
	directory: StrategyDirectory;
	unavailableStrategies: UnavailableStrategies;
	onStrategyChange: (strategy: StrategyName) => void;
}) {
	return (
		<fieldset className="contender-architectures">
			<legend className="sr-only">Architecture of contender {position}</legend>
			{[...directory.values()].map((option) => {
				const unavailable = unavailableStrategies.get(option.strategy);
				return (
					<button
						key={option.strategy}
						type="button"
						className="contender-architecture"
						aria-pressed={option.strategy === strategy}
						disabled={Boolean(unavailable)}
						title={unavailable ?? option.label}
						onClick={() => onStrategyChange(option.strategy)}
					>
						{option.short_label}
					</button>
				);
			})}
		</fieldset>
	);
}

function IndexControl({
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
	const indexes = useQuery({
		...indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId ?? ""),
		enabled: Boolean(knowledgeBaseId),
	});
	const choices = contenderIndexChoices(
		indexes.data ?? [],
		sharedEmbedding,
		providers.status === "ready" ? providers.connections : [],
	);
	const embeddingModel = contenderEmbeddingModel(contender, sharedEmbedding);
	const value = indexChoiceValue(contender.indexId, embeddingModel ?? "");
	const isKnown = choices.some((choice) => choice.value === value);
	const id = `${contender.contenderId}-index`;
	return (
		<CompactField
			id={id}
			label="Index"
			icon={LayoutGrid}
			guidance="The chunking and index this contender searches. Each index belongs to the embedding model it was built with, so the contender searches with that model."
			isChanged={
				contender.indexId !== DEFAULT_INDEX_ID ||
				contender.embeddingModel !== null
			}
			error={
				indexes.isSuccess && !isKnown
					? "No ready index with this name for this embedding model."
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
						<SelectItem value={value} disabled>
							{contender.indexId} · {embeddingModel ?? "Server default"}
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
										<Info aria-hidden="true" />
										No connection serves this embedding model
									</span>
								) : (
									`${formatInt(choice.chunks)} chunks`
								)
							}
						>
							{choice.indexId} · {choice.embeddingModel}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</CompactField>
	);
}

/**
 * One contender: its architecture, then its pipeline drawn stage by stage, with every setting
 * under the stage it tunes and ready to edit. The pipeline is the row's data canvas.
 */
export function ContenderRow({
	position,
	contender,
	catalog,
	directory,
	unavailableStrategies,
	knowledgeBaseId,
	sharedEmbedding,
	sharedLanguageModel,
	sharedEnrichmentModel,
	enrichmentCatalog,
	providers,
	canRemove,
	onChange,
	onStrategyChange,
	onDuplicate,
	onRemove,
	onExplainEnrichment,
}: ContenderRowProps) {
	const number = position + 1;
	const changedCount = changedSettingCount(contender);
	const errors = contenderParameterErrors(contender, catalog);
	const supportedTechniques = enrichmentCatalog.filter((entry) =>
		(catalog?.enrichment_techniques ?? []).includes(entry.technique),
	);
	const setting = (kind: ContenderSetting) => {
		if (kind === "queryEnrichment")
			return (
				<QueryEnrichmentControl
					key={kind}
					position={number}
					contender={contender}
					techniques={supportedTechniques}
					providers={providers}
					sharedEnrichmentModel={sharedEnrichmentModel}
					onChange={onChange}
					onExplain={onExplainEnrichment}
				/>
			);
		if (kind === "index")
			return (
				<IndexControl
					key={kind}
					contender={contender}
					knowledgeBaseId={knowledgeBaseId}
					sharedEmbedding={sharedEmbedding}
					providers={providers}
					onChange={onChange}
				/>
			);
		return (
			<CompactField
				key={kind}
				id={`${contender.contenderId}-${kind}`}
				label="Language model"
				icon={Cpu}
				guidance="The LLM for this contender's model calls. Shared uses the model chosen for the experiment."
				isChanged={contender.languageModel !== null}
			>
				<ContenderModelPicker
					id={`${contender.contenderId}-${kind}`}
					capability="llm"
					providers={providers}
					selection={contender.languageModel}
					sharedModel={sharedLanguageModel}
					onSelectionChange={(languageModel) =>
						onChange({ ...contender, languageModel })
					}
				/>
			</CompactField>
		);
	};
	return (
		<li
			className="contender-row"
			aria-label={`Contender ${number}: ${contenderName(contender, catalog)}`}
		>
			<div className="contender-head">
				<span className="contender-number">{number}</span>
				<ArchitectureSwitch
					position={number}
					strategy={contender.strategy}
					directory={directory}
					unavailableStrategies={unavailableStrategies}
					onStrategyChange={onStrategyChange}
				/>
				<span className="contender-name">
					{contenderName(contender, catalog)}
				</span>
				{position === 0 && <span className="tag">baseline</span>}
				{changedCount > 0 && (
					<span className="tag tag-changed">{changedCount} changed</span>
				)}
				<span className="contender-actions">
					<IconButton
						icon={RotateCcw}
						label="Restore the defaults"
						disabled={changedCount === 0}
						onClick={() => onChange(withDefaults(contender))}
					/>
					<IconButton icon={Copy} label="Duplicate" onClick={onDuplicate} />
					<IconButton
						icon={X}
						label="Remove contender"
						disabled={!canRemove}
						onClick={onRemove}
					/>
				</span>
			</div>
			<fieldset className="contender-pipeline scroll-visible">
				<legend className="sr-only">
					{strategyLabelOf(directory, contender.strategy)} pipeline and settings
				</legend>
				{(catalog ? contenderColumns(catalog) : []).map((column) => (
					<div
						key={column.stages.map((stage) => stage.id).join("+")}
						className="contender-stage"
					>
						<span className="contender-stage-nodes">
							{column.stages.map((stage) => (
								<span
									key={stage.id}
									className="pipeline-flow-node"
									data-kind={stage.kind}
								>
									{stage.label}
								</span>
							))}
						</span>
						<div className="contender-stage-settings">
							{column.settings.map(setting)}
							{column.parameters.map((spec) => (
								<ParameterSettingControl
									key={spec.name}
									id={`${contender.contenderId}-${spec.name}`}
									spec={spec}
									value={parameterValueOf(contender, spec)}
									isChanged={spec.name in contender.parameters}
									error={errors[spec.name]}
									onValueChange={(value) =>
										onChange(withParameter(contender, spec, value))
									}
								/>
							))}
							{column.settings.length + column.parameters.length === 0 && (
								<span className="contender-stage-empty">No settings</span>
							)}
						</div>
					</div>
				))}
			</fieldset>
		</li>
	);
}
