import { formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	curve,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	pill,
	questionCard,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import { formatMetricValue } from "../model/metric-displays";
import {
	discountOf,
	idealDiscountedGain,
	type RankedSource,
	rankedSourcesOf,
	SAMPLE_EXPECTED_RANKS,
	SAMPLE_EXPECTED_SOURCES,
	SAMPLE_METRIC_QUESTION,
	SAMPLE_RANKED_SOURCES,
	SAMPLE_RETRIEVAL,
} from "../model/metric-explainer-sample";
import { labelOfTopic, METRIC_EXPLAINERS } from "../model/metric-explainers";
import { captionOf, scoreReadout } from "./metric-scene-parts";

export type RetrievalTopic =
	| "hit_rate_at_k"
	| "precision_at_k"
	| "source_recall"
	| "mean_reciprocal_rank"
	| "normalized_discounted_cumulative_gain";

const QUESTION_X = 96;
const QUESTION_Y = 170;
const QUESTION_RIGHT_EDGE = 171;
const ROWS_LEFT = 220;
const ROW_WIDTH = 380;
const ROW_HEIGHT = 40;
const ROW_TOP = 52;
const ROW_PITCH = 50;
const NOTE_X = ROWS_LEFT + ROW_WIDTH + 12;
const PANEL_LEFT = 740;
const PANEL_ITEM_PITCH = 44;
const TALLY_Y = 346;
const EXPECTED_STEP_AT = 1800;
const COUNT_STEP_AT = 3800;
const ROW_BEAT_MS = 380;
const RECALL_BEAT_MS = ROW_BEAT_MS * 1.5;
const POINTER_BEAT_MS = ROW_BEAT_MS * 2;
const TALLY_HOLD_MS = 800;
const DIMMED_OPACITY = 0.35;

interface RowNodes {
	source: RankedSource;
	node: SVGGElement;
	frame: SVGRectElement;
	note: SVGTextElement;
	centerY: number;
}

interface PanelItem {
	path: string;
	node: SVGGElement;
	status: SVGTextElement;
	rank: number | null;
}

interface RetrievalStage {
	root: SVGSVGElement;
	timeline: ExplainerTimeline;
	rows: RowNodes[];
	panelItems: PanelItem[];
	tally: SVGTextElement;
}

const rowTopOf = (rank: number) => ROW_TOP + (rank - 1) * ROW_PITCH;

function drawRows(
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
): RowNodes[] {
	const connectors = group(root);
	const rankedSources = rankedSourcesOf(
		SAMPLE_RANKED_SOURCES,
		SAMPLE_EXPECTED_SOURCES,
	);
	return rankedSources.map((source, index): RowNodes => {
		const top = rowTopOf(source.rank);
		const centerY = top + ROW_HEIGHT / 2;
		const connector = strokePath(
			connectors,
			curve(QUESTION_RIGHT_EDGE, QUESTION_Y, ROWS_LEFT, centerY),
			"diagram-edge-passage",
		);
		timeline.to(connector, { draw: [0, 1] }, 200 + index * 150, 500, "out");
		const node = hidden(group(root, ROWS_LEFT, top));
		const frame = box(node, 0, 0, ROW_WIDTH, ROW_HEIGHT, 8, {
			class: "diagram-row",
			stroke: COLOR.restingStroke,
			"stroke-width": 1,
		});
		label(node, 18, 25, String(source.rank), "diagram-score", {
			style: `fill:${COLOR.subtle}`,
			"text-anchor": "middle",
		});
		label(node, 40, 25, source.path, "diagram-label-sm");
		const note = label(root, NOTE_X, centerY + 4, "", "diagram-note");
		timeline.show(node, 400 + index * 150, 400, 6);
		return { source, node, frame, note, centerY };
	});
}

function drawExpectedPanel(
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
): PanelItem[] {
	const panel = hidden(group(root, PANEL_LEFT, ROW_TOP));
	label(panel, 0, 12, "EXPECTED SOURCES", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	timeline.show(panel, EXPECTED_STEP_AT, 400);
	return SAMPLE_EXPECTED_SOURCES.map((path, index) => {
		const node = hidden(group(panel, 0, 40 + index * PANEL_ITEM_PITCH));
		label(node, 0, 0, path, "diagram-body");
		const status = label(node, 0, 16, "", "diagram-mono-sm");
		timeline.show(node, EXPECTED_STEP_AT + 200 + index * 200, 400, 6);
		const rank = SAMPLE_RANKED_SOURCES.indexOf(path) + 1;
		return { path, node, status, rank: rank > 0 ? rank : null };
	});
}

function markExpectedRows(stage: RetrievalStage) {
	const { timeline } = stage;
	timeline.step(
		EXPECTED_STEP_AT,
		"Three sources were needed",
		"The test set names the sources that hold the answer. Two of them came back, at ranks 2 and 4. The third never reached the model.",
	);
	for (const row of stage.rows) {
		if (!row.source.isExpected) continue;
		const at = EXPECTED_STEP_AT + 900 + row.source.rank * 120;
		timeline.to(
			row.frame,
			{ stroke: [COLOR.restingStroke, COLOR.passage] },
			at,
			400,
		);
		const tag = hidden(
			pill(
				row.node,
				ROW_WIDTH - 12,
				ROW_HEIGHT / 2,
				"EXPECTED",
				COLOR.passage,
				"end",
			),
		);
		timeline.show(tag, at, 400);
	}
	for (const item of stage.panelItems) {
		const statusText =
			item.rank === null ? "not sent" : `sent at rank ${item.rank}`;
		timeline.to(
			item.status,
			{ text: ["", statusText] },
			EXPECTED_STEP_AT + 1200,
			0,
		);
	}
}

function showTally(stage: RetrievalStage, at: number, text: string) {
	stage.timeline.to(stage.tally, { text: ["", text] }, at, 0);
	stage.timeline.show(stage.tally, at, 400);
}

function hitRateSteps(stage: RetrievalStage): number {
	const { timeline, rows } = stage;
	const firstMatch = rows.find((row) => row.source.isExpected);
	timeline.step(
		COUNT_STEP_AT,
		"Did any needed source arrive?",
		"Hit@k asks one yes or no question: is at least one expected source among the sources sent?",
	);
	for (const row of rows) {
		const at = COUNT_STEP_AT + row.source.rank * ROW_BEAT_MS;
		if (row === firstMatch) {
			timeline.to(row.note, { text: ["", "hit"] }, at, 0);
			break;
		}
		timeline.to(row.node, { opacity: [1, DIMMED_OPACITY] }, at, 300);
	}
	const end = COUNT_STEP_AT + rows.length * ROW_BEAT_MS;
	showTally(
		stage,
		end,
		`An expected source arrived at rank ${firstMatch?.source.rank ?? "-"}, so the answer is yes`,
	);
	return end + TALLY_HOLD_MS;
}

function precisionSteps(stage: RetrievalStage): number {
	const { timeline, rows } = stage;
	timeline.step(
		COUNT_STEP_AT,
		"Count over what was sent",
		"Precision looks at the five sources sent. Each expected source adds one; every other source is noise that the model still reads.",
	);
	let useful = 0;
	for (const row of rows) {
		const at = COUNT_STEP_AT + row.source.rank * ROW_BEAT_MS;
		if (row.source.isExpected) {
			useful += 1;
			timeline.to(row.note, { text: ["", `useful ${useful}`] }, at, 0);
		} else {
			timeline.to(row.node, { opacity: [1, DIMMED_OPACITY] }, at, 300);
		}
	}
	const end = COUNT_STEP_AT + rows.length * ROW_BEAT_MS;
	showTally(stage, end, `${useful} useful of ${rows.length} sent`);
	return end + TALLY_HOLD_MS;
}

function recallSteps(stage: RetrievalStage): number {
	const { timeline, panelItems } = stage;
	timeline.step(
		COUNT_STEP_AT,
		"Count over what was needed",
		"Recall looks at the three expected sources, not at the list. Each one the search found adds one.",
	);
	let found = 0;
	panelItems.forEach((item, index) => {
		const at = COUNT_STEP_AT + (index + 1) * RECALL_BEAT_MS;
		if (item.rank === null) {
			timeline.to(item.node, { opacity: [1, DIMMED_OPACITY] }, at, 300);
			return;
		}
		found += 1;
		timeline.to(item.status, { text: [null, `found ${found}`] }, at, 0);
	});
	const end = COUNT_STEP_AT + (panelItems.length + 1) * RECALL_BEAT_MS;
	showTally(stage, end, `${found} found of ${panelItems.length} needed`);
	return end + TALLY_HOLD_MS;
}

function reciprocalRankSteps(stage: RetrievalStage): number {
	const { root, timeline, rows } = stage;
	timeline.step(
		COUNT_STEP_AT,
		"Walk down to the first match",
		"MRR reads the list from the top and stops at the first expected source. Only its rank counts.",
	);
	const firstRank = SAMPLE_EXPECTED_RANKS[0] ?? 1;
	const pointer = hidden(group(root, ROWS_LEFT - 14, rows[0].centerY));
	label(pointer, 0, 4, "▶", "diagram-score", { "text-anchor": "middle" });
	timeline.show(pointer, COUNT_STEP_AT, 300);
	let pointerY = rows[0].centerY;
	for (const row of rows.slice(0, firstRank)) {
		const at = COUNT_STEP_AT + row.source.rank * POINTER_BEAT_MS;
		timeline.to(pointer, { y: [pointerY, row.centerY] }, at - 400, 400);
		pointerY = row.centerY;
		if (row.source.isExpected) {
			timeline.to(row.note, { text: ["", `1 ÷ ${row.source.rank}`] }, at, 0);
		} else {
			timeline.to(row.node, { opacity: [1, DIMMED_OPACITY] }, at, 300);
		}
	}
	const end = COUNT_STEP_AT + (firstRank + 1) * POINTER_BEAT_MS;
	showTally(stage, end, `The first expected source is at rank ${firstRank}`);
	return end + TALLY_HOLD_MS;
}

function normalizedGainSteps(stage: RetrievalStage): number {
	const { timeline, rows } = stage;
	timeline.step(
		COUNT_STEP_AT,
		"Discount each match by its rank",
		"Each expected source adds a gain of 1 ÷ log2(rank + 1). Rank 1 adds 1, and a lower rank adds less.",
	);
	let gain = 0;
	for (const row of rows) {
		const at = COUNT_STEP_AT + row.source.rank * ROW_BEAT_MS;
		if (!row.source.isExpected) {
			timeline.to(row.node, { opacity: [1, DIMMED_OPACITY] }, at, 300);
			continue;
		}
		const discount = discountOf(row.source.rank);
		gain += discount;
		timeline.to(
			row.note,
			{
				text: ["", `1/log2(${row.source.rank + 1}) = ${formatScore(discount)}`],
			},
			at,
			0,
		);
	}
	const gainEnd = COUNT_STEP_AT + rows.length * ROW_BEAT_MS;
	showTally(stage, gainEnd, `gain = ${formatScore(gain)}`);

	const idealAt = gainEnd + 1800;
	const idealGain = idealDiscountedGain(
		SAMPLE_RANKED_SOURCES,
		SAMPLE_EXPECTED_SOURCES,
	);
	const idealRanks = SAMPLE_EXPECTED_SOURCES.map((_, index) => index + 1);
	timeline.step(
		idealAt,
		"Divide by the best order",
		"The best order puts the three expected sources at ranks 1, 2 and 3. Dividing by its gain keeps the score between 0 and 1.",
	);
	timeline.to(
		stage.tally,
		{
			text: [
				null,
				`gain = ${formatScore(gain)}  ·  best = ${idealRanks
					.map((rank) => formatScore(discountOf(rank)))
					.join(" + ")} = ${formatScore(idealGain)}`,
			],
		},
		idealAt,
		0,
	);
	return idealAt + 1200;
}

const COUNT_STEPS: Record<RetrievalTopic, (stage: RetrievalStage) => number> = {
	hit_rate_at_k: hitRateSteps,
	precision_at_k: precisionSteps,
	source_recall: recallSteps,
	mean_reciprocal_rank: reciprocalRankSteps,
	normalized_discounted_cumulative_gain: normalizedGainSteps,
};

const SAMPLE_SCORES: Record<RetrievalTopic, number> = {
	hit_rate_at_k: SAMPLE_RETRIEVAL.hitRate,
	precision_at_k: SAMPLE_RETRIEVAL.precision,
	source_recall: SAMPLE_RETRIEVAL.recall,
	mean_reciprocal_rank: SAMPLE_RETRIEVAL.reciprocalRank,
	normalized_discounted_cumulative_gain: SAMPLE_RETRIEVAL.normalizedGain,
};

const sentExpectedCount = SAMPLE_EXPECTED_RANKS.length;
const idealSampleGain = idealDiscountedGain(
	SAMPLE_RANKED_SOURCES,
	SAMPLE_EXPECTED_SOURCES,
);
const sampleGain = SAMPLE_EXPECTED_RANKS.reduce(
	(gain, rank) => gain + discountOf(rank),
	0,
);

const EQUATIONS: Record<RetrievalTopic, string> = {
	hit_rate_at_k: "an expected source is among the 5 sent → 1",
	precision_at_k: `${sentExpectedCount} ÷ ${SAMPLE_RANKED_SOURCES.length}`,
	source_recall: `${sentExpectedCount} ÷ ${SAMPLE_EXPECTED_SOURCES.length}`,
	mean_reciprocal_rank: `1 ÷ ${SAMPLE_EXPECTED_RANKS[0] ?? "-"}`,
	normalized_discounted_cumulative_gain: `${formatScore(sampleGain)} ÷ ${formatScore(idealSampleGain)}`,
};

const REMEMBER: Record<RetrievalTopic, string> = {
	hit_rate_at_k:
		"Hit@k is a floor. It says the search did not fail completely, not that it found everything.",
	precision_at_k:
		"Precision is the share of the context that helps. Read it with Source recall: a smaller k raises one and lowers the other.",
	source_recall:
		"Recall is the share of the needed sources that the model saw. A missing source can make a complete answer impossible.",
	mean_reciprocal_rank:
		"MRR rewards a pipeline that puts one right source at the top. It does not see the other expected sources.",
	normalized_discounted_cumulative_gain:
		"nDCG sees every expected source and its rank in one number. A missing source or a low rank pulls it down.",
};

export function retrievalScene(topic: RetrievalTopic): ExplainerScene {
	return (root, timeline) => {
		label(root, 24, 30, "RANKED LIST", "diagram-caption");
		label(root, 936, 30, captionOf(labelOfTopic(topic)), "diagram-caption", {
			"text-anchor": "end",
		});
		questionCard(root, QUESTION_X, QUESTION_Y, SAMPLE_METRIC_QUESTION);
		timeline.step(
			0,
			"The search sends five sources",
			"The pipeline ranks the chunks of the knowledge base and sends the top five sources to the model. Here k is 5.",
		);
		const tally = hidden(label(root, ROWS_LEFT, TALLY_Y, "", "diagram-label"));
		const stage: RetrievalStage = {
			root,
			timeline,
			rows: drawRows(root, timeline),
			panelItems: drawExpectedPanel(root, timeline),
			tally,
		};
		markExpectedRows(stage);
		const readoutAt = COUNT_STEPS[topic](stage);
		const score = SAMPLE_SCORES[topic];
		timeline.step(
			readoutAt,
			`${labelOfTopic(topic)} = ${formatMetricValue(topic, score)}`,
			METRIC_EXPLAINERS[topic].summary,
		);
		scoreReadout(timeline, root, readoutAt, {
			formula: METRIC_EXPLAINERS[topic].formula,
			equation: EQUATIONS[topic],
			score,
			formatScore: (value) => formatMetricValue(topic, value),
		});
		timeline.step(readoutAt + 2400, "What to remember", REMEMBER[topic]);
	};
}
