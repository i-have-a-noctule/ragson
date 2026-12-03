import {
	MULTI_QUERY_RANKING,
	type PassageId,
	QUERY_VARIANTS,
	SAMPLE_PASSAGES,
	VARIANT_RANKINGS,
} from "../model/explainer-sample";
import { clipText } from "../model/explainer-text";
import {
	box,
	COLOR,
	curve,
	cutLine,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	questionCard,
	strokePath,
	svg,
} from "./explainer-drawing";

const SHELF: PassageId[] = [
	"entitlement",
	"sabbatical",
	"carryover",
	"supportHours",
	"fiscalCalendar",
	"benefits",
	"policy2024",
	"valenciaHolidays",
];
const SHELF_LEFT = 690;
const SHELF_TOP = 34;
const SHELF_PITCH = 50;
const CARD_WIDTH = 250;
const CARD_HEIGHT = 42;
const BEAM_Y = [56, 128, 200, 272, 344];
const BEAM_END = 600;
const TOP_K = 5;
const LIST_COUNT = QUERY_VARIANTS.length;

const shelfY = (index: number) => SHELF_TOP + index * SHELF_PITCH;

export const multiQueryScene: ExplainerScene = (root, timeline) => {
	const beams = group(root);
	const links = group(root);
	const shelfLayer = group(root);
	const front = group(root);

	const question = questionCard(front, 88, 200);
	timeline.to(question, { opacity: [0, 1], scale: [0.92, 1] }, 100, 600, "out");

	const prism = group(front, 232, 200);
	const prismShape = svg(
		"polygon",
		{
			points: "0,-52 -46,50 46,50",
			fill: COLOR.nested,
			stroke: COLOR.question,
			"stroke-width": 1.25,
		},
		prism,
	);
	label(prism, 0, 72, "VARIANTS · LLM", "diagram-kind", {
		"text-anchor": "middle",
		style: `fill:${COLOR.question}`,
	});
	const incoming = strokePath(
		beams,
		"M163 200 L209 200",
		"diagram-edge-question",
	);

	const cards = new Map<
		PassageId,
		{
			card: SVGGElement;
			frame: SVGRectElement;
			pips: SVGCircleElement[];
			score: SVGTextElement;
			y: number;
		}
	>();
	SHELF.forEach((id, index) => {
		const y = shelfY(index);
		const card = hidden(group(shelfLayer, SHELF_LEFT, y));
		const frame = box(card, 0, 0, CARD_WIDTH, CARD_HEIGHT, 8, {
			class: "diagram-row",
		});
		label(card, 12, 17, SAMPLE_PASSAGES[id].label, "diagram-label-sm");
		const pips = Array.from({ length: LIST_COUNT }, (_, pip) =>
			svg(
				"circle",
				{ cx: 16 + pip * 13, cy: 30, r: 3.6, fill: COLOR.raised },
				card,
			),
		);
		const score = label(card, CARD_WIDTH - 12, 33, "", "diagram-score", {
			"text-anchor": "end",
		});
		timeline.show(card, 400 + index * 70, 400);
		cards.set(id, { card, frame, pips, score, y });
	});

	timeline.step(
		0,
		"One question in",
		"Multi-query spends one model call before any search: it rewrites the question so retrieval looks from several angles.",
	);
	timeline.to(incoming, { draw: [0, 1] }, 900, 500, "out");
	packet(timeline, beams, incoming, 1000, COLOR.question, 600, 4);

	let time = 1700;
	timeline.step(
		time,
		"One model call writes four variants",
		"The model returns four rewordings in the question's language. The original is kept too (include_original_query), so five queries leave the prism.",
	);
	timeline.to(prism, { scale: [1, 1.1] }, time, 250, "out");
	timeline.to(prism, { scale: [1.1, 1] }, time + 250, 400, "out");
	timeline.to(
		prismShape,
		{ fill: [COLOR.nested, COLOR.questionTint] },
		time,
		400,
	);
	QUERY_VARIANTS.forEach((variant, index) => {
		const y = BEAM_Y[index];
		const beam = strokePath(
			beams,
			`M256 200 C290 200 300 ${y} 330 ${y} L${BEAM_END} ${y}`,
			"diagram-edge-question",
		);
		const at = time + 300 + index * 380;
		timeline.to(beam, { draw: [0, 1] }, at, 600, "out");
		const tag = label(beams, 338, y - 8, "", "diagram-mono-sm", {
			style: `fill:${COLOR.body}`,
		});
		timeline.to(tag, { type: [0, 1] }, at + 300, 700, "linear", {
			full: `${index ? `V${index}` : "ORIGINAL"} · ${clipText(variant, 40)}`,
		});
	});

	time += 2800;
	timeline.step(
		time,
		"Five searches, one per beam",
		"Each query runs its own vector search for 10 candidates (top 4 shown). Every list a passage appears in adds a vote. The deadline wordings find the fiscal calendar.",
	);
	const votes = new Map<PassageId, number>();
	VARIANT_RANKINGS.forEach((ranking, listIndex) => {
		const y = BEAM_Y[listIndex];
		ranking.forEach((id, rank) => {
			const target = cards.get(id);
			if (!target) return;
			const at = time + listIndex * 560 + rank * 90;
			const link = strokePath(
				links,
				curve(BEAM_END, y, SHELF_LEFT, target.y + CARD_HEIGHT / 2),
				"diagram-edge-passage",
			);
			timeline.to(link, { draw: [0, 1] }, at, 400, "out");
			timeline.to(
				link,
				{ opacity: [1, 0.18] },
				time + LIST_COUNT * 560 + 400,
				600,
			);
			const vote = votes.get(id) ?? 0;
			const pip = target.pips[vote];
			if (pip)
				timeline.to(
					pip,
					{ fill: [COLOR.raised, COLOR.passage] },
					at + 350,
					200,
				);
			votes.set(id, vote + 1);
		});
	});

	time += LIST_COUNT * 560 + 900;
	timeline.step(
		time,
		"Votes add up",
		"Rank fusion adds 1 / (60 + rank) from every list. Agreement across wordings wins: the current policy is in all five lists, the fiscal calendar in three.",
	);
	const fusedIds = MULTI_QUERY_RANKING.map((entry) => entry.id);
	const finalOrder = [
		...fusedIds,
		...SHELF.filter((id) => !fusedIds.includes(id)),
	];
	finalOrder.forEach((id, index) => {
		const target = cards.get(id);
		if (!target) return;
		const y = shelfY(index);
		if (y !== target.y) {
			timeline.to(target.card, { y: [target.y, y] }, time + 200, 1000);
		}
		const fused = MULTI_QUERY_RANKING.find((entry) => entry.id === id);
		timeline.to(
			target.score,
			{ count: [0, fused?.score ?? 0] },
			time + 300,
			800,
			"out",
			{
				format: (value) => value.toFixed(3),
			},
		);
		if (index < TOP_K) {
			timeline.to(
				target.frame,
				{ stroke: [COLOR.restingStroke, COLOR.passage] },
				time + 1300 + index * 100,
				300,
			);
		} else {
			timeline.to(target.card, { opacity: [1, 0.4] }, time + 1300, 400);
		}
	});
	cutLine(
		timeline,
		root,
		SHELF_LEFT,
		940,
		shelfY(TOP_K) - 4,
		"TOP_K = 5",
		time + 1400,
	);

	timeline.step(
		time + 3000,
		"What to remember",
		"Multi-query widens the net. Different wordings reach different passages, and fusion keeps what several of them agree on. It does not judge status: the 2024 policy still ranks second.",
	);
};
