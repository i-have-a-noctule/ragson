import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type CSSProperties, Fragment, type KeyboardEvent, useEffect, useState } from 'react';
import { PlaybackLabel, playbackLabelOf, playbackStateOf } from '@/components/shared/PlaybackLabel';
import {
	CHUNKER_EXPLAINERS,
	type ChunkerExplainer as ChunkerExplainerModel,
	type ResultChunk,
	type RowsScene,
	type RowsStep,
	type StreamScene,
	type StreamStep,
	type TextWindow,
	isInsideWord,
	windowEdges,
} from '@/lib/chunkerScenes';
import { chunkerInfo } from '@/lib/chunking';
import { formatInt } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import type { ChunkerName } from '@/lib/schemas';

const STEP_DURATION_MS = 4200;
const PERCENT = 100;
const VECTOR_BAR_COUNT = 6;
const VECTOR_BAR_MIN_PERCENT = 25;
const VECTOR_BAR_RANGE_PERCENT = 75;
const VECTOR_SAMPLE_STRIDE = 7;
const CHUNK_COLOR_COUNT = 6;
const STEP_NAVIGATION_KEYS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

type CustomProperties = CSSProperties & Record<`--${string}`, string | number>;

interface ChunkerExplainerProps {
	chunker: ChunkerName | null;
	onClose: () => void;
	onUseChunker: (chunker: ChunkerName) => void;
}

const chunkColor = (chunk: number) => `var(--chunk-color-${chunk % CHUNK_COLOR_COUNT})`;

const presenceAttribute = (isPresent: boolean | undefined) => (isPresent ? '' : undefined);

function VectorBars({ text }: { text: string }) {
	return (
		<span className="scene-vector" aria-hidden="true">
			{Array.from({ length: VECTOR_BAR_COUNT }, (_, barIndex) => {
				const characterCode = text.charCodeAt((barIndex * VECTOR_SAMPLE_STRIDE) % text.length);
				return <span key={barIndex} style={{ height: `${VECTOR_BAR_MIN_PERCENT + (characterCode % VECTOR_BAR_RANGE_PERCENT)}%` }} />;
			})}
		</span>
	);
}

function LaneCells({ laneCount, activeLanes }: { laneCount: number; activeLanes: (lane: number) => boolean }) {
	return Array.from({ length: laneCount }, (_, lane) => (
		<span
			key={lane}
			className="lane-cell"
			data-lane={lane}
			data-active={presenceAttribute(activeLanes(lane))}
			style={{ '--lane-color': chunkColor(lane) } as CustomProperties}
		/>
	));
}

function rowColor(unitChunks: number[]): string {
	if (unitChunks.length === 1) return chunkColor(unitChunks[0]);
	return unitChunks.length > 1 ? 'var(--surface-raised)' : 'transparent';
}

