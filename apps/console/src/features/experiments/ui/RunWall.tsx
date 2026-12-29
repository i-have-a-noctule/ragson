import { useEffect, useRef, useState } from "react";
import { formatPercent, formatSeconds } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Columns2Icon, GaugeIcon, PlayIcon } from "@/shared/ui/icons";
import type {
	EvaluationCaseResult,
	Experiment,
	ScoringRule,
} from "../model/experiment-types";
import { qualityOf } from "../model/run-quality";
import {
	difficultyGroupsOf,
	hardestFirst,
	isSettled,
	latestSharedQuestion,
	runOfContender,
	WALL_PHASE_LABELS,
	type WallPhase,
	type WallRow,
	wallPhaseOf,
} from "../model/run-wall";
import { AnswerText } from "./AnswerText";

const HOLD_MS = 4000;
const LEGEND: readonly WallPhase[] = [
	"queued",
	"running",
	"right",
	"wrong",
	"failed",
];
/** A group of fewer questions has no room for words under its squares. */
const ROOM_FOR_WORDS = 8;

/** A value that changes at most once in each interval, so an answer on show can be read. */
function useHeld<Value>(value: Value, holdMs: number): Value {
	const [held, setHeld] = useState(value);
	const latest = useRef(value);
	useEffect(() => {
		latest.current = value;
	}, [value]);
	useEffect(() => {
		const timer = window.setInterval(() => setHeld(latest.current), holdMs);
		return () => window.clearInterval(timer);
	}, [holdMs]);
	return held;
}

function Legend() {
	return (
		<div className="run-wall-legend">
			<span>
				One square is one answer. Select a column to read its question.
			</span>
			<ul>
				{LEGEND.map((phase) => (
					<li key={phase}>
						<i className="run-wall-cell" data-phase={phase} />
						{WALL_PHASE_LABELS[phase]}
					</li>
				))}
			</ul>
		</div>
	);
}

