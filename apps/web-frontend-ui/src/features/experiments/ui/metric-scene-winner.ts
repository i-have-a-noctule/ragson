import { formatPercent, formatSeconds } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	decideSampleCase,
	SAMPLE_CLEAR_CASE,
	SAMPLE_CLOSE_CASE,
	SAMPLE_DUEL_RECORD,
	type SampleCaseDecision,
	type SampleRun,
	winRateOf,
} from "../model/metric-explainer-sample";
import {
	METRIC_EXPLAINERS,
	PAIRING_RESULT_TEXT,
} from "../model/metric-explainers";
import {
	EVEN_WIN_RATE_BAND,
	pairingResultOf,
	QUALITY_MARGIN,
} from "../model/win-rate-matrix";
import { scoreReadout } from "./metric-scene-parts";

const FIRST_CONTENDER = "Simple";
const SECOND_CONTENDER = "Hybrid";
const PERCENTAGE_POINTS = 100;
const EVEN_WIN_RATE = 0.5;
const NAME_LEFT = 24;
const BAR_LEFT = 140;
const BAR_WIDTH = 360;
const BAR_HEIGHT = 10;
const LANE_PITCH = 28;
const MARKER_RADIUS = 7;
const OUTCOME_LEFT = 560;
const CLEAR_CASE_TOP = 70;
const CLOSE_CASE_TOP = 180;
const WIN_RATE_TOP = 300;
const WIN_RATE_WIDTH = 600;
const CLOSE_STEP_AT = 3600;
const TIE_BREAK_STEP_AT = 5600;
const WIN_RATE_STEP_AT = 7600;
const EVEN_BAND_STEP_AT = 9800;

const pointsOf = (fraction: number) =>
	Math.round(Math.abs(fraction) * PERCENTAGE_POINTS);

const winnerNameOf = (decision: SampleCaseDecision) =>
	decision.winner === "first"
		? FIRST_CONTENDER
		: decision.winner === "second"
			? SECOND_CONTENDER
			: null;

interface CaseLanes {
	outcome: SVGTextElement;
	reason: SVGTextElement;
	latencies: SVGGElement;
}

function drawCase(
	timeline: ExplainerTimeline,
	parent: Element,
	top: number,
	title: string,
	runs: { first: SampleRun; second: SampleRun },
	at: number,
): CaseLanes {
	const node = hidden(group(parent, 0, top));
	label(node, NAME_LEFT, 0, title, "diagram-kind", {
		style: `fill:${COLOR.subtle}`,
	});
	label(node, BAR_LEFT + BAR_WIDTH, 0, "CORRECT", "diagram-kind", {
		style: `fill:${COLOR.subtle}`,
		"text-anchor": "end",
	});
	const latencies = hidden(group(node));
	[
		{ name: FIRST_CONTENDER, run: runs.first },
		{ name: SECOND_CONTENDER, run: runs.second },
	].forEach(({ name, run }, index) => {
		const laneY = 22 + index * LANE_PITCH;
		label(node, NAME_LEFT, laneY + 9, name, "diagram-label-sm");
		box(node, BAR_LEFT, laneY, BAR_WIDTH, BAR_HEIGHT, BAR_HEIGHT / 2, {
			class: "diagram-track",
		});
		const fill = box(node, BAR_LEFT, laneY, 0, BAR_HEIGHT, BAR_HEIGHT / 2, {
			fill: COLOR.strong,
		});
		const score = label(
			node,
			BAR_LEFT + BAR_WIDTH + 12,
			laneY + 9,
			"",
			"diagram-score",
		);
		timeline.to(
			fill,
			{ width: [0, run.correct * BAR_WIDTH] },
			at + 300,
			800,
			"out",
		);
		timeline.to(score, { count: [0, run.correct] }, at + 300, 800, "out", {
			format: formatPercent,
		});
		label(
			latencies,
			OUTCOME_LEFT,
			laneY + 9,
			formatSeconds(run.latencyMs),
			"diagram-score",
		);
	});
	const outcome = label(node, OUTCOME_LEFT + 80, 31, "", "diagram-label");
	const reason = label(node, OUTCOME_LEFT + 80, 49, "", "diagram-mono-sm");
	timeline.show(node, at, 450, 6);
	return { outcome, reason, latencies };
}

function announce(
	timeline: ExplainerTimeline,
	lanes: CaseLanes,
	at: number,
	outcome: string,
	reason: string,
) {
	timeline.to(lanes.outcome, { text: ["", outcome] }, at, 0);
	timeline.to(lanes.reason, { text: ["", reason] }, at, 0);
}

