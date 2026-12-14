import { clipText } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	HYBRID_RANKING,
	JUDGE_VERDICTS,
	type PassageId,
	SAMPLE_PASSAGES,
} from "../model/explainer-sample";

const CARD_WIDTH = 210;
const CARD_HEIGHT = 38;
const QUEUE = { x: 20, y: 44, pitch: 46 };
const GATE_SLOT = { x: 375, y: 92 };
const KEPT = { x: 690, y: 72, pitch: 46 };
const DROPPED = { x: 690, y: 288, pitch: 27 };
const CARD_SLOT_MS = 1250;
const CHECK_STEP_MS = 130;

type CheckName = "relevance" | "trust" | "status" | "staleness";

const CHECKS: { name: CheckName; title: string }[] = [
	{ name: "relevance", title: "RELEVANCE" },
	{ name: "trust", title: "TRUST TIER" },
	{ name: "status", title: "STATUS" },
	{ name: "staleness", title: "STALENESS" },
];

interface Reading {
	value: string;
	passes: boolean;
}

function readingsOf(id: PassageId): Record<CheckName, Reading> {
	const verdict = JUDGE_VERDICTS[id];
	const passage = SAMPLE_PASSAGES[id];
	const onTopic =
		verdict?.verdict === "relevant" || passage.status === "deprecated";
	return {
		relevance: { value: onTopic ? "on topic" : "off topic", passes: onTopic },
		trust: { value: "human-reviewed", passes: true },
		status: { value: passage.status, passes: passage.status === "stable" },
		staleness: {
			value: verdict?.staleness ?? "fresh",
			passes: (verdict?.staleness ?? "fresh") === "fresh",
		},
	};
}

function drawCard(parent: Element, id: PassageId, x: number, y: number) {
	const passage = SAMPLE_PASSAGES[id];
	const card = group(parent, x, y);
	const frame = box(card, 0, 0, CARD_WIDTH, CARD_HEIGHT, 8, {
		class: "diagram-row",
	});
	label(card, 12, 16, passage.label, "diagram-label-sm");
	label(card, 12, 30, clipText(passage.path, 32), "diagram-mono-sm");
	return { card, frame };
}

function stepFor(timeline: ExplainerTimeline, id: PassageId, at: number) {
	if (id === "carryover") {
		timeline.step(
			at,
			"The current policy passes every check",
			"It is on topic, human-reviewed, stable and fresh. The judge scores it 9 out of 10 and marks it relevant.",
		);
	} else if (id === "policy2024") {
		timeline.step(
			at,
			"The 2024 policy fails on status and staleness",
			"It is on topic, but it is deprecated and stale since 30 June 2026. Deprecated or stale passages need much stronger relevance to survive, so the judge marks it irrelevant.",
		);
	} else if (id === "benefits") {
		timeline.step(
			at,
			"Off-topic passages fail relevance",
			"The benefits page mentions things that do not carry over, but it is about the learning budget. Close in wording, wrong subject.",
		);
	} else if (id === "fiscalCalendar") {
		timeline.step(
			at,
			"The fiscal calendar passes",
			"It never mentions vacation, but the judge sees that the fiscal year ending on 31 March answers the by-when half of the question.",
		);
	}
}

