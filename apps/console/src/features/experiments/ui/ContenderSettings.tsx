import { useState } from "react";
import { AnswerApproachSelect } from "@/features/prompts";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import {
	ENRICHMENT_COPY,
	type EnrichmentTechnique,
	type EnrichmentTechniqueCatalog,
	type ParameterSpec,
	type StrategyDirectory,
	type StrategyName,
	type StrategyParameterCatalog,
	strategyLabelOf,
	type UnavailableStrategies,
} from "@/features/strategies";
import { CompactField } from "@/shared/ui/CompactSetting";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { CpuIcon, SplitIcon, TagIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import {
	type ContenderDraft,
	contenderName,
	contenderParameterErrors,
	parameterValueOf,
	withAnswerApproach,
	withShownParameter,
} from "../model/contender-draft";
import {
	type AdvancedStageColumn,
	BASIC_SETTINGS,
	type BasicSetting,
	contenderLayout,
	describeAdvanced,
} from "../model/contender-layout";
import { enabledTechniques } from "../model/query-enrichment-draft";
import { ArchitectureSelect, IndexControl } from "./ContenderFields";
import { ContenderModelPicker } from "./ContenderModelPicker";
import { ParameterSettingControl } from "./ParameterSettingControl";
import { QueryEnrichmentControl } from "./QueryEnrichmentControl";

const CONTENDER_NAME_MAXIMUM_LENGTH = 120;
const NO_PARAMETERS: ReadonlySet<string> = new Set();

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
 * The settings of an open contender: the ones most comparisons change, then Advanced, which draws
 * the pipeline stage by stage with every other setting under the stage it tunes.
 */
export function ContenderSettings(props: ContenderSettingsProps) {
	const { contender, catalog, onChange } = props;
	const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
	// A control stays under the pointer when a step passes through its default value.
	const [touchedNames, setTouchedNames] = useState(NO_PARAMETERS);
	const layout = catalog ? contenderLayout(contender, catalog) : null;
	const errors = contenderParameterErrors(contender, catalog);
	const activeTechniques = enabledTechniques(contender.enrichment);
	const toggleAdvanced = (isOpen: boolean) => {
		setIsAdvancedOpen(isOpen);
		setTouchedNames(NO_PARAMETERS);
	};
	const parameterControl = (spec: ParameterSpec) => (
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
	return (
		<div className="contender-body" id={`${contender.contenderId}-settings`}>
			<ContenderIdentity {...props} />
			{layout && (
				<>
					<div className="contender-basics">
						{BASIC_SETTINGS.map((setting) => (
							<BasicSettingControl key={setting} {...props} setting={setting} />
						))}
						{layout.basicParameters.map(parameterControl)}
						{!isAdvancedOpen &&
							layout.advancedParameters
								.filter(
									(spec) =>
										spec.name in contender.parameters ||
										touchedNames.has(spec.name),
								)
								.map(parameterControl)}
					</div>
					{!isAdvancedOpen && activeTechniques.length > 0 && (
						<p className="enrichment-note">
							<SplitIcon size={12} aria-hidden="true" />
							{`Query enrichment: ${activeTechniques
								.map((technique) => ENRICHMENT_COPY[technique].label)
								.join(", ")}`}
						</p>
					)}
					<Collapsible open={isAdvancedOpen} onOpenChange={toggleAdvanced}>
						<CollapsibleTrigger>{describeAdvanced(layout)}</CollapsibleTrigger>
						<CollapsibleContent>
							<fieldset className="contender-pipeline scroll-visible">
								<legend className="sr-only">
									{strategyLabelOf(props.directory, contender.strategy)}{" "}
									pipeline and advanced settings
								</legend>
								{layout.advancedColumns.map((column) => (
									<StageSettings
										key={column.stages.map((stage) => stage.id).join("+")}
										{...props}
										column={column}
										parameterControl={parameterControl}
									/>
								))}
							</fieldset>
						</CollapsibleContent>
					</Collapsible>
				</>
			)}
		</div>
	);
}

function ContenderIdentity({
	contender,
	catalog,
	directory,
	unavailableStrategies,
	onChange,
	onStrategyChange,
}: ContenderSettingsProps) {
	const nameId = `${contender.contenderId}-name`;
	return (
		<div className="contender-identity">
			<ArchitectureSelect
				id={`${contender.contenderId}-architecture`}
				strategy={contender.strategy}
				directory={directory}
				unavailableStrategies={unavailableStrategies}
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

function BasicSettingControl({
	setting,
	contender,
	knowledgeBaseId,
	sharedEmbedding,
	sharedLanguageModel,
	providers,
	onChange,
	onManageApproaches,
	toolCallingProblem,
}: ContenderSettingsProps & { setting: BasicSetting }) {
	const id = `${contender.contenderId}-${setting}`;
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
	column,
	parameterControl,
	position,
	contender,
	catalog,
	enrichmentCatalog,
	providers,
	sharedEnrichmentModel,
	onChange,
	onExplainEnrichment,
}: ContenderSettingsProps & {
	column: AdvancedStageColumn;
	parameterControl: (spec: ParameterSpec) => React.ReactNode;
}) {
	const supportedTechniques = enrichmentCatalog.filter((entry) =>
		(catalog?.enrichment_techniques ?? []).includes(entry.technique),
	);
	const isEmpty = column.settings.length + column.parameters.length === 0;
	return (
		<div className="contender-stage">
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
				{column.settings.includes("queryEnrichment") && (
					<QueryEnrichmentControl
						position={position + 1}
						contender={contender}
						techniques={supportedTechniques}
						providers={providers}
						sharedEnrichmentModel={sharedEnrichmentModel}
						onChange={onChange}
						onExplain={onExplainEnrichment}
					/>
				)}
				{column.parameters.map(parameterControl)}
				{isEmpty && (
					<span className="contender-stage-empty">
						{column.isSetAbove ? "Set above" : "No settings"}
					</span>
				)}
			</div>
		</div>
	);
}
