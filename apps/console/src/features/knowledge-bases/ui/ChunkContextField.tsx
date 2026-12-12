import { Link } from "@tanstack/react-router";
import { Alert } from "@/shared/ui/Alert";
import {
	AlignLeftIcon,
	ArrowRightIcon,
	CoinsIcon,
	CpuIcon,
	type IconComponent,
	InfoIcon,
	LayersIcon,
	SparklesIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import {
	CHUNK_CONTEXT_COPY,
	CHUNK_CONTEXT_ORDER,
	type ContextCalls,
	describeContextCalls,
} from "../model/chunk-context";
import type { ChunkContextMode } from "../model/knowledge-base-types";
import { ChoiceCard } from "./ChoiceCard";
import type { ChunkContextChoice } from "./useChunkContext";

const MODE_ICONS: Record<ChunkContextMode, IconComponent> = {
	none: AlignLeftIcon,
	contextual: SparklesIcon,
	late: LayersIcon,
};

interface ChunkContextFieldProps {
	choice: ChunkContextChoice;
	contextModel: string | null;
	contextCalls: ContextCalls;
	stepNumber?: number;
}

/** What a chunk is searched by besides its own text, with the paid calls of the choice. */
export function ChunkContextField({
	choice,
	contextModel,
	contextCalls,
	stepNumber,
}: ChunkContextFieldProps) {
	return (
		<fieldset className="form-step">
			<legend className="form-step-title">
				{stepNumber !== undefined && (
					<span className="side-index">{stepNumber}</span>
				)}
				Context for search
			</legend>
			{choice.isLateTurnedOff && (
				<Alert tone="notice">
					{`Late chunking went back to None: ${choice.lateProblem}`}
				</Alert>
			)}
			<div className="choice-grid">
				{CHUNK_CONTEXT_ORDER.map((mode) => {
					const copy = CHUNK_CONTEXT_COPY[mode];
					const Icon = MODE_ICONS[mode];
					const problem = mode === "late" ? choice.lateProblem : null;
					const isChosen = choice.mode === mode;
					return (
						<ChoiceCard
							key={mode}
							name="chunk_context"
							value={mode}
							checked={isChosen}
							disabled={problem !== null}
							icon={<Icon size={16} aria-hidden="true" />}
							title={copy.label}
							summary={copy.summary}
							facts={copy.facts}
							onChoose={() => choice.onChange(mode)}
						>
							{problem !== null && (
								<p className="chunk-context-note">
									<InfoIcon size={14} aria-hidden="true" />
									<span>Not available: {problem}</span>
								</p>
							)}
							{mode === "contextual" && isChosen && (
								<ContextCost
									contextModel={contextModel}
									contextCalls={contextCalls}
								/>
							)}
						</ChoiceCard>
					);
				})}
			</div>
		</fieldset>
	);
}

/** The model and the size of the paid work, shown before any click that starts it. */
export function ContextCost({
	contextModel,
	contextCalls,
}: {
	contextModel: string | null;
	contextCalls: ContextCalls;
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
					<span>{describeContextCalls(contextCalls)}</span>
				)}
			</p>
		</div>
	);
}
