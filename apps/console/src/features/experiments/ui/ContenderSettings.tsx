import { useState } from "react";
import { RescoreReason } from "@/features/knowledge-bases";
import { AnswerApproachSelect } from "@/features/prompts";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import {
	type EnrichmentTechnique,
	type EnrichmentTechniqueCatalog,
	type ParameterSpec,
	type StrategyDirectory,
	type StrategyName,
	type StrategyParameterCatalog,
	strategyLabelOf,
	type UnavailableStrategies,
} from "@/features/strategies";
import { Button } from "@/shared/ui/button";
import { CompactField } from "@/shared/ui/CompactSetting";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	CpuIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import {
	type ContenderDraft,
	type ContenderSetting,
	contenderName,
	contenderParameterErrors,
	parameterValueOf,
	withAnswerApproach,
	withShownParameter,
} from "../model/contender-draft";
import type { ContenderIndexChoice } from "../model/contender-index";
import {
	contenderLayout,
	describeStageAdvanced,
	type StageLayout,
} from "../model/contender-layout";
import { indexesWithEntityGraph } from "../model/entity-graph-choice";
import { RESCORE_PARAMETER } from "../model/rescore-setting";
import { ArchitectureSelect, IndexControl } from "./ContenderFields";
import { ContenderModelPicker } from "./ContenderModelPicker";
import { ContenderScopeFields } from "./ContenderScopeFields";
import { ParameterSettingControl } from "./ParameterSettingControl";
import { PipelineStages } from "./PipelineStages";
import { QueryEnrichmentControl } from "./QueryEnrichmentControl";
import { useContenderIndexes } from "./useContenderIndexes";

const CONTENDER_NAME_MAXIMUM_LENGTH = 120;
// The scope limits what retrieval searches, so it folds under the stage that holds the index.
const SCOPE_STAGE_SETTING: ContenderSetting = "index";
const NO_NAMES: ReadonlySet<string> = new Set();

export interface ContenderSettingsProps {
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
	onChange: (contender: ContenderDraft) => void;
	onStrategyChange: (strategy: StrategyName) => void;
	onExplainEnrichment: (technique: EnrichmentTechnique) => void;
	onManageApproaches: () => void;
	/** Why the language model can not run this contender, shown on the model field. */
	toolCallingProblem: string | null;
}

/**
 * The settings of an open contender: its architecture and name, then its pipeline, always shown,
 * with each setting under the stage it tunes. Each stage folds its advanced settings on its own.
 */
export function ContenderSettings(props: ContenderSettingsProps) {
	const { contender, catalog, directory, onChange } = props;
	const [openStages, setOpenStages] = useState(NO_NAMES);
	// A control stays under the pointer when a step passes through its default value.
	const [touchedNames, setTouchedNames] = useState(NO_NAMES);
	const indexes = useContenderIndexes(
		props.knowledgeBaseId,
		props.sharedEmbedding,
		props.providers,
	);
	const currentIndex = indexes.currentOf(contender);
	const rescore = currentIndex?.rescore ?? null;
	const layout = catalog
		? contenderLayout(contender, catalog, { showsRescore: rescore !== null })
		: null;
	const errors = contenderParameterErrors(contender, catalog);
	const foldingStages = (layout?.stages ?? []).filter(
		(stage) => stage.advancedParameters.length > 0,
	);
	const isEveryStageOpen =
		foldingStages.length > 0 &&
		foldingStages.every((stage) => openStages.has(stage.key));
	const openOnly = (keys: Iterable<string>) => {
		setOpenStages(new Set(keys));
		setTouchedNames(NO_NAMES);
	};
	const toggleStage = (key: string, isOpen: boolean) =>
		openOnly(
			isOpen
				? [...openStages, key]
				: [...openStages].filter((openKey) => openKey !== key),
		);
	const parameterControl = (spec: ParameterSpec) => {
		if (spec.name === RESCORE_PARAMETER && currentIndex?.rescore === "always")
			return (
				<RescoreReason
					key={spec.name}
					id={`${contender.contenderId}-${spec.name}`}
					storeName={currentIndex.vectorStoreName}
				/>
			);
		return (
			<ParameterSettingControl
				key={spec.name}
				id={`${contender.contenderId}-${spec.name}`}
				spec={spec}
				value={parameterValueOf(contender, spec)}
				isChanged={spec.name in contender.parameters}
				error={errors[spec.name]}
				onValueChange={(value) => {
					setTouchedNames((names) => new Set(names).add(spec.name));
					onChange(withShownParameter(contender, spec, value, catalog));
				}}
			/>
		);
	};
	const architecture = strategyLabelOf(directory, contender.strategy);
	return (
		<div className="contender-body" id={`${contender.contenderId}-settings`}>
			<ContenderIdentity
				{...props}
				currentIndex={currentIndex}
				otherGraphIndexes={indexesWithEntityGraph(
					indexes.choices,
					currentIndex,
				)}
			/>
			{layout && (
				<PipelineStages
					legend={`${architecture} pipeline`}
					title={`Pipeline · ${architecture} · ${layout.stages.length} stages`}
					action={
						layout.advancedCount > 0 && (
							<Button
								type="button"
								variant="text"
								onClick={() =>
									openOnly(
										isEveryStageOpen
											? []
											: foldingStages.map((stage) => stage.key),
									)
								}
							>
								{isEveryStageOpen ? (
									<ChevronUpIcon size={14} aria-hidden="true" />
								) : (
									<ChevronDownIcon size={14} aria-hidden="true" />
								)}
								{isEveryStageOpen
									? "Hide all advanced"
									: `Open all advanced (${layout.advancedCount})`}
							</Button>
						)
					}
					columns={layout.stages}
					renderColumn={(stage) => (
						<StageSettings
							{...props}
							stage={stage}
							isOpen={openStages.has(stage.key)}
							onOpenChange={(isOpen) => toggleStage(stage.key, isOpen)}
							touchedNames={touchedNames}
							parameterControl={parameterControl}
						/>
					)}
				/>
			)}
		</div>
	);
}

