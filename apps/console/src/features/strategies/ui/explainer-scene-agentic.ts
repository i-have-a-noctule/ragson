import { wrapWords } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	strokePath,
	svg,
	typeAnswer,
} from "@/shared/ui/explainer/explainer-drawing";
import { SAMPLE_ANSWERS } from "../model/explainer-sample";

const DIAL = { x: 210, y: 236, radius: 140 };
const LOOP_START_ANGLE = -150;
const PHASE_GAP_DEGREES = 4;
const TURN_MS = 2700;
const PHASE_MS = TURN_MS / 3;
// Mirrors the agentic default max_iterations in ragson_sdk/strategies/schemas.py.
const MAX_ITERATIONS = 5;
const NOTEBOOK = { x: 460, wrap: 66 };

type Phase = "think" | "act" | "observe";

const PHASES: {
	id: Phase;
	title: string;
	detail: string;
	color: string;
	labelAngle: number;
}[] = [
	{
		id: "think",
		title: "THINK",
		detail: "model call",
		color: COLOR.question,
		labelAngle: -90,
	},
	{
		id: "act",
		title: "ACT",
		detail: "runs a tool",
		color: COLOR.passage,
		labelAngle: 30,
	},
	{
		id: "observe",
		title: "OBSERVE",
		detail: "reads the result",
		color: COLOR.passage,
		labelAngle: 150,
	},
];

