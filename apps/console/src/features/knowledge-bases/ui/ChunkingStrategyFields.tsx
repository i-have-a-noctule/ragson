import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { RefreshIcon, SlidersIcon, SplitIcon } from "@/shared/ui/icons";
import { BooleanSetting, NumberSetting } from "@/shared/ui/SettingRow";
import { CHUNKERS } from "../model/chunkers";
import {
	boundsOf,
	type ChunkerParameters,
	defaultValueOf,
	draftOf,
	type ParameterDrafts,
	parameterValueOf,
} from "../model/chunking-draft";
import type { ChunkerName } from "../model/knowledge-base-types";
import { ChunkerExplainer } from "./ChunkerExplainer";
import { ChunkerGlyph } from "./ChunkerGlyph";
import { ExplainButton } from "./ExplainButton";
import { chunkingLoopOf, INDEX_LOOPS } from "./index-loops";
import { PickCard } from "./PickCard";

const PARAMETERS_FAILURE_FALLBACK =
	"The chunking parameters could not be loaded from the server.";

export const parametersFailureOf = (error: unknown): string | null =>
	error ? messageOf(error, PARAMETERS_FAILURE_FALLBACK) : null;

const BREADCRUMB_HINT =
	"Starts each chunk with its file and section, for example q3-sales-review.pptx › Regional results. The agent can then read the whole document.";

interface ChunkingStrategyFieldsProps {
	chunker: ChunkerName;
	parameters: ChunkerParameters | undefined;
	parametersFailure: string | null;
	onRetryParameters: () => void;
	drafts: ParameterDrafts;
	includeBreadcrumb: boolean;
	invalidKey: string | null;
	firstStepNumber?: number;
	recommendedChunker?: ChunkerName;
	recommendationLabel?: string;
	onChunkerChange: (chunker: ChunkerName) => void;
	onDraftChange: (key: string, value: string) => void;
	onIncludeBreadcrumbChange: (includeBreadcrumb: boolean) => void;
}

export function ChunkingStrategyFields({
	chunker,
	parameters,
	parametersFailure,
	onRetryParameters,
	drafts,
	includeBreadcrumb,
	invalidKey,
	firstStepNumber,
	recommendedChunker,
	recommendationLabel,
	onChunkerChange,
	onDraftChange,
	onIncludeBreadcrumbChange,
}: ChunkingStrategyFieldsProps) {
	const [explainedChunker, setExplainedChunker] = useState<ChunkerName | null>(
		null,
	);
	const stepNumber = (offset: number) =>
		firstStepNumber === undefined ? null : (
			<span className="side-index">{firstStepNumber + offset}</span>
		);
	return (
		<>
			<fieldset className="form-step">
				<legend className="form-step-title">
					{stepNumber(0)}
					<SplitIcon aria-hidden="true" />
					Chunk strategy
				</legend>
				<div className="pick-grid">
					{CHUNKERS.map((chunkerOption) => (
						<PickCard
							key={chunkerOption.id}
							name="chunker"
							value={chunkerOption.id}
							checked={chunker === chunkerOption.id}
							mark={<ChunkerGlyph chunker={chunkerOption.id} />}
							title={chunkerOption.label}
							tag={
								chunkerOption.id === recommendedChunker
									? recommendationLabel
									: undefined
							}
							summary={chunkerOption.summary}
							onChoose={() => onChunkerChange(chunkerOption.id)}
						>
							<ExplainButton
								subject={chunkerOption.label}
								onExplain={() => setExplainedChunker(chunkerOption.id)}
							/>
						</PickCard>
					))}
				</div>
			</fieldset>

			<fieldset className="form-step">
				<legend className="form-step-title">
					{stepNumber(1)}
					<SlidersIcon aria-hidden="true" />
					Parameters
				</legend>
				<div className="setting-rows">
					{parametersFailure !== null && (
						<Alert>
							<span>{parametersFailure}</span>
							<Button type="button" variant="quiet" onClick={onRetryParameters}>
								<RefreshIcon size={14} aria-hidden="true" />
								Try again
							</Button>
						</Alert>
					)}
					{parameters === undefined && parametersFailure === null && (
						<p className="hint">Loading the parameters of this strategy.</p>
					)}
					{parameters?.length === 0 && (
						<p className="hint">This strategy has no size parameters.</p>
					)}
					{parameters?.map((spec) => {
						const draft = draftOf(spec, drafts);
						const defaultValue = defaultValueOf(spec);
						const defaultText = String(defaultValue);
						const { minimum, maximum } = boundsOf(spec);
						return (
							<NumberSetting
								key={`${chunker}-${spec.name}`}
								id={`parameter-${spec.name}`}
								title={spec.title}
								name={spec.name}
								loop={chunkingLoopOf(spec)}
								hint={spec.description}
								recommendation={`${formatInt(minimum)} to ${formatInt(maximum)}`}
								defaultText={defaultText}
								isChanged={draft !== defaultText}
								draft={draft}
								value={parameterValueOf(spec, draft)}
								defaultValue={defaultValue}
								range={{ minimum, maximum, step: 1 }}
								invalid={invalidKey === spec.name}
								onDraftChange={(nextDraft) =>
									onDraftChange(spec.name, nextDraft)
								}
								onRestore={() => onDraftChange(spec.name, defaultText)}
							/>
						);
					})}
					<BooleanSetting
						id="parameter-include_breadcrumb"
						title="Add a breadcrumb to each chunk"
						name="include_breadcrumb"
						loop={INDEX_LOOPS.breadcrumb}
						hint={BREADCRUMB_HINT}
						defaultText="Off"
						isChanged={includeBreadcrumb}
						checked={includeBreadcrumb}
						onCheckedChange={onIncludeBreadcrumbChange}
						onRestore={() => onIncludeBreadcrumbChange(false)}
					/>
				</div>
			</fieldset>

			<ChunkerExplainer
				chunker={explainedChunker}
				onClose={() => setExplainedChunker(null)}
				onUseChunker={(chosenChunker) => {
					onChunkerChange(chosenChunker);
					setExplainedChunker(null);
				}}
			/>
		</>
	);
}