function drawWinRate(
	timeline: ExplainerTimeline,
	parent: Element,
	winRate: number,
) {
	const node = hidden(group(parent, NAME_LEFT, WIN_RATE_TOP));
	label(
		node,
		0,
		0,
		`WIN RATE OF ${FIRST_CONTENDER.toUpperCase()}`,
		"diagram-kind",
		{
			style: `fill:${COLOR.subtle}`,
		},
	);
	box(node, 0, 16, WIN_RATE_WIDTH, BAR_HEIGHT, BAR_HEIGHT / 2, {
		class: "diagram-track",
	});
	const band = hidden(
		box(
			node,
			(EVEN_WIN_RATE - EVEN_WIN_RATE_BAND) * WIN_RATE_WIDTH,
			10,
			EVEN_WIN_RATE_BAND * 2 * WIN_RATE_WIDTH,
			BAR_HEIGHT + 12,
			4,
			{ fill: COLOR.raised, stroke: COLOR.strongBorder, "stroke-width": 1 },
		),
	);
	const bandLabel = hidden(
		label(node, EVEN_WIN_RATE * WIN_RATE_WIDTH, 52, "even", "diagram-mono-sm", {
			"text-anchor": "middle",
		}),
	);
	const marker = hidden(group(node, 0, 21));
	box(
		marker,
		-MARKER_RADIUS,
		-MARKER_RADIUS,
		MARKER_RADIUS * 2,
		MARKER_RADIUS * 2,
		MARKER_RADIUS,
		{
			fill: COLOR.strong,
		},
	);
	const result = label(node, WIN_RATE_WIDTH + 24, 26, "", "diagram-label");
	timeline.show(node, WIN_RATE_STEP_AT, 450, 6);
	timeline.show(marker, WIN_RATE_STEP_AT + 300, 300);
	timeline.to(
		marker,
		{ x: [0, winRate * WIN_RATE_WIDTH] },
		WIN_RATE_STEP_AT + 300,
		1000,
		"out",
	);
	timeline.show(band, EVEN_BAND_STEP_AT, 450);
	timeline.show(bandLabel, EVEN_BAND_STEP_AT, 450);
	const isClearWin = pairingResultOf(winRate) === "win";
	timeline.to(
		result,
		{ text: ["", PAIRING_RESULT_TEXT[pairingResultOf(winRate)]] },
		EVEN_BAND_STEP_AT + 500,
		0,
	);
	if (isClearWin)
		timeline.to(
			result,
			{ fill: [COLOR.strong, COLOR.question] },
			EVEN_BAND_STEP_AT + 500,
			400,
		);
}

export const winnerScene: ExplainerScene = (root, timeline) => {
	label(root, 24, 30, "DUEL", "diagram-caption");
	label(root, 936, 30, "HOW WE PICK A WINNER", "diagram-caption", {
		"text-anchor": "end",
	});
	const marginPoints = pointsOf(QUALITY_MARGIN);

	timeline.step(
		0,
		"Two contenders answer the same case",
		`The judge scores both answers. When the Correct scores differ by ${marginPoints} points or more, the better answer wins the case.`,
	);
	const clearDecision = decideSampleCase(
		SAMPLE_CLEAR_CASE.first,
		SAMPLE_CLEAR_CASE.second,
	);
	const clearLanes = drawCase(
		timeline,
		root,
		CLEAR_CASE_TOP,
		"CASE 1",
		SAMPLE_CLEAR_CASE,
		200,
	);
	const clearGap = pointsOf(
		SAMPLE_CLEAR_CASE.first.correct - SAMPLE_CLEAR_CASE.second.correct,
	);
	announce(
		timeline,
		clearLanes,
		1800,
		`${winnerNameOf(clearDecision)} wins`,
		`gap ${clearGap} points ≥ ${marginPoints}: decided on the answer`,
	);

	timeline.step(
		CLOSE_STEP_AT,
		"A small gap is not a win",
		`Here the gap is under ${marginPoints} points. The judge cannot tell answers this close apart, so the quality does not decide.`,
	);
	const closeDecision = decideSampleCase(
		SAMPLE_CLOSE_CASE.first,
		SAMPLE_CLOSE_CASE.second,
	);
	const closeLanes = drawCase(
		timeline,
		root,
		CLOSE_CASE_TOP,
		"CASE 2",
		SAMPLE_CLOSE_CASE,
		CLOSE_STEP_AT,
	);
	const closeGap = pointsOf(
		SAMPLE_CLOSE_CASE.first.correct - SAMPLE_CLOSE_CASE.second.correct,
	);
	timeline.to(
		closeLanes.reason,
		{ text: ["", `gap ${closeGap} points < ${marginPoints}`] },
		CLOSE_STEP_AT + 1400,
		0,
	);

	timeline.step(
		TIE_BREAK_STEP_AT,
		"The tie-break decides",
		"The faster answer wins the case. You can switch the tie-break to cost. A case that the judge could not score is left out.",
	);
	timeline.show(closeLanes.latencies, TIE_BREAK_STEP_AT, 450);
	announce(
		timeline,
		closeLanes,
		TIE_BREAK_STEP_AT + 600,
		`${winnerNameOf(closeDecision)} wins`,
		"decided on latency",
	);

	const winRate = winRateOf(SAMPLE_DUEL_RECORD);
	const { wins, even, losses } = SAMPLE_DUEL_RECORD;
	timeline.step(
		WIN_RATE_STEP_AT,
		"Add up every case",
		`Over ${wins + even + losses} judged cases, ${FIRST_CONTENDER} wins ${wins}, ${even} are even and ${losses} are lost. An even case counts as half a win.`,
	);
	drawWinRate(timeline, root, winRate);

	timeline.step(
		EVEN_BAND_STEP_AT,
		"Near 50% is even",
		`A win rate from ${formatPercent(EVEN_WIN_RATE - EVEN_WIN_RATE_BAND)} to ${formatPercent(EVEN_WIN_RATE + EVEN_WIN_RATE_BAND)} is even: neither contender is clearly better. ${formatPercent(winRate)} is ${PAIRING_RESULT_TEXT[pairingResultOf(winRate)]}.`,
	);
	scoreReadout(timeline, root, EVEN_BAND_STEP_AT + 600, {
		formula: METRIC_EXPLAINERS.winner.formula,
		equation: `(${wins} + ½ × ${even}) ÷ ${wins + even + losses}`,
		score: winRate,
		formatScore: formatPercent,
	});
	timeline.step(
		EVEN_BAND_STEP_AT + 3000,
		"What to remember",
		"A duel counts cases, not means. A contender with a slightly lower mean can still win most cases, and a small test set gives a noisy win rate.",
	);
};