function ContenderIdentity({
	contender,
	catalog,
	directory,
	unavailableStrategies,
	knowledgeBaseId,
	currentIndex,
	otherGraphIndexes,
	onChange,
	onStrategyChange,
}: ContenderSettingsProps & {
	currentIndex: ContenderIndexChoice | null;
	otherGraphIndexes: readonly ContenderIndexChoice[];
}) {
	const nameId = `${contender.contenderId}-name`;
	return (
		<div className="contender-identity">
			<ArchitectureSelect
				id={`${contender.contenderId}-architecture`}
				strategy={contender.strategy}
				directory={directory}
				unavailableStrategies={unavailableStrategies}
				currentIndex={currentIndex}
				otherGraphIndexes={otherGraphIndexes}
				knowledgeBaseId={knowledgeBaseId}
				onStrategyChange={onStrategyChange}
			/>
			<CompactField
				id={nameId}
				label="Name"
				icon={TagIcon}
				guidance="Shown in every result. Leave it empty to name the contender by what it changes."
				isChanged={Boolean(contender.name?.trim())}
			>
				<Input
					id={nameId}
					className="contender-name-input"
					value={contender.name ?? ""}
					placeholder={contenderName(contender, catalog)}
					maxLength={CONTENDER_NAME_MAXIMUM_LENGTH}
					onChange={(event) =>
						onChange({ ...contender, name: event.target.value || null })
					}
				/>
			</CompactField>
		</div>
	);
}

function StageSettingControl({
	setting,
	position,
	contender,
	catalog,
	enrichmentCatalog,
	sharedEnrichmentModel,
	onExplainEnrichment,
	knowledgeBaseId,
	sharedEmbedding,
	sharedLanguageModel,
	providers,
	onChange,
	onManageApproaches,
	toolCallingProblem,
}: ContenderSettingsProps & { setting: ContenderSetting }) {
	const id = `${contender.contenderId}-${setting}`;
	if (setting === "queryEnrichment")
		return (
			<QueryEnrichmentControl
				position={position + 1}
				contender={contender}
				techniques={enrichmentCatalog.filter((entry) =>
					(catalog?.enrichment_techniques ?? []).includes(entry.technique),
				)}
				providers={providers}
				sharedEnrichmentModel={sharedEnrichmentModel}
				onChange={onChange}
				onExplain={onExplainEnrichment}
			/>
		);
	if (setting === "index")
		return (
			<IndexControl
				contender={contender}
				knowledgeBaseId={knowledgeBaseId}
				sharedEmbedding={sharedEmbedding}
				providers={providers}
				onChange={onChange}
			/>
		);
	if (setting === "answerApproach")
		return (
			<AnswerApproachSelect
				id={id}
				value={contender.answerApproach?.approachId ?? null}
				valueName={contender.answerApproach?.name ?? null}
				onChange={(approach) =>
					onChange(withAnswerApproach(contender, approach))
				}
				onManage={onManageApproaches}
			/>
		);
	return (
		<CompactField
			id={id}
			label="Language model"
			icon={CpuIcon}
			guidance="The LLM for this contender's model calls. Shared uses the model chosen for the experiment."
			isChanged={contender.languageModel !== null}
			error={toolCallingProblem ?? undefined}
		>
			<ContenderModelPicker
				id={id}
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
}

function StageSettings({
	stage,
	isOpen,
	onOpenChange,
	touchedNames,
	parameterControl,
	...props
}: ContenderSettingsProps & {
	stage: StageLayout;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	touchedNames: ReadonlySet<string>;
	parameterControl: (spec: ParameterSpec) => React.ReactNode;
}) {
	// A closed stage keeps a changed advanced setting in view, so no change is ever hidden.
	const shownWhileClosed = stage.advancedParameters.filter(
		(spec) =>
			spec.name in props.contender.parameters || touchedNames.has(spec.name),
	);
	const hasNoSettings =
		stage.settings.length +
			stage.keyParameters.length +
			stage.advancedParameters.length ===
		0;
	return (
		<>
			<div className="contender-stage-settings">
				{stage.settings.map((setting) => (
					<StageSettingControl key={setting} {...props} setting={setting} />
				))}
				{stage.keyParameters.map(parameterControl)}
				{!isOpen && shownWhileClosed.map(parameterControl)}
				{hasNoSettings && (
					<span className="contender-stage-empty">No settings</span>
				)}
			</div>
			{stage.advancedParameters.length > 0 && (
				<Collapsible open={isOpen} onOpenChange={onOpenChange}>
					<CollapsibleTrigger>
						{describeStageAdvanced(stage)}
					</CollapsibleTrigger>
					<CollapsibleContent className="contender-stage-settings">
						{stage.advancedParameters.map(parameterControl)}
					</CollapsibleContent>
				</Collapsible>
			)}
			{stage.settings.includes(SCOPE_STAGE_SETTING) && (
				<ContenderScopeFields
					contender={props.contender}
					knowledgeBaseId={props.knowledgeBaseId}
					onChange={props.onChange}
				/>
			)}
		</>
	);
}
