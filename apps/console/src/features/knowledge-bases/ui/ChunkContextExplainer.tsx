import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/shared/ui/button";
import {
	ExplainerPlayer,
	type LegendItem,
} from "@/shared/ui/explainer/ExplainerPlayer";
import { CheckIcon } from "@/shared/ui/icons";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	CHUNK_CONTEXT_COPY,
	CHUNK_CONTEXT_ORDER,
} from "../model/chunk-context";
import type { ChunkContextMode } from "../model/knowledge-base-types";
import { CHUNK_CONTEXT_SCENES } from "./explainer-scene-chunk-context";

const SAMPLE_NOTE =
	"One sentence of a sample document. The match bars are illustrative.";

const LEGEND: readonly LegendItem[] = [
	{ label: "The chunk", color: "var(--accent-diagram)" },
	{
		label: "What the option adds, and the question",
		color: "var(--accent-brand)",
	},
	{ label: "The vector", color: "var(--text-body)" },
];

interface ChunkContextExplainerProps {
	/** The option on show; null closes the drawer. */
	mode: ChunkContextMode | null;
	/** Why late chunking can not be chosen here, or null when it can. */
	lateProblem: string | null;
	onModeChange: (mode: ChunkContextMode) => void;
	onUseMode: (mode: ChunkContextMode) => void;
	onClose: () => void;
}

function Lines({ title, lines }: { title: string; lines: readonly string[] }) {
	return (
		<section className="explainer-section">
			<h3 className="explainer-section-title">{title}</h3>
			<ul className="explainer-caveats">
				{lines.map((line) => (
					<li key={line}>{line}</li>
				))}
			</ul>
		</section>
	);
}

/** Level 3: plays what the embedding model reads of one chunk with each option. */
export function ChunkContextExplainer({
	mode,
	lateProblem,
	onModeChange,
	onUseMode,
	onClose,
}: ChunkContextExplainerProps) {
	const isUnavailable = mode === "late" && lateProblem !== null;
	return (
		<SideDrawer
			isOpen={mode !== null}
			isWide
			title="Context for search"
			description="What the embedding model reads of each chunk before it makes the vector."
			onClose={onClose}
		>
			{mode && (
				<>
					<div
						className="segmented segmented-compact"
						role="radiogroup"
						aria-label="Context option"
					>
						{CHUNK_CONTEXT_ORDER.map((option) => (
							<label key={option}>
								<input
									type="radio"
									name="explained_chunk_context"
									checked={mode === option}
									onChange={() => onModeChange(option)}
								/>
								{CHUNK_CONTEXT_COPY[option].label}
							</label>
						))}
					</div>
					<ExplainerPlayer
						scene={CHUNK_CONTEXT_SCENES[mode].scene}
						approach={CHUNK_CONTEXT_SCENES[mode].approach}
						title={`how the option ${CHUNK_CONTEXT_COPY[mode].label} makes the vector of a chunk`}
						sceneKey={mode}
						meta={SAMPLE_NOTE}
						legend={LEGEND}
					/>
					<div className="explainer-columns">
						<Lines title="Good for" lines={CHUNK_CONTEXT_COPY[mode].goodFor} />
						<Lines
							title="Watch out for"
							lines={CHUNK_CONTEXT_COPY[mode].watchOutFor}
						/>
					</div>
					<div className="drawer-actions">
						{isUnavailable && (
							<p className="hint">Not available: {lateProblem}</p>
						)}
						<Button asChild variant="quiet">
							<DialogPrimitive.Close>Close</DialogPrimitive.Close>
						</Button>
						{!isUnavailable && (
							<Button
								type="button"
								variant="primary"
								onClick={() => onUseMode(mode)}
							>
								<CheckIcon size={14} aria-hidden="true" />
								{CHUNK_CONTEXT_COPY[mode].useLabel}
							</Button>
						)}
					</div>
				</>
			)}
		</SideDrawer>
	);
}
