import {
	BrainCircuit,
	FileText,
	Heading,
	ListTree,
	type LucideIcon,
	Play,
	Ruler,
	TextQuote,
} from "lucide-react";
import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { BooleanSetting, NumberSetting } from "@/shared/ui/SettingCard";
import { CHUNKERS, chunkerInfo } from "../model/chunkers";
import {
	type ParameterDrafts,
	parameterValueOf,
} from "../model/chunking-draft";
import type { ChunkerName } from "../model/knowledge-base-types";
import { ChunkerExplainer } from "./ChunkerExplainer";

const CHUNKER_ICONS: Record<ChunkerName, LucideIcon> = {
	recursive: ListTree,
	fixed_size: Ruler,
	sentence: TextQuote,
	markdown_headings: Heading,
	semantic: BrainCircuit,
	whole_doc: FileText,
};

function ChunkerIcon({ chunker }: { chunker: ChunkerName }) {
	const Icon = CHUNKER_ICONS[chunker];
	return <Icon className="chunker-icon" aria-hidden="true" />;
}

const BREADCRUMB_HINT =
	"Starts each chunk with its file and section, for example q3-sales-review.pptx › Regional results. The agent can then read the whole document.";

interface ChunkingStrategyFieldsProps {
	chunker: ChunkerName;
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
	const parameters = chunkerInfo(chunker).parameters;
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
								<Play size={14} aria-hidden="true" />
								Play how it works
							</Button>
						</div>
					))}
				</div>
			</fieldset>

			<fieldset className="form-step">
				<legend className="form-step-title">{stepNumber(1)}Parameters</legend>
				<div className="parameter-grid">
					{parameters.length === 0 && (
						<p className="hint">This strategy has no size parameters.</p>
					)}
					{parameters.map((parameter) => {
						const draft = drafts[parameter.key] ?? "";
						const defaultText = String(parameter.defaultValue);
						return (
							<NumberSetting
								key={`${chunker}-${parameter.key}`}
								id={`parameter-${parameter.key}`}
								title={parameter.label}
								name={parameter.key}
								hint={parameter.hint}
								recommendation={`${formatInt(parameter.min)} to ${formatInt(parameter.max)}`}
								defaultText={defaultText}
								isChanged={draft !== defaultText}
								draft={draft}
								value={parameterValueOf(parameter, draft)}
								defaultValue={parameter.defaultValue}
								range={{
									minimum: parameter.min,
									maximum: parameter.max,
									step: 1,
								}}
								invalid={invalidKey === parameter.key}
								onDraftChange={(nextDraft) =>
									onDraftChange(parameter.key, nextDraft)
								}
								onRestore={() => onDraftChange(parameter.key, defaultText)}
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
