import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type CSSProperties, Fragment, useEffect, useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { prefersReducedMotion } from "@/shared/lib/motion";
import { type VectorBarShape, vectorBars } from "@/shared/lib/vector-bars";
import { Button } from "@/shared/ui/button";
import {
	PlaybackLabel,
	playbackLabelOf,
	playbackStateOf,
} from "@/shared/ui/PlaybackLabel";
import {
	CHUNKER_EXPLAINERS,
	type ChunkerExplainer as ChunkerExplainerModel,
	isInsideWord,
	laneNumbers,
	type RowsScene,
	type RowsStep,
	resultChunksOf,
	type StreamScene,
	type StreamStep,
	streamBoundaries,
	windowEdges,
	windowsCovering,
} from "../model/chunker-scenes";
import { chunkerInfo } from "../model/chunkers";
import type { ChunkerName } from "../model/knowledge-base-types";

const STEP_DURATION_MS = 4200;
const PERCENT = 100;
const SENTENCE_VECTOR_SHAPE: VectorBarShape = {
	count: 6,
	minimumPercent: 25,
	rangePercent: 75,
	sampleStride: 7,
};
const CHUNK_COLOR_COUNT = 6;
const STEP_NAVIGATION_KEYS: Record<string, number> = {
	ArrowRight: 1,
	ArrowLeft: -1,
};

interface ChunkerExplainerProps {
	chunker: ChunkerName | null;
	onClose: () => void;
	onUseChunker: (chunker: ChunkerName) => void;
}

const chunkColor = (chunk: number) =>
	`var(--chunk-color-${chunk % CHUNK_COLOR_COUNT})`;

const presenceAttribute = (isPresent: boolean | undefined) =>
	isPresent ? "" : undefined;

function VectorBars({ text }: { text: string }) {
	return (
		<span className="scene-vector" aria-hidden="true">
			{vectorBars(text, SENTENCE_VECTOR_SHAPE).map((bar) => (
				<span key={bar.key} style={{ height: `${bar.heightPercent}%` }} />
			))}
		</span>
	);
}

function LaneCells({
	laneCount,
	activeLanes,
}: {
	laneCount: number;
	activeLanes: (lane: number) => boolean;
}) {
	return laneNumbers(laneCount).map((lane) => (
		<span
			key={`lane-${lane}`}
			className="lane-cell"
			data-lane={lane}
			data-active={presenceAttribute(activeLanes(lane))}
			style={{ "--lane-color": chunkColor(lane) }}
		/>
	));
}

function rowColor(unitChunks: number[]): string {
	if (unitChunks.length === 1) return chunkColor(unitChunks[0]);
	return unitChunks.length > 1 ? "var(--surface-raised)" : "transparent";
}