function RowsStage({ scene, step }: { scene: RowsScene; step: RowsStep }) {
	const chunksByUnitIndex = scene.units.map((unit) => step.units[unit.id]?.chunks ?? []);
	return (
		<>
			<div className="scene scene-rows" style={{ '--lane-count': scene.chunkCount } as CustomProperties}>
				{scene.units.map((unit, unitIndex) => {
					const unitState = step.units[unit.id] ?? {};
					const unitChunks = chunksByUnitIndex[unitIndex];
					const previousUnit = scene.units[unitIndex - 1];
					const isJoinedAbove = previousUnit !== undefined && step.units[previousUnit.id]?.joinedWithNext === true;
					const isLastUnit = unitIndex === scene.units.length - 1;
					const gapState = step.gaps[unitIndex] ?? {};
					const chunksBelow = chunksByUnitIndex[unitIndex + 1] ?? [];
					const gapStyle: CustomProperties = {
						'--order': unitIndex,
						'--distance': `${(gapState.distance ?? 0) * PERCENT}%`,
						'--threshold': `${(step.threshold ?? 0) * PERCENT}%`,
					};
					return (
						<Fragment key={unit.id}>
							<div
								className="scene-row"
								data-unit={unit.id}
								data-kind={unit.kind}
								data-tone={unitState.tone ?? ''}
								data-joined={presenceAttribute(unitState.joinedWithNext)}
								data-joined-above={presenceAttribute(isJoinedAbove)}
								data-vector={presenceAttribute(unitState.showsVector)}
								style={{ '--order': unitIndex, '--row-color': rowColor(unitChunks) } as CustomProperties}
							>
								<LaneCells laneCount={scene.chunkCount} activeLanes={(lane) => unitChunks.includes(lane)} />
								<div className="scene-text">
									<span className="scene-text-inner">{unit.text}</span>
									<VectorBars text={unit.text} />
									<span className="scene-label">{unitState.label ?? ''}</span>
								</div>
							</div>
							{!isLastUnit && (
								<div
									className="scene-gap"
									data-gap={unitIndex}
									data-collapsed={presenceAttribute(unitState.joinedWithNext)}
									data-boundary={presenceAttribute(gapState.showsBoundary)}
									data-measured={presenceAttribute(gapState.distance !== undefined)}
									data-cut={presenceAttribute(gapState.isCut)}
									data-labelled={presenceAttribute(Boolean(gapState.label))}
									data-threshold={presenceAttribute(step.threshold !== undefined)}
									style={gapStyle}
								>
									<LaneCells
										laneCount={scene.chunkCount}
										activeLanes={(lane) => unitChunks.includes(lane) && chunksBelow.includes(lane)}
									/>
									<div className="gap-body">
										<span className="gap-label">{gapState.label ?? ''}</span>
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
					Each coloured bar on the left is one chunk. A sentence with two bars is in two chunks.
				</span>
			</p>
		</>
	);
}

function streamBoundaries(scene: StreamScene): number[] {
	const edges = scene.windows.flatMap((window) => [window.start, window.end]);
	return [...new Set([0, ...edges, scene.text.length])].sort((first, second) => first - second);
}

function windowsCovering(start: number, end: number, windows: TextWindow[]): number[] {
	return windows.flatMap((window, windowIndex) => (window.start <= start && window.end >= end ? [windowIndex] : []));
}

function StreamStage({ scene, step }: { scene: StreamScene; step: StreamStep }) {
	const boundaries = streamBoundaries(scene);
	const cutPositions = new Set(windowEdges(scene.text, scene.windows));
	const visibleWindows = scene.windows.slice(0, step.visibleWindows);
	const visibleEdges = new Set(visibleWindows.flatMap((window) => [window.start, window.end]));
	return (
		<>
			<div className="scene scene-stream">
				<p className="stream-text">
					{boundaries.slice(0, -1).map((start, segmentIndex) => {
						const end = boundaries[segmentIndex + 1];
						const coveringWindows = windowsCovering(start, end, visibleWindows);
						const segmentStyle: CustomProperties = {
							'--order': segmentIndex,
							'--segment-color': coveringWindows.length === 1 ? chunkColor(coveringWindows[0]) : 'var(--surface-raised)',
							'--overlap-color': chunkColor(coveringWindows.at(-1) ?? 0),
						};
						return (
							<Fragment key={start}>
								{cutPositions.has(start) && (
									<span
										className={`stream-cut${isInsideWord(scene.text, start) ? ' is-mid-word' : ''}`}
										data-edge={start}
										data-visible={presenceAttribute(visibleEdges.has(start))}
										aria-hidden="true"
									/>
								)}
								<span className="stream-segment" data-start={start} data-end={end} data-windows={coveringWindows.length} style={segmentStyle}>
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

function resultChunksOf(explainer: ChunkerExplainerModel): ResultChunk[] {
	const { scene } = explainer;
	if (scene.layout === 'rows') return scene.resultChunks;
	return scene.windows.map((window) => ({ text: scene.text.slice(window.start, window.end).trim() }));
}

function ResultChunks({ explainer }: { explainer: ChunkerExplainerModel }) {
	return (
		<section className="explainer-section" aria-labelledby="explainer-result-title">
			<h3 className="explainer-section-title" id="explainer-result-title">
				Chunks from this sample
			</h3>
			{explainer.resultNote && <p className="hint">{explainer.resultNote}</p>}
			<ol className="result-chunks">
				{resultChunksOf(explainer).map((chunk, position) => (
					<li key={position} className="result-chunk" style={{ '--lane-color': chunkColor(position) } as CustomProperties}>
						<span className="result-chunk-lane" aria-hidden="true" />
						<div className="result-chunk-body">
							<div className="result-chunk-head">
								<span className="result-chunk-title">Chunk {position + 1}</span>
								<span className="preview-chunk-size">{formatInt(chunk.text.length)} characters</span>
								{chunk.label && <span className="chunk-heading">{chunk.label}</span>}
							</div>
							<p className="result-chunk-text">{chunk.text}</p>
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}

function ExplainerBody({ explainer, onUseChunker }: { explainer: ChunkerExplainerModel; onUseChunker: (chunker: ChunkerName) => void }) {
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
			setStepIndex((current) => current + 1);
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

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const isTyping = (event.target as Element).closest('input, select, textarea') !== null;
		const offset = STEP_NAVIGATION_KEYS[event.key];
		if (isTyping || offset === undefined) return;
		showStep(stepIndex + offset, false);
	};

	const playbackState = playbackStateOf(isPlaying, isAtEnd);
	return (
		<div className="drawer-body" onKeyDown={handleKeyDown}>
			<p className="explainer-summary">{info.summary}</p>
			<p className="explainer-example">
				<span className="index-chip">Sample document</span>
				<span className="index-chip">{explainer.exampleParameters}</span>
			</p>

			<div className="explainer-stage-card">
				<div key={entranceCount} className="explainer-caption is-entering" aria-live="polite">
					<p className="explainer-step-count">
						Step {stepIndex + 1} of {stepCount}
					</p>
					<h3 className="explainer-caption-title">{step.caption}</h3>
					<p className="explainer-caption-detail">{step.detail}</p>
				</div>
				<div className="explainer-stage">
					{scene.layout === 'stream' ? (
						<StreamStage scene={scene} step={scene.steps[stepIndex]} />
					) : (
						<RowsStage scene={scene} step={scene.steps[stepIndex]} />
					)}
				</div>
				<div className="explainer-controls">
					<button type="button" className="player-button" aria-label="Previous step" onClick={() => showStep(stepIndex - 1, false)}>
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
					<button type="button" className="player-button" aria-label="Next step" onClick={() => showStep(stepIndex + 1, false)}>
						<ArrowRight aria-hidden="true" />
					</button>
					<div className="step-dots" style={{ '--step-duration': `${STEP_DURATION_MS}ms` } as CustomProperties}>
						{scene.steps.map((_, dotIndex) => (
							<button
								key={`${dotIndex}-${dotIndex === stepIndex ? entranceCount : 0}`}
								type="button"
								className="step-dot"
								aria-label={`Step ${dotIndex + 1}`}
								aria-current={dotIndex === stepIndex ? 'step' : undefined}
								data-done={presenceAttribute(dotIndex < stepIndex)}
								data-current={presenceAttribute(dotIndex === stepIndex)}
								data-playing={presenceAttribute(dotIndex === stepIndex && isPlaying)}
								onClick={() => showStep(dotIndex, false)}
							>
								<span className="step-dot-fill" />
							</button>
						))}
					</div>
				</div>
			</div>

			<div className="explainer-columns">
				<section className="explainer-section" aria-labelledby="explainer-good-for-title">
					<h3 className="explainer-section-title" id="explainer-good-for-title">
						Good for
					</h3>
					<p>{info.goodFor}</p>
				</section>
				<section className="explainer-section" aria-labelledby="explainer-caveats-title">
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
				<button type="button" className="btn btn-primary" onClick={() => onUseChunker(explainer.chunker)}>
					Use {info.label.toLowerCase()}
				</button>
				<DialogPrimitive.Close className="btn btn-quiet">Close</DialogPrimitive.Close>
			</div>
		</div>
	);
}

export function ChunkerExplainer({ chunker, onClose, onUseChunker }: ChunkerExplainerProps) {
	const [shownChunker, setShownChunker] = useState<ChunkerName | null>(chunker);
	if (chunker !== null && chunker !== shownChunker) setShownChunker(chunker);
	const explainer = shownChunker ? CHUNKER_EXPLAINERS[shownChunker] : null;
	return (
		<DialogPrimitive.Root open={chunker !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content className="drawer" aria-describedby={undefined}>
					{explainer && (
						<div className="drawer-panel">
							<header className="drawer-head">
								<div className="drawer-heading">
									<p className="eyebrow">How it works</p>
									<DialogPrimitive.Title className="drawer-title">{chunkerInfo(explainer.chunker).label}</DialogPrimitive.Title>
								</div>
								<DialogPrimitive.Close className="drawer-close" aria-label="Close">
									<X aria-hidden="true" />
								</DialogPrimitive.Close>
							</header>
							<ExplainerBody key={explainer.chunker} explainer={explainer} onUseChunker={onUseChunker} />
						</div>
					)}
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
