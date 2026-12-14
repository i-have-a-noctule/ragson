import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	BoxesIcon,
	BrainCircuitIcon,
	DocumentIcon,
	HeadingIcon,
	type IconComponent,
	ListTreeIcon,
	PlayIcon,
	RefreshIcon,
	RulerIcon,
	TextQuoteIcon,
	TextSearchIcon,
} from "@/shared/ui/icons";
import { BooleanSetting, NumberSetting } from "@/shared/ui/SettingCard";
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

const CHUNKER_ICONS: Record<ChunkerName, IconComponent> = {
	recursive: ListTreeIcon,
	fixed_size: RulerIcon,
	sentence: TextQuoteIcon,
	markdown_headings: HeadingIcon,
	semantic: BrainCircuitIcon,
	parent_child: BoxesIcon,
	sentence_window: TextSearchIcon,
	whole_doc: DocumentIcon,
};

const PARAMETERS_FAILURE_FALLBACK =
	"The chunking parameters could not be loaded from the server.";

export const parametersFailureOf = (error: unknown): string | null =>
	error ? messageOf(error, PARAMETERS_FAILURE_FALLBACK) : null;

function ChunkerIcon({ chunker }: { chunker: ChunkerName }) {
	const Icon = CHUNKER_ICONS[chunker];
	return <Icon className="chunker-icon" aria-hidden="true" />;
}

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
					{stepNumber(0)}Chunking strategy
				</legend>
				<div className="chunker-grid">
					{CHUNKERS.map((chunkerOption) => (
						<div key={chunkerOption.id} className="chunker-card">
							<label className="chunker-choice">
								<input
									type="radio"
									name="chunker"
									value={chunkerOption.id}
									checked={chunker === chunkerOption.id}
									onChange={() => onChunkerChange(chunkerOption.id)}
								/>
								<span className="chunker-name">
									<ChunkerIcon chunker={chunkerOption.id} />
									{chunkerOption.label}
								</span>
								{chunkerOption.id === recommendedChunker &&
									recommendationLabel && (
										<span className="tags">
											<span className="tag tag-warn">
												{recommendationLabel}
											</span>
										</span>
									)}
								<span className="chunker-summary">{chunkerOption.summary}</span>
								<span className="chunker-good-for">
									{chunkerOption.goodFor}
								</span>
							</label>
							<Button
								type="button"
								variant="text"
								className="chunker-play"
								aria-haspopup="dialog"
								aria-label={`Play how ${chunkerOption.label.toLowerCase()} works`}
								onClick={() => setExplainedChunker(chunkerOption.id)}
							>
								<PlayIcon size={14} aria-hidden="true" />
								Play how it works
							</Button>
						</div>
					))}
				</div>
			</fieldset>

			<fieldset className="form-step">
				<legend className="form-step-title">{stepNumber(1)}Parameters</legend>
				<div className="parameter-grid">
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