function RowsStage({ scene, step }: { scene: RowsScene; step: RowsStep }) {
	const chunksByUnitIndex = scene.units.map(
		(unit) => step.units[unit.id]?.chunks ?? [],
	);
	return (
		<>
			<div
				className="scene scene-rows"
				style={{ "--lane-count": scene.chunkCount }}
			>
				{scene.units.map((unit, unitIndex) => {
					const unitState = step.units[unit.id] ?? {};
					const unitChunks = chunksByUnitIndex[unitIndex];
					const previousUnit = scene.units[unitIndex - 1];
					const isJoinedAbove =
						previousUnit !== undefined &&
						step.units[previousUnit.id]?.joinedWithNext === true;
					const isLastUnit = unitIndex === scene.units.length - 1;
					const gapState = step.gaps[unitIndex] ?? {};
					const chunksBelow = chunksByUnitIndex[unitIndex + 1] ?? [];
					const gapStyle: CSSProperties = {
						"--order": unitIndex,
						"--distance": `${(gapState.distance ?? 0) * PERCENT}%`,
						"--threshold": `${(step.threshold ?? 0) * PERCENT}%`,
					};
					return (
						<Fragment key={unit.id}>
							<div
								className="scene-row"
								data-unit={unit.id}
								data-kind={unit.kind}
								data-tone={unitState.tone ?? ""}
								data-joined={presenceAttribute(unitState.joinedWithNext)}
								data-joined-above={presenceAttribute(isJoinedAbove)}
								data-vector={presenceAttribute(unitState.showsVector)}
								style={{
									"--order": unitIndex,
									"--row-color": rowColor(unitChunks),
								}}
							>
								<LaneCells
									laneCount={scene.chunkCount}
									activeLanes={(lane) => unitChunks.includes(lane)}
								/>
								<div className="scene-text">
									<span className="scene-text-inner">{unit.text}</span>
									<VectorBars text={unit.text} />
									<span className="scene-label">{unitState.label ?? ""}</span>
								</div>
							</div>
							{!isLastUnit && (
								<div
									className="scene-gap"
									data-gap={unitIndex}
									data-collapsed={presenceAttribute(unitState.joinedWithNext)}
									data-boundary={presenceAttribute(gapState.showsBoundary)}
									data-measured={presenceAttribute(
										gapState.distance !== undefined,
									)}
									data-cut={presenceAttribute(gapState.isCut)}
									data-labelled={presenceAttribute(Boolean(gapState.label))}
									data-threshold={presenceAttribute(
										step.threshold !== undefined,
									)}
									style={gapStyle}
								>
									<LaneCells
										laneCount={scene.chunkCount}
										activeLanes={(lane) =>
											unitChunks.includes(lane) && chunksBelow.includes(lane)
										}
									/>
									<div className="gap-body">
										<span className="gap-label">{gapState.label ?? ""}</span>
										<span className="gap-track" aria-hidden="true">
											<span className="gap-fill" />
											<span className="gap-threshold" />
										</span>
										<span className="gap-cut">cut</span>
									</div>
								</div>
							)}
						</Fragment>
					);
				})}
			</div>
			<p className="scene-legend">
				<span className="legend-item">
					<span className="legend-lane" aria-hidden="true" />
					Each coloured bar on the left is one chunk. A sentence with two bars
					is in two chunks.
				</span>
			</p>
		</>
	);
}

function StreamStage({
	scene,
	step,
}: {
	scene: StreamScene;
	step: StreamStep;
}) {
	const boundaries = streamBoundaries(scene);
	const cutPositions = new Set(windowEdges(scene.text, scene.windows));
	const visibleWindows = scene.windows.slice(0, step.visibleWindows);
	const visibleEdges = new Set(
		visibleWindows.flatMap((window) => [window.start, window.end]),
	);
	return (
		<>
			<div className="scene scene-stream">
				<p className="stream-text">
					{boundaries.slice(0, -1).map((start, segmentIndex) => {
						const end = boundaries[segmentIndex + 1];
						const coveringWindows = windowsCovering(start, end, visibleWindows);
						const segmentStyle: CSSProperties = {
							"--order": segmentIndex,
							"--segment-color":
								coveringWindows.length === 1
									? chunkColor(coveringWindows[0])
									: "var(--surface-raised)",
							"--overlap-color": chunkColor(coveringWindows.at(-1) ?? 0),
						};
						return (
							<Fragment key={start}>
								{cutPositions.has(start) && (
									<span
										className={`stream-cut${isInsideWord(scene.text, start) ? " is-mid-word" : ""}`}
										data-edge={start}
										data-visible={presenceAttribute(visibleEdges.has(start))}
										aria-hidden="true"
									/>
								)}
								<span
									className="stream-segment"
									data-start={start}
									data-end={end}
									data-windows={coveringWindows.length}
									style={segmentStyle}
								>
									{scene.text.slice(start, end)}
								</span>
							</Fragment>
						);
					})}
				</p>
			</div>
			<p className="scene-legend">
				<span className="legend-item">
					<span className="legend-swatch legend-chunk" aria-hidden="true" />
					One colour per chunk
				</span>
				<span className="legend-item">
					<span className="legend-swatch legend-overlap" aria-hidden="true" />
					Overlap, in two chunks
				</span>
				<span className="legend-item">
					<span className="legend-cut" aria-hidden="true" />
					Cut
				</span>
				<span className="legend-item">
					<span className="legend-cut is-mid-word" aria-hidden="true" />
					Cut inside a word
				</span>
			</p>
		</>
	);
}

