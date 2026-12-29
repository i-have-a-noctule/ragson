import { formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	type Chip,
	chip,
	chips,
	dim,
	draw,
	drop,
	FOUND,
	flow,
	formatWhole,
	light,
	line,
	MODEL,
	MODEL_TINT,
	node,
	page,
	pulse,
	REPEATED,
	REPEATED_TINT,
	STAGE_LEFT,
	stageTitle,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import {
	contentWords,
	isStopWord,
	wordsOf,
} from "../model/answer-check-formulas";
import { scoreReadout } from "./metric-scene-parts";

const AGENT_CALLS = [
	{
		tool: "search",
		input: "vacation days per year",
		output: "paid-time-off-policy.md",
	},
	{
		tool: "read_concept",
		input: "paid-time-off-policy.md",
		output: "the whole file",
	},
	{
		tool: "search",
		input: "unused vacation days",
		output: "paid-time-off-policy.md",
	},
	{
		tool: "search",
		input: "the vacation days unused",
		output: "paid-time-off-policy.md",
	},
];

function agentRun(
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
	stepOf: (index: number) => [string, string],
	duplicate = -1,
) {
	const model = node(root, STAGE_LEFT, 120, 120, 64, "Agent", MODEL, 15);
	return AGENT_CALLS.map((call, index) => {
		const at = 1200 + index * 1700;
		const y = 36 + index * 80;
		timeline.step(at, ...stepOf(index));
		pulse(timeline, model.frame, at);
		draw(timeline, flow(root, 144, 152, 230, y + 20, MODEL), at + 200, 500);
		const row = hidden(group(root, 230, y));
		const frame = box(row, 0, 0, 470, 40, 8, { fill: COLOR.nested });
		text(row, 16, 25, call.tool, { mono: true, size: 14, color: MODEL });
		text(row, 140, 25, `"${call.input}"`, { size: 14, color: COLOR.strong });
		timeline.show(row, at + 500);
		const back = hidden(
			text(root, 724, y + 25, call.output, {
				size: 13,
				color: index === duplicate ? COLOR.subtle : FOUND,
			}),
		);
		timeline.show(back, at + 900);
		return { row, frame, at, y };
	});
}

export const toolCallsScene: ExplainerScene = (root, timeline) => {
	timeline.step(
		0,
		"An agent decides for itself",
		"It gets the question and a set of tools. It calls one, reads the result and decides again.",
	);
	const calls = agentRun(root, timeline, (index) => {
		const notes: [string, string][] = [
			["It searches", "The first call finds a file."],
			["It opens the file", "Reading is a tool call too."],
			[
				"It searches again",
				"One more look for the second half of the question.",
			],
			["And once more", "The fourth call finds nothing new."],
		];
		return notes[index] ?? ["", ""];
	});
	const count = text(root, 936, 60, "0", {
		size: 40,
		mono: true,
		anchor: "end",
		color: COLOR.strong,
		weight: 500,
	});
	calls.forEach(({ at }, index) => {
		timeline.to(count, { text: [null, String(index + 1)] }, at + 500, 1);
	});
	timeline.to(count, { opacity: [1, 0] }, 8100, 200);
	timeline.step(
		8200,
		"Tool calls",
		"Each call adds a model turn, so a high count explains a slow and costly answer.",
	);
	scoreReadout(timeline, root, 8300, {
		formula: "tool calls in the trace",
		equation: AGENT_CALLS.map(({ tool }) => tool).join(" + "),
		score: AGENT_CALLS.length,
		formatScore: formatWhole,
	});
};

export const duplicateSearchesScene: ExplainerScene = (root, timeline) => {
	const queries = AGENT_CALLS.filter(({ tool }) => tool === "search").map(
		({ input }) => input,
	);
	timeline.step(
		0,
		"The searches of one answer",
		"The agent wrote three queries. Did it learn something new each time?",
	);
	const rows = queries.map((query, index) => {
		const y = 46 + index * 104;
		const name = text(root, STAGE_LEFT, y + 22, `Search ${index + 1}`, {
			size: 14,
			color: COLOR.muted,
		});
		timeline.show(name, 100 + index * 200);
		const words = chips(root, 130, y, wordsOf(query), {
			size: 14,
			height: 34,
			gap: 8,
		});
		words.forEach((word, position) => {
			timeline.show(word.node, 200 + index * 200 + position * 60);
		});
		return { words, y, query };
	});
	timeline.step(
		2200,
		"Drop the small words",
		"The word the says nothing, so it does not make a query new.",
	);
	for (const { words } of rows)
		for (const word of words)
			if (isStopWord(word.word)) dim(timeline, word.node, 2500, 0.18);
	timeline.step(
		4000,
		"Put the words in one order",
		"Sorted, the second and the third query are the same set of words.",
	);
	const sets = rows.map(({ query, y }, index) => {
		const words = [...new Set(contentWords(query))].sort();
		const set = chips(root, 590, y, words, { size: 14, height: 34, gap: 8 });
		draw(
			timeline,
			line(root, 520, y + 17, 576, y + 17, MODEL),
			4200 + index * 250,
			300,
		);
		set.forEach((word, position) => {
			timeline.show(word.node, 4400 + index * 250 + position * 70);
		});
		return set;
	});
	timeline.step(
		6000,
		"Seen before",
		"The third search asks for the same words as the second, so it counts as a duplicate.",
	);
	const [, second = [], third = []] = sets;
	second.forEach((word, index) => {
		light(timeline, word, 6200 + index * 120, MODEL, MODEL_TINT);
	});
	third.forEach((word, index) => {
		light(timeline, word, 6800 + index * 120, REPEATED, REPEATED_TINT);
	});
	third.forEach((word: Chip, index) => {
		const twin = second[index];
		if (twin)
			draw(
				timeline,
				drop(
					root,
					twin.x + twin.width / 2,
					twin.y + 34,
					word.x + word.width / 2,
					word.y,
					REPEATED,
				),
				6600 + index * 120,
				400,
			);
	});
	timeline.step(
		8000,
		"Duplicate searches",
		"Lower is better. A high count is an agent that walks in circles.",
	);
	scoreReadout(timeline, root, 8100, {
		formula: "searches whose content words equal an earlier search",
		equation: "search 3 = search 2",
		score: 1,
		formatScore: formatWhole,
	});
};

export const evidencePathScene: ExplainerScene = (root, timeline) => {
	const files = [
		{ name: "paid-time-off-policy.md", isRead: true },
		{ name: "benefits-overview.md", isRead: true },
		{ name: "sabbatical-policy.md", isRead: false },
		{ name: "parental-leave-policy.md", isRead: true },
	];
	timeline.step(
		0,
		"The answer cites four files",
		"A citation says: this is where I read it.",
	);
	stageTitle(root, STAGE_LEFT, 40, "Cited in the answer", ANSWER);
	const cited = files.map(({ name }, index) => {
		const target = chip(root, STAGE_LEFT, 56 + index * 72, name, 14, 34);
		timeline.show(target.node, 200 + index * 160);
		return target;
	});
	timeline.step(
		1900,
		"Did the agent open them?",
		"A search shows only the start of a passage. The read concept tool opens the whole file.",
	);
	stageTitle(root, 560, 40, "Opened with read_concept", FOUND);
	files.forEach((file, index) => {
		const at = 2300 + index * 1000;
		const target = cited[index];
		if (!target) return;
		const y = target.y + 17;
		if (file.isRead) {
			draw(timeline, flow(root, target.x + target.width, y, 560, y), at, 500);
			const sheet = page(root, 560, y - 24, 44, 48, FOUND, 5);
			timeline.show(sheet.node, at + 400);
			timeline.show(
				hidden(
					text(root, 620, y + 5, "opened and read", { size: 14, color: FOUND }),
				),
				at + 550,
			);
			light(timeline, target, at + 500);
		} else {
			timeline.show(
				hidden(
					text(root, 560, y + 5, "only seen as a search result", {
						size: 14,
						color: COLOR.muted,
					}),
				),
				at + 400,
			);
			dim(timeline, target.node, at + 400, 0.5);
		}
	});
	timeline.step(
		6700,
		"Evidence path",
		"Three of the four citations rest on a file that the agent really opened.",
	);
	scoreReadout(timeline, root, 6800, {
		formula: "cited paths the agent read ÷ cited paths",
		equation: "3 ÷ 4",
		score: 0.75,
		formatScore: formatScore,
	});
};
