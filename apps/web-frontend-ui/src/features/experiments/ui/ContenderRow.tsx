import { useQuery } from "@tanstack/react-query";
import { indexesOfEveryEmbeddingModelQueryOptions } from "@/features/knowledge-bases";
import { AnswerApproachSelect } from "@/features/prompts";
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
import { Button } from "@/shared/ui/button";
import { CompactField } from "@/shared/ui/CompactSetting";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	CopyIcon,
	CpuIcon,
	FlagIcon,
	InfoIcon,
	LayoutGridIcon,
	RotateCcwIcon,
	SlidersIcon,
	TagIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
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
	changesIndex,
	contenderName,
	contenderParameterErrors,
	contenderTitle,
	parameterValueOf,
	withDefaults,
	withShownParameter,
} from "../model/contender-draft";
import {
	contenderEmbeddingModel,
	contenderIndexChoices,
	contenderIndexValue,
	indexChoiceLabel,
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
	isExpanded: boolean;
	onToggle: () => void;
	onChange: (contender: ContenderDraft) => void;
	onStrategyChange: (strategy: StrategyName) => void;
	onMakeBaseline: () => void;
	onDuplicate: () => void;
	onRemove: () => void;
	onExplainEnrichment: (technique: EnrichmentTechnique) => void;
	/** Why the language model can not run this contender, shown on the model field. */
	toolCallingProblem: string | null;
}

/** The architecture as a select with its full name, the same name every other screen shows. */
function ArchitectureSelect({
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
	const value = contenderIndexValue(contender, embeddingModel ?? "", choices);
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
				indexes.isSuccess && !isKnown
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
						<SelectItem value={value} disabled>
							{indexChoiceLabel(
								contender.indexId,
								embeddingModel ?? "Server default",
								contender.vectorStore?.name ?? "default vector store",
							)}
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
									`${formatInt(choice.chunks)} chunks`
								)
							}
						>
							{indexChoiceLabel(
								choice.indexId,
								choice.embeddingModel,
								choice.vectorStoreName,
							)}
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
	isExpanded,
	onToggle,
	onChange,
	onStrategyChange,
	onMakeBaseline,
	onDuplicate,
	onRemove,
	onExplainEnrichment,
	toolCallingProblem,
}: ContenderRowProps) {
	const number = position + 1;
	const title = contenderTitle(contender, catalog);
	const isBaseline = position === 0;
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
		if (kind === "answerApproach")
			return (
				<AnswerApproachSelect
					key={kind}
					id={`${contender.contenderId}-${kind}`}
					value={contender.answerApproach?.approachId ?? null}
					valueName={contender.answerApproach?.name ?? null}
					onChange={(approach) =>
						onChange({
							...contender,
							answerApproach: approach && {
								source: approach.source,
								approachId: approach.prompt_id,
								name: approach.name,
							},
						})
					}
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
				icon={CpuIcon}
				guidance="The LLM for this contender's model calls. Shared uses the model chosen for the experiment."
				isChanged={contender.languageModel !== null}
				error={toolCallingProblem ?? undefined}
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
			data-expanded={isExpanded || undefined}
			aria-label={`${title}${isBaseline ? ", the baseline" : ""}`}
		>
			<div className="contender-head">
				<button
					type="button"
					className="contender-toggle"
					aria-expanded={isExpanded}
					aria-controls={`${contender.contenderId}-settings`}
					onClick={onToggle}
				>
					{isExpanded ? (
						<ChevronUpIcon size={16} aria-hidden="true" />
					) : (
						<ChevronDownIcon size={16} aria-hidden="true" />
					)}
					<span className="contender-name">{title}</span>
				</button>
				{isBaseline && (
					<span className="tag">
						<FlagIcon size={12} aria-hidden="true" />
						Baseline
					</span>
				)}
				{changedCount > 0 && (
					<span className="tag tag-changed">{changedCount} changed</span>
				)}
				<span className="contender-actions">
					{!isBaseline && (
						<IconButton
							icon={FlagIcon}
							label="Set as baseline"
							onClick={onMakeBaseline}
						/>
					)}
					<IconButton
						icon={RotateCcwIcon}
						label="Restore the defaults"
						disabled={changedCount === 0}
						onClick={() => onChange(withDefaults(contender))}
					/>
					<IconButton icon={CopyIcon} label="Duplicate" onClick={onDuplicate} />
					<IconButton
						icon={XIcon}
						label="Remove contender"
						disabled={!canRemove}
						onClick={onRemove}
					/>
				</span>
			</div>
			{isExpanded && (
				<div
					className="contender-body"
					id={`${contender.contenderId}-settings`}
				>
					<div className="contender-identity">
						<ArchitectureSelect
							id={`${contender.contenderId}-architecture`}
							strategy={contender.strategy}
							directory={directory}
							unavailableStrategies={unavailableStrategies}
							onStrategyChange={onStrategyChange}
						/>
						<CompactField
							id={`${contender.contenderId}-name`}
							label="Name"
							icon={TagIcon}
							guidance="Shown in every result. Leave it empty to name the contender by what it changes."
							isChanged={Boolean(contender.name?.trim())}
						>
							<Input
								id={`${contender.contenderId}-name`}
								className="contender-name-input"
								value={contender.name ?? ""}
								placeholder={contenderName(contender, catalog)}
								maxLength={120}
								onChange={(event) =>
									onChange({ ...contender, name: event.target.value || null })
								}
							/>
						</CompactField>
					</div>
					<fieldset className="contender-pipeline scroll-visible">
						<legend className="sr-only">
							{strategyLabelOf(directory, contender.strategy)} pipeline and
							settings
						</legend>
						{(catalog
							? contenderColumns(catalog, contender.parameters)
							: []
						).map((column) => (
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
												onChange(
													withShownParameter(contender, spec, value, catalog),
												)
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
				</div>
			)}
			{!isExpanded && Object.keys(errors).length > 0 && (
				<p className="field-error contender-collapsed-error">
					{Object.values(errors)[0]}{" "}
					<Button type="button" variant="text" onClick={onToggle}>
						<ChevronDownIcon size={14} aria-hidden="true" />
						Open its settings
					</Button>
				</p>
			)}
		</li>
	);
}