function ResultChunks({ explainer }: { explainer: ChunkerExplainerModel }) {
	return (
		<section
			className="explainer-section"
			aria-labelledby="explainer-result-title"
		>
			<h3 className="explainer-section-title" id="explainer-result-title">
				Chunks from this sample
			</h3>
			{explainer.resultNote && <p className="hint">{explainer.resultNote}</p>}
			<ol className="result-chunks">
				{resultChunksOf(explainer).map((chunk, position) => (
					<li
						key={chunk.text}
						className="result-chunk"
						style={{ "--lane-color": chunkColor(position) }}
					>
						<span className="result-chunk-lane" aria-hidden="true" />
						<div className="result-chunk-body">
							<div className="result-chunk-head">
								<span className="result-chunk-title">Chunk {position + 1}</span>
								<span className="preview-chunk-size">
									{formatInt(chunk.text.length)} characters
								</span>
								{chunk.label && (
									<span className="chunk-heading">{chunk.label}</span>
								)}
							</div>
							<p className="result-chunk-text">{chunk.text}</p>
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}

function ExplainerBody({
	explainer,
	onUseChunker,
}: {
	explainer: ChunkerExplainerModel;
	onUseChunker: (chunker: ChunkerName) => void;
}) {
	const info = chunkerInfo(explainer.chunker);
	const { scene } = explainer;
	const stepCount = scene.steps.length;
	const [stepIndex, setStepIndex] = useState(0);
	const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion());
	const [entranceCount, setEntranceCount] = useState(0);
	const isAtEnd = stepIndex === stepCount - 1;
	const step = scene.steps[stepIndex];

	const showStep = (nextStepIndex: number, keepsPlaying: boolean) => {
		setStepIndex(Math.max(0, Math.min(nextStepIndex, stepCount - 1)));
		setIsPlaying(keepsPlaying);
		setEntranceCount((count) => count + 1);
	};

	useEffect(() => {
		if (!isPlaying) return;
		if (isAtEnd) {
			setIsPlaying(false);
			return;
		}
		const stepTimer = window.setTimeout(() => {
			setStepIndex(stepIndex + 1);
			setEntranceCount((count) => count + 1);
		}, STEP_DURATION_MS);
		return () => window.clearTimeout(stepTimer);
	}, [isPlaying, isAtEnd, stepIndex]);

	const togglePlayback = () => {
		if (isPlaying) {
			setIsPlaying(false);
			return;
		}
		showStep(isAtEnd ? 0 : stepIndex, true);
	};

	useEffect(() => {
		const stepWithArrowKeys = (event: globalThis.KeyboardEvent) => {
			const isTyping =
				event.target instanceof Element &&
				event.target.closest("input, select, textarea") !== null;
			const offset = STEP_NAVIGATION_KEYS[event.key];
			if (isTyping || offset === undefined) return;
			setStepIndex(Math.max(0, Math.min(stepIndex + offset, stepCount - 1)));
			setIsPlaying(false);
			setEntranceCount((count) => count + 1);
		};
		document.addEventListener("keydown", stepWithArrowKeys);
		return () => document.removeEventListener("keydown", stepWithArrowKeys);
	}, [stepIndex, stepCount]);

	const playbackState = playbackStateOf(isPlaying, isAtEnd);
	return (
		<div className="drawer-body scroll-visible">
			<p className="explainer-summary">{info.summary}</p>
			<p className="explainer-example">
				<span className="index-chip">Sample document</span>
				<span className="index-chip">{explainer.exampleParameters}</span>
			</p>

			<div className="explainer-stage-card">
				<div
					key={entranceCount}
					className="explainer-caption is-entering"
					aria-live="polite"
				>
					<p className="explainer-step-count">
						Step {stepIndex + 1} of {stepCount}
					</p>
					<h3 className="explainer-caption-title">{step.caption}</h3>
					<p className="explainer-caption-detail">{step.detail}</p>
				</div>
				<div className="explainer-stage">
					{scene.layout === "stream" ? (
						<StreamStage scene={scene} step={scene.steps[stepIndex]} />
					) : (
						<RowsStage scene={scene} step={scene.steps[stepIndex]} />
					)}
				</div>
				<div className="explainer-controls">
					<button
						type="button"
						className="player-button"
						aria-label="Previous step"
						onClick={() => showStep(stepIndex - 1, false)}
					>
						<ArrowLeft aria-hidden="true" />
					</button>
					<button
						type="button"
						className="player-button player-toggle"
						aria-label={`${playbackLabelOf(playbackState)} the animation`}
						onClick={togglePlayback}
					>
						<PlaybackLabel playbackState={playbackState} />
					</button>
					<button
						type="button"
						className="player-button"
						aria-label="Next step"
						onClick={() => showStep(stepIndex + 1, false)}
					>
						<ArrowRight aria-hidden="true" />
					</button>
					<div
						className="step-dots"
						style={{ "--step-duration": `${STEP_DURATION_MS}ms` }}
					>
						{scene.steps.map((step, dotIndex) => {
							const isCurrentStep = dotIndex === stepIndex;
							return (
								<button
									key={`${step.caption}-${isCurrentStep ? entranceCount : 0}`}
									type="button"
									className="step-dot"
									aria-label={`Step ${dotIndex + 1}`}
									aria-current={isCurrentStep ? "step" : undefined}
									data-done={presenceAttribute(dotIndex < stepIndex)}
									data-current={presenceAttribute(isCurrentStep)}
									data-playing={presenceAttribute(isCurrentStep && isPlaying)}
									onClick={() => showStep(dotIndex, false)}
								>
									<span className="step-dot-fill" />
								</button>
							);
						})}
					</div>
				</div>
			</div>

			<div className="explainer-columns">
				<section
					className="explainer-section"
					aria-labelledby="explainer-good-for-title"
				>
					<h3 className="explainer-section-title" id="explainer-good-for-title">
						Good for
					</h3>
					<p>{info.goodFor}</p>
				</section>
				<section
					className="explainer-section"
					aria-labelledby="explainer-caveats-title"
				>
					<h3 className="explainer-section-title" id="explainer-caveats-title">
						Watch out for
					</h3>
					<ul className="explainer-caveats">
						{explainer.watchOutFor.map((caveat) => (
							<li key={caveat}>{caveat}</li>
						))}
					</ul>
				</section>
			</div>

			<ResultChunks explainer={explainer} />

			<div className="explainer-footer">
				<Button
					type="button"
					variant="primary"
					onClick={() => onUseChunker(explainer.chunker)}
				>
					<Check size={14} aria-hidden="true" />
					Use {info.label.toLowerCase()}
				</Button>
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Close</DialogPrimitive.Close>
				</Button>
			</div>
		</div>
	);
}

export function ChunkerExplainer({
	chunker,
	onClose,
	onUseChunker,
}: ChunkerExplainerProps) {
	const [shownChunker, setShownChunker] = useState<ChunkerName | null>(chunker);
	if (chunker !== null && chunker !== shownChunker) setShownChunker(chunker);
	const explainer = shownChunker ? CHUNKER_EXPLAINERS[shownChunker] : null;
	return (
		<DialogPrimitive.Root
			open={chunker !== null}
			onOpenChange={(isOpen) => !isOpen && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className="drawer"
					aria-describedby={undefined}
				>
					{explainer && (
						<div className="drawer-panel">
							<header className="drawer-head">
								<div className="drawer-heading">
									<p className="eyebrow">How it works</p>
									<DialogPrimitive.Title className="drawer-title">
										{chunkerInfo(explainer.chunker).label}
									</DialogPrimitive.Title>
								</div>
								<DialogPrimitive.Close
									className="drawer-close"
									aria-label="Close"
								>
									<X aria-hidden="true" />
								</DialogPrimitive.Close>
							</header>
							<ExplainerBody
								key={explainer.chunker}
								explainer={explainer}
								onUseChunker={onUseChunker}
							/>
						</div>
					)}
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