const TURNS = [
	{
		tool: "search",
		call: 'search("vacation carryover unused days")',
		result:
			"5 passages: PTO carryover, PTO 2024, Benefits, PTO entitlement, Valencia holidays.",
		title: "Turn 1: search",
		body: "The model reads the question and its three tools, then asks for a hybrid search. The toolbox runs it and the five passages go into the notebook, clipped to 4,000 characters.",
	},
	{
		tool: "read_concept",
		call: 'read_concept("policies/paid-time-off-policy.md")',
		result:
			"Carryover: up to 5 unused vacation days carry over to the next fiscal year and must be used by 31 March.",
		title: "Turn 2: read_concept",
		body: "Snippets are not enough, so the model asks for the whole current policy. Each turn is a new model call over everything gathered so far.",
	},
	{
		tool: "follow_links",
		call: 'follow_links("policies/paid-time-off-policy.md")',
		result:
			"Linked: PTO 2024 (deprecated), Fiscal calendar (year ends 31 March), Valencia holidays, Parental leave, Benefits.",
		title: "Turn 3: follow_links",
		body: "The model walks the concept's graph links. It learns that the 2024 policy is deprecated and that the fiscal year ends on 31 March.",
	},
];

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const pointAt = (degrees: number, radius = DIAL.radius) => ({
	x: DIAL.x + Math.cos(radians(degrees)) * radius,
	y: DIAL.y + Math.sin(radians(degrees)) * radius,
});
const arcPath = (startDegrees: number, endDegrees: number) => {
	const start = pointAt(startDegrees);
	const end = pointAt(endDegrees);
	const largeArc = endDegrees - startDegrees > 180 ? 1 : 0;
	return `M${start.x.toFixed(1)} ${start.y.toFixed(1)} A${DIAL.radius} ${DIAL.radius} 0 ${largeArc} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
};

export const agenticScene: ExplainerScene = (root, timeline) => {
	const dial = group(root);
	svg(
		"circle",
		{ cx: DIAL.x, cy: DIAL.y, r: DIAL.radius, class: "diagram-dial-track" },
		dial,
	);
	const segments = new Map<Phase, SVGPathElement>();
	PHASES.forEach((phase, index) => {
		const start = LOOP_START_ANGLE + index * 120 + PHASE_GAP_DEGREES;
		const end = LOOP_START_ANGLE + (index + 1) * 120 - PHASE_GAP_DEGREES;
		segments.set(
			phase.id,
			svg(
				"path",
				{ d: arcPath(start, end), class: "diagram-dial-segment" },
				dial,
			),
		);
		const anchor = pointAt(phase.labelAngle, DIAL.radius + 30);
		label(dial, anchor.x, anchor.y, phase.title, "diagram-kind", {
			"text-anchor": "middle",
			style: `fill:${phase.color}`,
		});
		label(dial, anchor.x, anchor.y + 14, phase.detail, "diagram-mono-sm", {
			"text-anchor": "middle",
		});
	});
	const loopStart = pointAt(LOOP_START_ANGLE);
	const loopMiddle = pointAt(LOOP_START_ANGLE + 180);
	const halfTurn = `A${DIAL.radius} ${DIAL.radius} 0 0 1`;
	const loopTrack = svg(
		"path",
		{
			d: `M${loopStart.x} ${loopStart.y} ${halfTurn} ${loopMiddle.x} ${loopMiddle.y} ${halfTurn} ${loopStart.x} ${loopStart.y}`,
			fill: "none",
			stroke: "none",
		},
		dial,
	);
	label(dial, DIAL.x, DIAL.y - 30, "TURN", "diagram-caption", {
		"text-anchor": "middle",
	});
	const turnNumber = label(dial, DIAL.x, DIAL.y + 12, "0", "diagram-display", {
		"text-anchor": "middle",
	});
	label(
		dial,
		DIAL.x,
		DIAL.y + 32,
		`of max ${MAX_ITERATIONS}`,
		"diagram-mono-sm",
		{
			"text-anchor": "middle",
		},
	);
	const toolName = label(dial, DIAL.x, DIAL.y + 56, "", "diagram-mono", {
		"text-anchor": "middle",
		style: `fill:${COLOR.question}`,
	});
	const ticks = Array.from({ length: MAX_ITERATIONS }, (_, index) =>
		svg(
			"circle",
			{
				cx: DIAL.x - 48 + index * 24,
				cy: DIAL.y + 80,
				r: 5,
				fill: COLOR.raised,
			},
			dial,
		),
	);
	const marker = hidden(group(dial, loopStart.x, loopStart.y));
	svg(
		"circle",
		{ r: 10, fill: COLOR.canvas, stroke: COLOR.question, "stroke-width": 2 },
		marker,
	);
	svg("circle", { r: 4, fill: COLOR.question }, marker);

	const notebook = group(root);
	box(notebook, 440, 24, 500, 412, 12, { class: "diagram-panel" });
	label(notebook, NOTEBOOK.x, 48, "RESEARCH NOTEBOOK", "diagram-caption");
	for (let y = 66; y < 430; y += 22) {
		svg(
			"line",
			{ x1: 452, y1: y, x2: 928, y2: y, class: "diagram-grid" },
			notebook,
		);
	}

	timeline.step(
		0,
		"The agent works in a loop",
		"Each turn has three phases. Think: the model reads everything so far and decides. Act: the toolbox runs the tool it asked for. Observe: the result joins the conversation. The loop stops when the model answers, or at max_iterations.",
	);
	timeline.to(marker, { opacity: [0, 1] }, 400, 300);

	let time = 1600;
	TURNS.forEach((turn, index) => {
		timeline.step(time, turn.title, turn.body);
		timeline.to(turnNumber, { text: [null, String(index + 1)] }, time, 0);
		timeline.to(
			ticks[index],
			{ fill: [COLOR.raised, COLOR.question] },
			time,
			300,
		);
		timeline.to(toolName, { text: [null, ""] }, time, 0);
		timeline.to(toolName, { type: [0, 1] }, time + 300, 500, "linear", {
			full: turn.tool,
		});
		timeline.to(marker, { along: [0, 1] }, time, TURN_MS, "linear", {
			path: loopTrack,
		});
		PHASES.forEach((phase, phaseIndex) => {
			const segment = segments.get(phase.id);
			if (!segment) return;
			const start = time + phaseIndex * PHASE_MS;
			timeline.to(segment, { stroke: [COLOR.raised, phase.color] }, start, 200);
			timeline.to(
				segment,
				{ stroke: [phase.color, COLOR.raised] },
				start + PHASE_MS - 100,
				300,
			);
		});
		const entryY = 78 + index * 72;
		const header = label(notebook, NOTEBOOK.x, entryY, "", "diagram-mono", {
			style: `fill:${COLOR.question}`,
		});
		timeline.to(header, { type: [0, 1] }, time + PHASE_MS, 700, "linear", {
			full: `TURN ${index + 1} · ${turn.call}`,
		});
		wrapWords(turn.result, NOTEBOOK.wrap).forEach((line, lineIndex) => {
			const resultLine = label(
				notebook,
				NOTEBOOK.x,
				entryY + 20 + lineIndex * 18,
				"",
				"diagram-body",
			);
			timeline.to(
				resultLine,
				{ type: [0, 1] },
				time + 2 * PHASE_MS + lineIndex * 350,
				600,
				"linear",
				{
					full: line,
				},
			);
		});
		time += TURN_MS + 300;
	});

	timeline.step(
		time,
		"Turn 4: the model answers",
		"With enough evidence, the model replies without calling a tool. That ends the loop after 4 of the 5 allowed turns. Had it reached the cap, a forced answer prompt would have used the evidence gathered so far.",
	);
	timeline.to(turnNumber, { text: [null, "4"] }, time, 0);
	timeline.to(ticks[3], { fill: [COLOR.raised, COLOR.answer] }, time, 300);
	timeline.to(toolName, { text: [null, ""] }, time, 0);
	timeline.to(toolName, { type: [0, 1] }, time + 300, 500, "linear", {
		full: "answer",
	});
	timeline.to(marker, { along: [0, 1 / 3] }, time, PHASE_MS, "linear", {
		path: loopTrack,
	});
	const think = segments.get("think");
	if (think)
		timeline.to(think, { stroke: [COLOR.raised, COLOR.answer] }, time, 200);
	const handoffStart = pointAt(LOOP_START_ANGLE + 120);
	const handoff = strokePath(
		root,
		`M${handoffStart.x.toFixed(1)} ${handoffStart.y.toFixed(1)} Q 400 120 ${NOTEBOOK.x - 6} 300`,
		"diagram-edge-answer",
	);
	timeline.to(handoff, { draw: [0, 1] }, time + PHASE_MS, 600, "out");
	packet(timeline, root, handoff, time + PHASE_MS, COLOR.answer, 700, 4.5);
	const answerHeader = label(notebook, NOTEBOOK.x, 300, "", "diagram-mono", {
		style: `fill:${COLOR.answer}`,
	});
	timeline.to(
		answerHeader,
		{ type: [0, 1] },
		time + PHASE_MS + 600,
		500,
		"linear",
		{
			full: "TURN 4 · no tool call: answer",
		},
	);
	const typed = typeAnswer(
		timeline,
		notebook,
		NOTEBOOK.x,
		322,
		SAMPLE_ANSWERS.just_grep,
		64,
		19,
		time + PHASE_MS + 1200,
	);

	timeline.step(
		typed.end + 400,
		"What to remember",
		"An agent chooses its own retrieval steps. It costs more model calls, but it can read whole concepts, follow links and stop when the evidence is enough.",
	);
};
