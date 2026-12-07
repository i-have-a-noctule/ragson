import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/shared/lib/motion";
import {
	PlaybackLabel,
	playbackLabelOf,
	playbackStateOf,
} from "@/shared/ui/PlaybackLabel";
import {
	type ExplainerStep,
	stepFillsAt,
	stepIndexAt,
} from "../model/explainer-tweens";
import type { StrategyParameterCatalog } from "../model/strategy-types";
import { ExplainerTimeline } from "./explainer-drawing";
import { pipelineScene } from "./explainer-scene-pipeline";
import { EXPLAINER_SCENES, type ExplainerSceneEntry } from "./explainer-scenes";

const PIPELINE_APPROACH = "Pipeline";

// Going back within this long after a step starts jumps to the step before it.
const RESTART_STEP_WINDOW_MS = 900;

const LEGEND = [
	{ label: "The question and model calls", color: "var(--accent-brand)" },
	{ label: "Retrieved passages", color: "var(--accent-diagram)" },
	{ label: "The answer", color: "var(--accent-action)" },
	{ label: "Dropped or deprecated", color: "var(--status-error)" },
];

const fillOf = (fill: number) => `${(fill * 100).toFixed(1)}%`;

const sceneEntryOf = (catalog: StrategyParameterCatalog): ExplainerSceneEntry =>
	EXPLAINER_SCENES[catalog.strategy] ?? {
		scene: pipelineScene(catalog),
		approach: PIPELINE_APPROACH,
	};

function paintFrame(
	timeline: ExplainerTimeline,
	fills: (HTMLSpanElement | null)[],
	time: number,
) {
	timeline.render(time);
	stepFillsAt(timeline.steps, timeline.total, time).forEach((fill, index) => {
		fills[index]?.style.setProperty("--step-fill", fillOf(fill));
	});
	return {
		stepIndex: stepIndexAt(timeline.steps, time),
		isAtEnd: time >= timeline.total,
	};
}

export function ArchitectureExplainer({
	catalog,
}: {
	catalog: StrategyParameterCatalog;
}) {
	const svgRef = useRef<SVGSVGElement>(null);
	const timelineRef = useRef<ExplainerTimeline | null>(null);
	const fillRefs = useRef<(HTMLSpanElement | null)[]>([]);
	const timeRef = useRef(0);
	const [steps, setSteps] = useState<ExplainerStep[]>([]);
	const [stepIndex, setStepIndex] = useState(0);
	const [isPlaying, setIsPlaying] = useState(false);
	const [isAtEnd, setIsAtEnd] = useState(false);
	const { approach } = sceneEntryOf(catalog);
	const step = steps[stepIndex];

	useEffect(() => {
		const root = svgRef.current;
		if (!root) return;
		root.replaceChildren();
		const timeline = new ExplainerTimeline();
		sceneEntryOf(catalog).scene(root, timeline);
		timeline.seal();
		timelineRef.current = timeline;
		const startsPlaying = !prefersReducedMotion();
		const start = startsPlaying ? 0 : timeline.total;
		timeRef.current = start;
		const frame = paintFrame(timeline, [], start);
		setSteps([...timeline.steps]);
		setStepIndex(frame.stepIndex);
		setIsAtEnd(frame.isAtEnd);
		setIsPlaying(startsPlaying);
	}, [catalog]);

	useEffect(() => {
		if (!isPlaying) return;
		let frameRequest = 0;
		let previousNow = performance.now();
		const advance = (now: number) => {
			const timeline = timelineRef.current;
			if (!timeline) return;
			const time = Math.min(
				timeline.total,
				timeRef.current + now - previousNow,
			);
			previousNow = now;
			timeRef.current = time;
			const frame = paintFrame(timeline, fillRefs.current, time);
			setStepIndex(frame.stepIndex);
			setIsAtEnd(frame.isAtEnd);
			if (frame.isAtEnd) {
				setIsPlaying(false);
				return;
			}
			frameRequest = requestAnimationFrame(advance);
		};
		frameRequest = requestAnimationFrame(advance);
		return () => cancelAnimationFrame(frameRequest);
	}, [isPlaying]);

	const seek = (time: number) => {
		const timeline = timelineRef.current;
		if (!timeline) return;
		const clamped = Math.max(0, Math.min(timeline.total, time));
		timeRef.current = clamped;
		const frame = paintFrame(timeline, fillRefs.current, clamped);
		setStepIndex(frame.stepIndex);
		setIsAtEnd(frame.isAtEnd);
	};

	const showStep = (index: number) => {
		setIsPlaying(false);
		const target = steps[index];
		if (target) seek(target.at + 1);
		else seek(timelineRef.current?.total ?? 0);
	};

	const showPrevious = () => {
		const current = steps[stepIndex];
		const restartsCurrent =
			current !== undefined &&
			timeRef.current - current.at > RESTART_STEP_WINDOW_MS;
		showStep(restartsCurrent ? stepIndex : Math.max(0, stepIndex - 1));
	};

	const togglePlayback = () => {
		if (isPlaying) {
			setIsPlaying(false);
			return;
		}
		if (isAtEnd) seek(0);
		setIsPlaying(true);
	};

	const attachFill = (index: number) => (node: HTMLSpanElement | null) => {
		fillRefs.current[index] = node;
		const timeline = timelineRef.current;
		if (!node || !timeline) return;
		const fill = stepFillsAt(timeline.steps, timeline.total, timeRef.current)[
			index
		];
		node.style.setProperty("--step-fill", fillOf(fill ?? 0));
	};

	const playbackState = playbackStateOf(isPlaying, isAtEnd);
	const strategyLabel = catalog.label;
	return (
		<div className="explainer-stage-card architecture-explainer">
			<p className="architecture-explainer-meta">
				<span className="index-chip">{approach}</span>
				<span>
					One example question on the Noctule Corp sample, with default
					settings. Scores are illustrative.
				</span>
			</p>
			<div
				key={stepIndex}
				className="explainer-caption is-entering"
				aria-live="polite"
			>
				<p className="explainer-step-count">
					Step {stepIndex + 1} of {steps.length || 1}
				</p>
				<h3 className="explainer-caption-title">{step?.title ?? ""}</h3>
				<p className="explainer-caption-detail">{step?.body ?? ""}</p>
			</div>
			<div className="architecture-explainer-stage scroll-visible">
				<svg
					ref={svgRef}
					viewBox="0 0 960 460"
					role="img"
					aria-label={`Animated diagram of how ${strategyLabel} answers a question`}
				/>
			</div>
			<div className="explainer-controls">
				<button
					type="button"
					className="player-button"
					aria-label="Previous step"
					onClick={showPrevious}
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
					onClick={() => showStep(stepIndex + 1)}
				>
					<ArrowRight aria-hidden="true" />
				</button>
				<div className="step-dots">
					{steps.map((dotStep, dotIndex) => (
						<button
							key={`${catalog.strategy}-${dotStep.at}`}
							type="button"
							className="step-dot"
							aria-label={`Step ${dotIndex + 1}: ${dotStep.title}`}
							aria-current={dotIndex === stepIndex ? "step" : undefined}
							onClick={() => showStep(dotIndex)}
						>
							<span className="step-dot-fill" ref={attachFill(dotIndex)} />
						</button>
					))}
				</div>
			</div>
			<ul className="architecture-explainer-legend">
				{LEGEND.map((item) => (
					<li key={item.label} style={{ "--legend-color": item.color }}>
						{item.label}
					</li>
				))}
			</ul>
		</div>
	);
}
