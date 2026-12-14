import {
	box,
	COLOR,
	curve,
	cutLine,
	type ExplainerScene,
	group,
	hidden,
	label,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	BM25_RANKING,
	HYBRID_RANKING,
	type PassageId,
	RANK_FUSION_SMOOTHING_CONSTANT,
	SAMPLE_PASSAGES,
	VECTOR_RANKING,
} from "../model/explainer-sample";

const TOP_K = 5;
const ROW_PITCH = 44;
const BOARD_TOP = 52;
const BOARD_LEFT = 330;
const BAR_LEFT = 330;
const BAR_WIDTH = 200;
// The fused scores of this sample sit between these two values; the bars stretch that band.
const FUSED_SCORE_FLOOR = 0.0285;
const FUSED_SCORE_SPAN = 0.0045;

const barWidthOf = (score: number) =>
	Math.max(
		6,
		Math.min(
			BAR_WIDTH,
			((score - FUSED_SCORE_FLOOR) / FUSED_SCORE_SPAN) * BAR_WIDTH,
		),
	);

export const hybridScene: ExplainerScene = (root, timeline) => {
	const connectors = group(root);
	const lists = group(root);
	const board = group(root);
	label(root, 24, 30, "RECIPROCAL RANK FUSION", "diagram-caption");
	label(
		root,
		936,
		30,
		`score = Σ 1 / (k + rank),  k = ${RANK_FUSION_SMOOTHING_CONSTANT}`,
		"diagram-mono",
		{ "text-anchor": "end", style: `fill:${COLOR.question}` },
	);

	timeline.step(
		0,
		"Two rankings",
		"Vector search ranks chunks by meaning, BM25 by the question's exact words. Each search keeps 20 candidates; the top 8 are shown.",
	);
	const sources = [
		{
			title: "VECTOR",
			color: COLOR.passage,
			ids: VECTOR_RANKING.map((passage) => passage.id),
		},
		{ title: "BM25", color: COLOR.question, ids: BM25_RANKING },
	].map((list, listIndex) => {
		const column = group(lists, 20 + listIndex * 150, BOARD_TOP);
		label(column, 0, 10, list.title, "diagram-kind", {
			style: `fill:${list.color}`,
		});
		const items = new Map<PassageId, { frame: SVGRectElement; y: number }>();
		list.ids.forEach((id, index) => {
			const item = hidden(group(column, 0, 26 + index * 40));
			const frame = box(item, 0, 0, 136, 32, 7, { class: "diagram-row" });
			label(item, 10, 20, String(index + 1), "diagram-score", {
				style: `fill:${COLOR.subtle}`,
			});
			label(item, 28, 20, SAMPLE_PASSAGES[id].shortLabel, "diagram-body");
			timeline.show(item, 200 + listIndex * 300 + index * 90, 350);
			items.set(id, { frame, y: BOARD_TOP + 26 + index * 40 + 16 });
		});
		return { ...list, items, edgeX: listIndex ? 306 : 156 };
	});

	let time = 2200;
	timeline.step(
		time,
		"Add up 1 / (60 + rank)",
		"For each chunk, add one term per list it appears in: rank 1 is worth 1/61, rank 2 is worth 1/62. A chunk that both searches rank high collects the most.",
	);
	const rows = HYBRID_RANKING.map((entry, index) => {
		const rowY = BOARD_TOP + index * ROW_PITCH;
		const at = time + index * 650;
		sources.forEach((source) => {
			const item = source.items.get(entry.id);
			if (!item) return;
			timeline.to(
				item.frame,
				{ stroke: [COLOR.restingStroke, source.color] },
				at,
				200,
			);
			timeline.to(
				item.frame,
				{ stroke: [source.color, COLOR.restingStroke] },
				at + 900,
				400,
			);
			const connector = strokePath(
				connectors,
				curve(source.edgeX, item.y, BOARD_LEFT, rowY + 19),
				source.color === COLOR.passage
					? "diagram-edge-passage"
					: "diagram-edge-question",
			);
			timeline.to(connector, { draw: [0, 1] }, at, 400, "out");
			timeline.to(connector, { opacity: [1, 0] }, at + 900, 400);
		});
		const row = hidden(group(board, BOARD_LEFT, rowY));
		box(row, 0, 0, 610, 38, 8, { class: "diagram-row" });
		const rank = label(row, 18, 23, "", "diagram-score", {
			style: `fill:${COLOR.subtle}`,
			"text-anchor": "middle",
		});
		label(row, 40, 17, SAMPLE_PASSAGES[entry.id].label, "diagram-label-sm");
		const [vectorRank, bm25Rank] = entry.ranks;
		label(
			row,
			40,
			31,
			`1/(60+${vectorRank}) + 1/(60+${bm25Rank})`,
			"diagram-mono-sm",
		);
		box(row, BAR_LEFT, 16, BAR_WIDTH, 6, 3, { class: "diagram-track" });
		const bar = box(row, BAR_LEFT, 16, 0, 6, 3, { fill: COLOR.passage });
		const score = label(row, 594, 23, "", "diagram-score", {
			"text-anchor": "end",
		});
		timeline.to(
			row,
			{ opacity: [0, 1], x: [BOARD_LEFT + 24, BOARD_LEFT] },
			at + 100,
			450,
			"out",
		);
		timeline.to(rank, { text: ["", String(index + 1)] }, at + 100, 0);
		timeline.to(
			bar,
			{ width: [0, barWidthOf(entry.score)] },
			at + 250,
			700,
			"out",
		);
		timeline.to(score, { count: [0, entry.score] }, at + 250, 700, "out", {
			format: (value) => value.toFixed(4),
		});
		return row;
	});

	time += HYBRID_RANKING.length * 650 + 700;
	timeline.step(
		time,
		"Cut at top_k",
		"top_k = 5. The current policy wins because it ranks high in both lists. The 2024 policy is still second: fusion reorders, it does not judge.",
	);
	cutLine(
		timeline,
		root,
		BOARD_LEFT,
		940,
		BOARD_TOP + TOP_K * ROW_PITCH - 3,
		"TOP_K = 5",
		time,
	);
	for (const row of rows.slice(TOP_K)) {
		timeline.to(row, { opacity: [1, 0.3] }, time + 600, 500);
	}

	timeline.step(
		time + 2400,
		"What to remember",
		"Hybrid search combines meaning and exact words. Rank fusion rewards chunks both searches agree on, which fixes the order here, but the deprecated policy still gets through.",
	);
};
