import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { CHUNKERS, chunkerInfo } from "../model/chunkers";
import type { ParameterDrafts } from "../model/chunking-draft";
import type { ChunkerName } from "../model/knowledge-base-types";
import { ChunkerExplainer } from "./ChunkerExplainer";

interface ChunkingStrategyFieldsProps {
	chunker: ChunkerName;
	drafts: ParameterDrafts;
	invalidKey: string | null;
	firstStepNumber?: number;
	recommendedChunker?: ChunkerName;
	recommendationLabel?: string;
	onChunkerChange: (chunker: ChunkerName) => void;
	onDraftChange: (key: string, value: string) => void;
}

export function ChunkingStrategyFields({
	chunker,
	drafts,
	invalidKey,
	firstStepNumber,
	recommendedChunker,
	recommendationLabel,
	onChunkerChange,
	onDraftChange,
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
								<span className="chunker-name">{chunkerOption.label}</span>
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
							<button
								type="button"
								className="chunker-explain"
								aria-label={`How ${chunkerOption.label.toLowerCase()} works`}
								onClick={() => setExplainedChunker(chunkerOption.id)}
							>
								How it works
								<ArrowRight aria-hidden="true" />
							</button>
						</div>
					))}
				</div>
			</fieldset>

			<fieldset className="form-step">
				<legend className="form-step-title">{stepNumber(1)}Parameters</legend>
				<div className="parameter-grid">
					{parameters.length === 0 && (
						<p className="hint">This strategy has no parameters.</p>
					)}
					{parameters.map((parameter) => {
						const inputId = `parameter-${parameter.key}`;
						return (
							<div key={`${chunker}-${parameter.key}`} className="field">
								<Label htmlFor={inputId}>{parameter.label}</Label>
								<Input
									className="number-input"
									id={inputId}
									type="number"
									inputMode="numeric"
									step={1}
									min={parameter.min}
									max={parameter.max}
									value={drafts[parameter.key] ?? ""}
									aria-describedby={`${inputId}-hint`}
									aria-invalid={invalidKey === parameter.key || undefined}
									onChange={(event) =>
										onDraftChange(parameter.key, event.target.value)
									}
								/>
								<p className="hint" id={`${inputId}-hint`}>
									{parameter.hint} {formatInt(parameter.min)} to{" "}
									{formatInt(parameter.max)}.
								</p>
							</div>
						);
					})}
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