export const evidenceJudgeScene: ExplainerScene = (root, timeline) => {
	label(root, 24, 30, "FUSED CANDIDATES · 8 OF 20 SHOWN", "diagram-caption");

	const gate = group(root);
	const gateFrame = box(gate, 350, 40, 270, 330, 14, {
		class: "diagram-panel",
	});
	label(gate, 366, 62, "EVIDENCE JUDGE · 1 MODEL CALL", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	box(
		gate,
		GATE_SLOT.x - 6,
		GATE_SLOT.y - 6,
		CARD_WIDTH + 12,
		CARD_HEIGHT + 12,
		10,
		{
			fill: "none",
			stroke: COLOR.strongBorder,
			"stroke-dasharray": "3 4",
		},
	);
	const lights = new Map<CheckName, SVGCircleElement>();
	const readouts = new Map<CheckName, SVGTextElement>();
	CHECKS.forEach((check, index) => {
		const y = 168 + index * 38;
		box(gate, 366, y - 16, 238, 30, 8, { class: "diagram-row" });
		lights.set(
			check.name,
			svg("circle", { cx: 382, cy: y - 1, r: 6, fill: COLOR.raised }, gate),
		);
		label(gate, 396, y + 3, check.title, "diagram-caption");
		readouts.set(
			check.name,
			label(gate, 594, y + 3, "", "diagram-mono-sm", { "text-anchor": "end" }),
		);
	});
	const verdictText = label(gate, 485, 338, "", "diagram-label", {
		"text-anchor": "middle",
	});
	const reasonText = label(gate, 485, 356, "", "diagram-mono-sm", {
		"text-anchor": "middle",
	});

	box(root, 670, 40, 270, 210, 14, { class: "diagram-panel" });
	label(root, 686, 60, "ANSWER PROMPT · KEPT", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	box(root, 670, 262, 270, 178, 14, {
		fill: COLOR.droppedTint,
		stroke: COLOR.dropped,
		"stroke-dasharray": "3 4",
	});
	label(root, 686, 282, "DROPPED", "diagram-kind", {
		style: `fill:${COLOR.dropped}`,
	});

	const cardsLayer = group(root);
	const cards = HYBRID_RANKING.map((entry, index) => ({
		id: entry.id,
		...drawCard(cardsLayer, entry.id, QUEUE.x, QUEUE.y + index * QUEUE.pitch),
		queueY: QUEUE.y + index * QUEUE.pitch,
	}));

	timeline.step(
		0,
		"Candidates arrive from hybrid search",
		"Vector search and BM25 are fused into 20 candidates. The judge reads all of them in one model call; here they pass one at a time so each verdict is easy to follow.",
	);

	let keptCount = 0;
	let droppedCount = 0;
	const keptCards: { id: PassageId; card: SVGGElement; y: number }[] = [];
	let time = 1600;
	for (const { id, card, frame, queueY } of cards) {
		const verdict = JUDGE_VERDICTS[id];
		if (!verdict) continue;
		const readings = readingsOf(id);
		const relevant = verdict.verdict === "relevant";
		stepFor(timeline, id, time);
		timeline.to(
			card,
			{ x: [QUEUE.x, GATE_SLOT.x], y: [queueY, GATE_SLOT.y] },
			time,
			500,
		);
		timeline.to(
			gateFrame,
			{ stroke: [COLOR.restingStroke, COLOR.question] },
			time + 300,
			200,
		);
		CHECKS.forEach((check, index) => {
			const at = time + 520 + index * CHECK_STEP_MS;
			const reading = readings[check.name];
			const light = lights.get(check.name);
			const readout = readouts.get(check.name);
			if (light) {
				timeline.to(
					light,
					{
						fill: [
							COLOR.raised,
							reading.passes ? COLOR.passage : COLOR.dropped,
						],
					},
					at,
					120,
				);
			}
			if (readout) {
				timeline.to(readout, { text: [null, reading.value] }, at, 0);
				timeline.to(
					readout,
					{ fill: [COLOR.muted, reading.passes ? COLOR.body : COLOR.dropped] },
					at,
					120,
				);
			}
		});
		const verdictAt = time + 520 + CHECKS.length * CHECK_STEP_MS + 80;
		timeline.to(
			verdictText,
			{
				text: [
					null,
					`${relevant ? "RELEVANT" : "IRRELEVANT"} · ${verdict.score}/10`,
				],
			},
			verdictAt,
			0,
		);
		timeline.to(
			verdictText,
			{ fill: [COLOR.strong, relevant ? COLOR.passage : COLOR.dropped] },
			verdictAt,
			150,
		);
		timeline.to(reasonText, { text: [null, verdict.reason] }, verdictAt, 0);
		timeline.to(
			frame,
			{
				stroke: [COLOR.restingStroke, relevant ? COLOR.passage : COLOR.dropped],
			},
			verdictAt,
			200,
		);
		const exitAt = time + CARD_SLOT_MS;
		if (relevant) {
			const y = KEPT.y + keptCount * KEPT.pitch;
			timeline.to(
				card,
				{ x: [GATE_SLOT.x, KEPT.x], y: [GATE_SLOT.y, y] },
				exitAt,
				550,
			);
			keptCards.push({ id, card, y });
			keptCount++;
		} else {
			const y = DROPPED.y + droppedCount * DROPPED.pitch;
			timeline.to(
				card,
				{ x: [GATE_SLOT.x, DROPPED.x], y: [GATE_SLOT.y, y] },
				exitAt,
				550,
				"in",
			);
			droppedCount++;
		}
		timeline.to(
			gateFrame,
			{ stroke: [COLOR.question, COLOR.restingStroke] },
			exitAt,
			300,
		);
		time = exitAt;
	}
	for (const check of CHECKS) {
		const light = lights.get(check.name);
		const readout = readouts.get(check.name);
		if (light)
			timeline.to(
				light,
				{ fill: [COLOR.passage, COLOR.raised] },
				time + 300,
				300,
			);
		if (readout) timeline.to(readout, { text: [null, ""] }, time + 300, 0);
	}
	timeline.to(verdictText, { text: [null, ""] }, time + 300, 0);
	timeline.to(reasonText, { text: [null, ""] }, time + 300, 0);

	time += 900;
	timeline.step(
		time,
		"Only survivors reach the answer prompt",
		"drop_irrelevant_passages is on, so five passages are removed, including the 2024 policy. The three survivors are sorted by the judge's score. Two of the five top_k slots stay empty, and that is intentional.",
	);
	const order: PassageId[] = ["carryover", "fiscalCalendar", "entitlement"];
	for (const kept of keptCards) {
		const targetY = KEPT.y + order.indexOf(kept.id) * KEPT.pitch;
		if (targetY !== kept.y) {
			timeline.to(kept.card, { y: [kept.y, targetY] }, time + 200, 800);
		}
	}
	const empty = hidden(group(root, 805, 222));
	label(empty, 0, 0, "2 slots left empty", "diagram-mono", {
		"text-anchor": "middle",
	});
	timeline.show(empty, time + 900, 400);

	timeline.step(
		time + 2600,
		"What to remember",
		"The evidence judge filters on more than relevance: status, trust and staleness count too. Fewer, better passages make a cleaner answer.",
	);
};
