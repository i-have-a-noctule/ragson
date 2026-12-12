import {
	activate,
	answerPanel,
	COLOR,
	curve,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	questionCard,
	type StageSpec,
	stageNode,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import { SAMPLE_ANSWERS, SAMPLE_QUESTION } from "../model/explainer-sample";

type ColumnStage = Omit<StageSpec, "x" | "y" | "width" | "height">;

const CENTER_Y = 182;
const STAGE_WIDTH = 150;
const STAGE_HEIGHT = 62;
const STAGE_GAP = 104;
const COLUMN_DURATION = 2700;
const DROPPED_DOTS = 9;

const COLUMNS: { stages: ColumnStage[]; title: string; body: string }[] = [
	{
		stages: [
			{ kind: "retrieval", title: "Vector search", detail: "top 20" },
			{ kind: "retrieval", title: "BM25", detail: "top 20" },
		],
		title: "Two searches",
		body: "Vector search and BM25 run in parallel, exactly as in hybrid BM25: one ranks by meaning, the other by exact words.",
	},
	{
		stages: [
			{
				kind: "fusion",
				title: "Rank fusion",
				detail: "RRF · k = 60",
				note: "20 candidates",
			},
		],
		title: "Fusion keeps 20",
		body: "Rank fusion merges the two lists, but this time 20 candidates continue (rerank_candidate_count) instead of the final 5.",
	},
	{
		stages: [
			{
				kind: "model",
				title: "Rerank model",
				detail: "score 0-1 each",
				note: "new order",
				callsModel: true,
			},
		],
		title: "The rerank model reorders",
		body: "A rerank model reads each of the 20 passages with the question and scores it from 0 to 1. By default it is a small cross-encoder that runs on this machine; a decision model can score them instead. The strategy sorts by that score and keeps the top 5. If the rerank fails, the fused order is kept and the run is marked as a fallback.",
	},
	{
		stages: [
			{
				kind: "answer",
				title: "Answer",
				detail: "model call",
				callsModel: true,
			},
		],
		title: "Answer",
		body: "The language model writes the answer from the reranked top 5. The fiscal calendar is now in it, so the answer can explain the deadline.",
	},
];

export const rerankScene: ExplainerScene = (root, timeline) => {
	const edges = group(root);
	const nodes = group(root);
	const packets = group(root);
	const question = questionCard(nodes, 88, CENTER_Y, SAMPLE_QUESTION);
	timeline.to(question, { opacity: [0, 1], scale: [0.92, 1] }, 100, 600, "out");
	timeline.step(
		0,
		"The question arrives",
		"This architecture adds a reading step: after hybrid search, a model scores every candidate before the answer is written.",
	);

	let previous = [{ x: 88, y: CENTER_Y }];
	let time = 1500;
	COLUMNS.forEach((column, columnIndex) => {
		const x = 270 + columnIndex * (590 / (COLUMNS.length - 1));
		const current = column.stages.map((stage, index) => ({
			...stage,
			x,
			y: CENTER_Y + (index - (column.stages.length - 1) / 2) * STAGE_GAP,
			width: STAGE_WIDTH,
			height: STAGE_HEIGHT,
		}));
		timeline.step(time, column.title, column.body);
		let edgeIndex = 0;
		for (const from of previous) {
			for (const to of current) {
				const edge = strokePath(
					edges,
					curve(from.x + 75, from.y, to.x - STAGE_WIDTH / 2, to.y),
					"diagram-edge",
				);
				timeline.to(edge, { draw: [0, 1] }, time, 650);
				const color = columnIndex === 0 ? COLOR.question : COLOR.passage;
				for (const delay of [0, 280]) {
					packet(
						timeline,
						packets,
						edge,
						time + 250 + (edgeIndex % 5) * 80 + delay,
						color,
					);
				}
				edgeIndex++;
			}
		}
		for (const spec of current) {
			const stage = stageNode(nodes, spec);
			activate(
				timeline,
				stage,
				time + 1200,
				spec.kind === "answer" ? COLOR.answerTint : undefined,
			);
		}
		if (current[0].kind === "model") {
			const base = current[0];
			for (let index = 0; index < DROPPED_DOTS; index++) {
				const spread = ((index * 37) % 60) - 30;
				const dot = hidden(
					group(packets, base.x + spread, base.y + STAGE_HEIGHT / 2 + 4),
				);
				svg("circle", { r: 3, fill: COLOR.dropped }, dot);
				const at = time + 1700 + index * 70;
				const startY = base.y + STAGE_HEIGHT / 2 + 4;
				timeline.to(
					dot,
					{ y: [startY, startY + 58 + ((index * 13) % 30)] },
					at,
					900,
					"in",
				);
				timeline.to(dot, { opacity: [0, 1] }, at, 80, "linear");
				timeline.to(dot, { opacity: [1, 0] }, at + 600, 300, "linear");
			}
			const dropLabel = hidden(
				group(nodes, base.x + 82, base.y + STAGE_HEIGHT / 2 + 50),
			);
			label(dropLabel, 0, 0, "15 below the cut", "diagram-note", {
				style: `fill:${COLOR.dropped}`,
			});
			timeline.show(dropLabel, time + 1900, 400);
		}
		previous = current;
		time += COLUMN_DURATION;
	});

	const typed = answerPanel(
		timeline,
		root,
		time - 1000,
		SAMPLE_ANSWERS.withCalendar,
	);
	timeline.step(
		typed.end + 400,
		"What to remember",
		"Reranking puts a reader between search and answer. A rerank model is small and cheap, and it catches relevance that neither similarity nor keywords can see.",
	);
};