/** One full-width row for each contender, so a long answer has room to be read. */
function QuestionAnswers({
	title,
	caseResult,
	rows,
	rule,
	names,
	onCompare,
	onFollow,
}: {
	title: string;
	caseResult: EvaluationCaseResult;
	rows: readonly WallRow[];
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	onCompare: () => void;
	/** Back to the newest question; missing while the wall already follows the run. */
	onFollow: (() => void) | null;
}) {
	return (
		<div className="run-wall-detail">
			<header>
				<span className="run-wall-eyebrow">{title}</span>
				<div className="run-wall-actions">
					{onFollow && (
						<Button type="button" variant="text" onClick={onFollow}>
							<PlayIcon size={14} aria-hidden="true" />
							Follow the run
						</Button>
					)}
					<Button type="button" variant="text" onClick={onCompare}>
						<Columns2Icon size={14} aria-hidden="true" />
						Read the full answers
					</Button>
				</div>
			</header>
			<h3>{caseResult.case.question}</h3>
			{caseResult.case.expected_answer && (
				<p className="run-wall-expected">
					<span>
						<GaugeIcon size={14} aria-hidden="true" />
						Expected answer
					</span>
					{caseResult.case.expected_answer}
				</p>
			)}
			<ul className="run-wall-answers">
				{rows.map(({ contenderId }) => {
					const run = runOfContender(caseResult, contenderId);
					const phase = wallPhaseOf(run, rule);
					const quality = run && isSettled(phase) ? qualityOf(run, rule) : null;
					const latencyMs = run?.result?.latency_ms;
					return (
						<li key={contenderId}>
							<div className="run-wall-answer-head">
								<strong>{names.get(contenderId)}</strong>
								<span className="run-wall-outcome" data-phase={phase}>
									{WALL_PHASE_LABELS[phase]}
									{rule === "judge" &&
										quality !== null &&
										phase !== "failed" &&
										` ${formatPercent(quality)}`}
								</span>
								{latencyMs !== undefined && (
									<span className="mc-mono">{formatSeconds(latencyMs)}</span>
								)}
							</div>
							<div className="run-wall-answer scroll-visible">
								{run?.result?.answer ? (
									<AnswerText text={run.result.answer} />
								) : (
									<p data-failed={phase === "failed" || undefined}>
										{phase === "failed"
											? (run?.error ?? "The run recorded no error message.")
											: `${WALL_PHASE_LABELS[phase]}. No answer yet.`}
									</p>
								)}
							</div>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

interface RunWallProps {
	experiment: Experiment;
	rows: readonly WallRow[];
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	/** The run ended: the columns move into the order of the hardest question first. */
	isSorted: boolean;
	onCompare: (caseId: string) => void;
}

/** Every answer of a run as one square that lights up when it is scored, a row for each contender. */
export function RunWall({
	experiment,
	rows,
	rule,
	names,
	isSorted,
	onCompare,
}: RunWallProps) {
	const { cases } = experiment;
	const [picked, setPicked] = useState<number | null>(null);
	const order = isSorted
		? hardestFirst(rows)
		: cases.map((_, position) => position);
	const newest = useHeld(latestSharedQuestion(rows), HOLD_MS);
	const automatic = isSorted ? (order[0] ?? 0) : newest;
	const shown = picked ?? automatic;
	const placeOf = new Map(order.map((position, place) => [position, place]));
	const shownPlace = placeOf.get(shown) ?? 0;
	const shownCase = cases[shown];
	const pickPlace = (place: number, board: HTMLElement | null) => {
		const next = Math.min(cases.length - 1, Math.max(0, place));
		setPicked(order[next] ?? 0);
		board?.querySelectorAll("button")[next]?.focus();
	};
	return (
		<section className="run-wall" aria-label="Every answer of this run">
			<Legend />
			<div className="run-wall-scroll">
				<div className="run-wall-board" style={{ "--questions": cases.length }}>
					{rows.map((row) => (
						<div key={row.contenderId} className="run-wall-row">
							<strong className="run-wall-name">
								{names.get(row.contenderId)}
							</strong>
							<div className="run-wall-cells">
								{row.phases.map((phase, position) => (
									<span
										key={cases[position]?.case.case_id}
										className="run-wall-cell"
										data-phase={phase}
										style={{
											"--move": (placeOf.get(position) ?? position) - position,
										}}
									/>
								))}
							</div>
							<span className="run-wall-tally">
								<b>{row.right}</b> right of {row.finished}
							</span>
						</div>
					))}
					<div className="run-wall-columns">
						{order.map((position, place) => (
							<button
								key={cases[position]?.case.case_id}
								type="button"
								tabIndex={place === shownPlace ? 0 : -1}
								aria-pressed={position === shown}
								aria-label={`${cases[position]?.case.question} ${rows.map((row) => `${names.get(row.contenderId)}: ${WALL_PHASE_LABELS[row.phases[position] ?? "queued"]}`).join(", ")}`}
								onClick={() => setPicked(position)}
								onKeyDown={(event) => {
									const step =
										event.key === "ArrowRight"
											? 1
											: event.key === "ArrowLeft"
												? -1
												: 0;
									if (step === 0) return;
									event.preventDefault();
									pickPlace(place + step, event.currentTarget.parentElement);
								}}
							/>
						))}
					</div>
					<div className="run-wall-axis" aria-hidden="true">
						{isSorted ? (
							difficultyGroupsOf(rows).map(({ right, count }) => (
								<span key={right} style={{ "--count": count }}>
									{count >= ROOM_FOR_WORDS
										? `${right} right: ${count} questions`
										: right}
								</span>
							))
						) : (
							<>
								<span>First question</span>
								<span>Last question</span>
							</>
						)}
					</div>
				</div>
			</div>
			{shownCase && (
				<QuestionAnswers
					title={
						picked !== null
							? "The question you selected"
							: isSorted
								? "The hardest question"
								: "The newest question that every contender finished"
					}
					caseResult={shownCase}
					rows={rows}
					rule={rule}
					names={names}
					onCompare={() => onCompare(shownCase.case.case_id)}
					onFollow={picked !== null && !isSorted ? () => setPicked(null) : null}
				/>
			)}
		</section>
	);
}
