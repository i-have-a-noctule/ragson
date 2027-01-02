import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
	PlanUsageNotice,
	type ProviderSelection,
	useSubscriptions,
} from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import {
	ArrowRightIcon,
	CoinsIcon,
	CpuIcon,
	InfoIcon,
	TextSearchIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import {
	CHUNK_CONTEXT_COPY,
	CHUNK_CONTEXT_ORDER,
	type ContextCalls,
	describeContextCalls,
} from "../model/chunk-context";
import type { ChunkContextMode } from "../model/knowledge-base-types";
import { ChunkContextArt } from "./ChunkContextArt";
import { ChunkContextExplainer } from "./ChunkContextExplainer";
import { ExplainButton } from "./ExplainButton";
import { PickCard } from "./PickCard";
import type { ChunkContextChoice } from "./useChunkContext";

interface ChunkContextFieldProps {
	choice: ChunkContextChoice;
	contextSelection: ProviderSelection | null;
	contextCalls: ContextCalls;
	stepNumber?: number;
}

/** What a chunk is searched by besides its own text, with the paid calls of the choice. */
export function ChunkContextField({
	choice,
	contextSelection,
	contextCalls,
	stepNumber,
}: ChunkContextFieldProps) {
	const [explainedMode, setExplainedMode] = useState<ChunkContextMode | null>(
		null,
	);
	const usesPlan = useSubscriptions([contextSelection]).length > 0;
	const makesNoCall =
		contextCalls.status === "counted" && contextCalls.calls === 0;
	return (
		<fieldset className="form-step">
			<legend className="form-step-title">
				{stepNumber !== undefined && (
					<span className="side-index">{stepNumber}</span>
				)}
				<TextSearchIcon aria-hidden="true" />
				Context for search
			</legend>
			{choice.isLateTurnedOff && (
				<Alert tone="notice">
					{`Late chunking went back to None: ${choice.lateProblem}`}
				</Alert>
			)}
			<p className="hint context-lead">
				A chunk can lose its meaning when it leaves its document. Choose what
				the model reads before it makes the vector.
			</p>
			<div className="pick-grid pick-grid-thirds">
				{CHUNK_CONTEXT_ORDER.map((mode) => {
					const copy = CHUNK_CONTEXT_COPY[mode];
					const problem = mode === "late" ? choice.lateProblem : null;
					const isChosen = choice.mode === mode;
					return (
						<PickCard
							key={mode}
							name="chunk_context"
							value={mode}
							checked={isChosen}
							disabled={problem !== null}
							art={<ChunkContextArt mode={mode} />}
							title={copy.label}
							summary={copy.summary}
							facts={copy.facts}
							onChoose={() => choice.onChange(mode)}
						>
							{problem !== null && (
								<p className="chunk-context-note">
									<InfoIcon size={14} aria-hidden="true" />
									<span>Needs another embedding model</span>
								</p>
							)}
							{mode === "contextual" && isChosen && (
								<ContextCost
									contextModel={contextSelection?.model ?? null}
									contextCalls={contextCalls}
									usesPlan={usesPlan}
								/>
							)}
							<ExplainButton
								subject={copy.label}
								onExplain={() => setExplainedMode(mode)}
							/>
						</PickCard>
					);
				})}
			</div>
			{choice.mode === "contextual" && !makesNoCall && (
				<PlanUsageNotice selections={[contextSelection]} />
			)}
			<ChunkContextExplainer
				mode={explainedMode}
				lateProblem={choice.lateProblem}
				onModeChange={setExplainedMode}
				onUseMode={(mode) => {
					choice.onChange(mode);
					setExplainedMode(null);
				}}
				onClose={() => setExplainedMode(null)}
			/>
		</fieldset>
	);
}

/** The model and the size of the paid work, shown before any click that starts it. */
export function ContextCost({
	contextModel,
	contextCalls,
	usesPlan,
}: {
	contextModel: string | null;
	contextCalls: ContextCalls;
	usesPlan: boolean;
}) {
	return (
		<div className="chunk-context-cost" aria-live="polite">
			<p className="chunk-context-note">
				<CpuIcon size={14} aria-hidden="true" />
				<span>
					{contextModel ? (
						<>
							Model: <code>{contextModel}</code>,{" "}
						</>
					) : (
						"No model yet, "
					)}
					<Link to="/providers">
						from Models
						<ArrowRightIcon size={12} aria-hidden="true" />
					</Link>
				</span>
			</p>
			<p className="chunk-context-note">
				<CoinsIcon size={14} aria-hidden="true" />
				{contextCalls.status === "counting" ? (
					<Loader size="inline" motion="trace" label="Counting the calls" />
				) : (
					<span>{describeContextCalls(contextCalls, usesPlan)}</span>
				)}
			</p>
		</div>
	);
}
