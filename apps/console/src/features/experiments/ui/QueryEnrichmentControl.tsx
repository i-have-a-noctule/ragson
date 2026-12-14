import type { ProvidersState } from "@/features/providers";
import {
	ENRICHMENT_COPY,
	type EnrichmentTechnique,
	type EnrichmentTechniqueCatalog,
} from "@/features/strategies";
import { CompactField } from "@/shared/ui/CompactSetting";
import { IconButton } from "@/shared/ui/IconButton";
import { CpuIcon, InfoIcon, SplitIcon } from "@/shared/ui/icons";
import {
	answersWithSearchTool,
	type ContenderDraft,
	withEnrichment,
} from "../model/contender-draft";
import {
	enrichmentSettingOf,
	usesEnrichmentModel,
	withEnrichmentSetting,
	withTechnique,
} from "../model/query-enrichment-draft";
import { ContenderModelPicker } from "./ContenderModelPicker";
import { ParameterSettingControl } from "./ParameterSettingControl";

interface QueryEnrichmentControlProps {
	position: number;
	contender: ContenderDraft;
	/** The techniques the contender's architecture supports, in the fixed order. */
	techniques: readonly EnrichmentTechniqueCatalog[];
	providers: ProvidersState;
	sharedEnrichmentModel: string | null;
	onChange: (contender: ContenderDraft) => void;
	/** Opens the explainer drawer at one technique. */
	onExplain: (technique: EnrichmentTechnique) => void;
}

/** The query techniques of one contender: a toggle each, the settings of the ones on, and their model. */
export function QueryEnrichmentControl({
	position,
	contender,
	techniques,
	providers,
	sharedEnrichmentModel,
	onChange,
	onExplain,
}: QueryEnrichmentControlProps) {
	if (answersWithSearchTool(contender)) {
		return (
			<span className="contender-stage-empty">
				The answer model writes its own searches, so query enrichment does not
				run.
			</span>
		);
	}
	const { enrichment } = contender;
	const enabled = techniques.filter(
		(entry) => enrichment[entry.technique] !== undefined,
	);
	const modelId = `${contender.contenderId}-enrichment-model`;
	return (
		<>
			<fieldset className="enrichment-toggles">
				<legend className="sr-only">
					Query enrichment of contender {position}
				</legend>
				{techniques.map((entry) => {
					const copy = ENRICHMENT_COPY[entry.technique];
					const Icon = copy.icon;
					const isOn = enrichment[entry.technique] !== undefined;
					return (
						<span key={entry.technique} className="enrichment-toggle-row">
							<button
								type="button"
								className="enrichment-toggle"
								role="switch"
								aria-checked={isOn}
								disabled={!entry.available && !isOn}
								title={entry.unavailable_reason ?? copy.summary}
								onClick={() =>
									onChange(
										withEnrichment(
											contender,
											withTechnique(enrichment, entry.technique, !isOn),
										),
									)
								}
							>
								<Icon size={14} aria-hidden="true" />
								<span className="enrichment-toggle-label">{copy.label}</span>
								<span className="enrichment-switch" aria-hidden="true" />
							</button>
							<IconButton
								icon={InfoIcon}
								label={`How ${copy.label.toLowerCase()} works`}
								onClick={() => onExplain(entry.technique)}
							/>
						</span>
					);
				})}
			</fieldset>
			{enabled.flatMap((entry) =>
				entry.parameters.map((spec) => (
					<ParameterSettingControl
						key={`${entry.technique}-${spec.name}`}
						id={`${contender.contenderId}-${entry.technique}-${spec.name}`}
						spec={spec}
						label={`${ENRICHMENT_COPY[entry.technique].label} · ${spec.title}`}
						value={enrichmentSettingOf(enrichment, entry.technique, spec)}
						isChanged={spec.name in (enrichment[entry.technique] ?? {})}
						onValueChange={(value) =>
							onChange({
								...contender,
								enrichment: withEnrichmentSetting(
									enrichment,
									entry.technique,
									spec,
									value,
								),
							})
						}
					/>
				)),
			)}
			{usesEnrichmentModel(enrichment) && (
				<CompactField
					id={modelId}
					label="Enrichment model"
					icon={CpuIcon}
					guidance="The LLM that rewrites, splits, expands or answers the question before search. Shared uses the Enrichment LLM default, else the LLM."
					isChanged={contender.enrichmentModel !== null}
				>
					<ContenderModelPicker
						id={modelId}
						capability="llm"
						providers={providers}
						selection={contender.enrichmentModel}
						sharedModel={sharedEnrichmentModel}
						onSelectionChange={(enrichmentModel) =>
							onChange({ ...contender, enrichmentModel })
						}
					/>
				</CompactField>
			)}
			{enrichment.routing !== undefined && (
				<p className="enrichment-note">
					<SplitIcon size={12} aria-hidden="true" />
					Routes with the experiment's decision model
				</p>
			)}
		</>
	);
}
