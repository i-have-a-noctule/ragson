import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	bar,
	caption,
	chip,
	draw,
	flow,
	light,
	line,
	MODEL,
	MODEL_TINT,
	node,
	pulse,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

/** The chance of each next word, sharp at a low temperature and flat at a high one. */
export const temperatureLoop: ExplainerScene = (root, timeline) => {
	const columns: [string, readonly number[]][] = [
		["0", [0.96, 0.03, 0.01]],
		["1", [0.46, 0.32, 0.22]],
	];
	const words = ["days", "vacations", "holidays"];
	columns.forEach(([temperature, chances], column) => {
		const x = 12 + column * 160;
		text(root, x, 16, `Temperature ${temperature}`, { color: COLOR.strong });
		words.forEach((word, index) => {
			const y = 28 + index * 27;
			text(root, x, y + 9, word, { size: 11, color: COLOR.muted });
			bar(
				timeline,
				root,
				x + 62,
				y + 1,
				70,
				300 + column * 900 + index * 120,
				chances[index],
				{ height: 9, color: column === 0 && index > 0 ? COLOR.subtle : MODEL },
			);
		});
	});
	caption(root, timeline, "low: the same word. high: more variety", 2200);
};

/** The model asks again and again until the cap makes it answer. */
export const turnCapLoop: ExplainerScene = (root, timeline) => {
	const cap = 3;
	for (let turn = 0; turn < 5; turn++) {
		const x = 12 + turn * 44;
		const isAllowed = turn < cap;
		const turnBox = group(root, x, 34);
		const frame = box(
			turnBox,
			0,
			0,
			36,
			30,
			6,
			isAllowed
				? { fill: REST }
				: {
						fill: "none",
						stroke: COLOR.strongBorder,
						"stroke-dasharray": "3 3",
					},
		);
		text(turnBox, 18, 20, String(turn + 1), {
			anchor: "middle",
			mono: true,
			color: isAllowed ? COLOR.strong : COLOR.subtle,
		});
		if (isAllowed)
			timeline.to(
				frame,
				{ fill: [REST, MODEL_TINT] },
				300 + turn * 450,
				260,
				"out",
			);
	}
	const capLine = line(root, 140, 22, 140, 78, ANSWER, 1.5);
	draw(timeline, capLine, 1600, 300);
	timeline.show(
		hidden(
			text(root, 140, 94, "cap 3", {
				anchor: "middle",
				mono: true,
				color: ANSWER,
			}),
		),
		1700,
	);
	const answer = node(root, 244, 32, 64, 34, "Answer", ANSWER);
	timeline.show(hidden(answer.node), 2000);
	caption(root, timeline, "at the cap it must answer with what it has", 2300);
};

/** One prompt writes at once; cite first names its passages before the first word. */
export const answerStyleLoop: ExplainerScene = (root, timeline) => {
	const lanes: [string, readonly string[]][] = [
		["Single prompt", ["answer"]],
		["Cite first", ["passages 1, 3", "answer"]],
	];
	lanes.forEach(([name, steps], row) => {
		const y = 18 + row * 50;
		text(root, 12, y + 15, name, { color: COLOR.strong });
		let x = 104;
		steps.forEach((step, index) => {
			const at = 400 + row * 700 + index * 600;
			const target = chip(root, x, y, step);
			const isAnswer = step === "answer";
			if (index) draw(timeline, line(root, x - 16, y + 11, x - 4, y + 11), at);
			timeline.show(target.node, at);
			light(
				timeline,
				target,
				at + 200,
				isAnswer ? ANSWER : MODEL,
				isAnswer ? COLOR.nested : MODEL_TINT,
			);
			x += target.width + 20;
		});
	});
	caption(root, timeline, "pick the evidence first, or write at once", 2200);
};

/** One search of an agent sends its passages back into the context. */
export const searchResultsLoop: ExplainerScene = (root, timeline) => {
	const agent = node(root, 12, 42, 60, 34, "Agent");
	const search = node(root, 116, 42, 60, 34, "Search");
	pulse(timeline, agent.frame, 200);
	draw(timeline, line(root, 72, 59, 116, 59, MODEL), 350, 300);
	pulse(timeline, search.frame, 650);
	for (let index = 0; index < 4; index++) {
		const y = 12 + index * 25;
		draw(timeline, flow(root, 176, 59, 214, y + 9), 900 + index * 140, 300);
		const passage = group(root, 214, y);
		box(passage, 0, 0, 94, 18, 4, { fill: REST });
		text(passage, 8, 13, `passage ${index + 1}`, { size: 11 });
		timeline.show(passage, 1100 + index * 140);
	}
	caption(root, timeline, "every passage stays in the later turns too", 2100);
};
