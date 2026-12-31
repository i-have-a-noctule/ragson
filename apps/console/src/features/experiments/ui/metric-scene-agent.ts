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
	chip,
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
import { scoreReadout } from "./metric-scene-parts";

const AGENT_CALLS = [
	{
		tool: "grep",
		input: "vacation days",
		files: "every file",
		output: "paid-time-off-policy.md",
	},
	{
		tool: "read_file",
		input: "paid-time-off-policy.md",
		files: "",
		output: "the lines of the file",
	},
	{
		tool: "grep",
		input: "unused.*days",
		files: "policies/**",
		output: "paid-time-off-policy.md",
	},
	{
		tool: "grep",
		input: "unused.*days",
		files: "policies/**",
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
			["It runs grep", "The first call finds a file."],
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
	const searches = AGENT_CALLS.filter(({ tool }) => tool === "grep");
	timeline.step(
		0,
		"The searches of one answer",
		"The agent ran grep three times. Did it look for something new each time?",
	);
	const rows = searches.map(({ input, files }, index) => {
		const y = 46 + index * 104;
		const name = text(root, STAGE_LEFT, y + 22, `Search ${index + 1}`, {
			size: 14,
			color: COLOR.muted,
		});
		timeline.show(name, 100 + index * 200);
		const pattern = chip(root, 130, y, input, 14, 34);
		const scope = chip(root, 430, y, files, 14, 34);
		timeline.show(pattern.node, 200 + index * 200);
		return { pattern, scope };
	});
	timeline.step(
		2200,
		"The pattern",
		"The second and the third search have the same pattern.",
	);
	const [, second, third] = rows;
	if (!second || !third) return;
	light(timeline, second.pattern, 2500, MODEL, MODEL_TINT);
	light(timeline, third.pattern, 2900, MODEL, MODEL_TINT);
	timeline.step(
		4000,
		"The files",
		"The same pattern in another folder is a new search, so the files count too.",
	);
	rows.forEach(({ pattern, scope }, index) => {
		draw(
			timeline,
			line(
				root,
				pattern.x + pattern.width + 8,
				pattern.y + 17,
				scope.x - 8,
				pattern.y + 17,
				MODEL,
			),
			4200 + index * 250,
			300,
		);
		timeline.show(scope.node, 4400 + index * 250);
	});
	timeline.step(
		6000,
		"Seen before",
		"The third search has the pattern and the files of the second, so it is a duplicate.",
	);
	for (const [twin, repeated] of [
		[second.pattern, third.pattern],
		[second.scope, third.scope],
	] as const) {
		light(timeline, twin, 6200, MODEL, MODEL_TINT);
		draw(
			timeline,
			drop(
				root,
				twin.x + twin.width / 2,
				twin.y + 34,
				repeated.x + repeated.width / 2,
				repeated.y,
				REPEATED,
			),
			6500,
			400,
		);
		light(timeline, repeated, 6800, REPEATED, REPEATED_TINT);
	}
	timeline.step(
		8000,
		"Duplicate searches",
		"Lower is better. A high count is an agent that walks in circles.",
	);
	scoreReadout(timeline, root, 8100, {
		formula: "searches with the pattern and files of an earlier search",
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
		"Grep shows only the lines that match. The read file tool opens the file.",
	);
	stageTitle(root, 560, 40, "Opened with read_file", FOUND);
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
