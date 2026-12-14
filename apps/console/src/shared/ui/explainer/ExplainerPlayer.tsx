import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	type ExplainerStep,
	stepFillsAt,
	stepIndexAt,
} from "@/shared/lib/explainer-tweens";
import { prefersReducedMotion } from "@/shared/lib/motion";
import {
	type ExplainerScene,
	ExplainerTimeline,
} from "@/shared/ui/explainer/explainer-drawing";
import { ArrowLeftIcon, ArrowRightIcon } from "@/shared/ui/icons";
import {
	PlaybackLabel,
	playbackLabelOf,
	playbackStateOf,
} from "@/shared/ui/PlaybackLabel";

// Going back within this long after a step starts jumps to the step before it.
const RESTART_STEP_WINDOW_MS = 900;

export interface LegendItem {
	label: string;
	color: string;
}

const PIPELINE_META =
	"One example question on the Noctule Corp sample, with default settings. Scores are illustrative.";

const PIPELINE_LEGEND: readonly LegendItem[] = [
	{ label: "The question and model calls", color: "var(--accent-brand)" },
	{ label: "Retrieved passages", color: "var(--accent-diagram)" },
	{ label: "The answer", color: "var(--accent-action)" },
	{ label: "Dropped or deprecated", color: "var(--status-error)" },
];

const fillOf = (fill: number) => `${(fill * 100).toFixed(1)}%`;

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

interface ExplainerPlayerProps {
	scene: ExplainerScene;
	/** The visual approach of the scene, shown as its chip. */
	approach: string;
	/** What the diagram explains, for its accessible name. */
	title: string;
	/** A stable name of the scene, so each step dot keeps its key. */
	sceneKey: string;
	/** The note beside the chip. Defaults to the note of the architecture sample. */
	meta?: ReactNode;
	legend?: readonly LegendItem[];
}

/** Plays one animated explainer scene with its caption, step controls and legend. */
export function ExplainerPlayer({
	scene,
	approach,
	title,
	sceneKey,
	meta = PIPELINE_META,
	legend = PIPELINE_LEGEND,
}: ExplainerPlayerProps) {
	const svgRef = useRef<SVGSVGElement>(null);
	const timelineRef = useRef<ExplainerTimeline | null>(null);
	const fillRefs = useRef<(HTMLSpanElement | null)[]>([]);
	const timeRef = useRef(0);
	const [steps, setSteps] = useState<ExplainerStep[]>([]);
	const [stepIndex, setStepIndex] = useState(0);
	const [isPlaying, setIsPlaying] = useState(false);
	const [isAtEnd, setIsAtEnd] = useState(false);
	const step = steps[stepIndex];

	useEffect(() => {
		const root = svgRef.current;
		if (!root) return;
		root.replaceChildren();
		const timeline = new ExplainerTimeline();
		scene(root, timeline);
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
	}, [scene]);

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
	return (
		<div className="explainer-stage-card architecture-explainer">
			<p className="architecture-explainer-meta">
				<span className="index-chip">{approach}</span>
				<span>{meta}</span>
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
					aria-label={`Animated diagram of ${title}`}
				/>
			</div>
			<div className="explainer-controls">
				<button
					type="button"
					className="player-button"
					aria-label="Previous step"
					onClick={showPrevious}
				>
					<ArrowLeftIcon aria-hidden="true" />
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
					<ArrowRightIcon aria-hidden="true" />
				</button>
				<div className="step-dots">
					{steps.map((dotStep, dotIndex) => (
						<button
							key={`${sceneKey}-${dotStep.at}`}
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
				{legend.map((item) => (
					<li key={item.label} style={{ "--legend-color": item.color }}>
						{item.label}
					</li>
				))}
			</ul>
		</div>
	);
}
