import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	caption,
	dim,
	draw,
	drop,
	FOUND,
	FOUND_TINT,
	flow,
	line,
	MODEL,
	node,
	page,
	pulse,
	REST,
	ranks,
	text,
} from "@/shared/ui/explainer/explainer-marks";

export const topKLoop: ExplainerScene = (root, timeline) => {
	const rows = ranks(root, timeline, [0.92, 0.85, 0.78, 0.66, 0.57, 0.44]);
	const cut = group(root, 0, 62);
	line(cut, 8, 0, 196, 0, ANSWER, 1.5).style.strokeDashoffset = "0";
	const count = text(cut, 204, 4, "top 3", { color: ANSWER, mono: true });
	timeline.to(cut, { y: [62, 98] }, 1700, 700);
	timeline.to(count, { text: ["top 3", "top 5"] }, 2050, 1);
	rows.forEach(({ frame, row }, index) => {
		if (index < 3)
			timeline.to(frame, { fill: [REST, FOUND_TINT] }, 700 + index * 80, 200);
		else if (index < 5)
			timeline.to(
				frame,
				{ fill: [REST, FOUND_TINT] },
				2100 + (index - 3) * 120,
				200,
			);
		else dim(timeline, row, 2300, 0.35);
	});
	caption(root, timeline, "how many passages the model reads", 2500);
};

export const candidatesLoop: ExplainerScene = (root, timeline) => {
	["words", "meaning"].forEach((name, column) => {
		text(root, 12 + column * 58, 16, name, { size: 11, color: COLOR.subtle });
		for (let index = 0; index < 8; index++) {
			const mark = box(root, 12 + column * 58, 24 + index * 10, 44, 6, 3, {
				fill: REST,
			});
			timeline.to(
				mark,
				{ fill: [REST, index < 6 ? COLOR.subtle : REST] },
				200 + index * 70 + column * 200,
				200,
			);
		}
	});
	const merge = node(root, 142, 42, 56, 34, "Order");
	draw(timeline, flow(root, 114, 40, 142, 59), 1000);
	draw(timeline, flow(root, 114, 80, 142, 59), 1100);
	pulse(timeline, merge.frame, 1450);
	for (let index = 0; index < 3; index++) {
		const best = box(root, 226, 36 + index * 18, 0, 12, 4, { fill: FOUND });
		timeline.to(
			best,
			{ width: [0, 78 - index * 14] },
			1700 + index * 140,
			320,
			"out",
		);
	}
	draw(timeline, flow(root, 198, 59, 226, 59), 1600, 200);
	caption(root, timeline, "search wide, then keep the best few", 2100);
};

export const minimumScoreLoop: ExplainerScene = (root, timeline) => {
	const scores = [0.86, 0.74, 0.61, 0.38, 0.22];
	const rows = ranks(root, timeline, scores, 21);
	scores.forEach((score, index) => {
		const value = text(root, 198, 20 + index * 21, score.toFixed(2), {
			mono: true,
			color: COLOR.muted,
		});
		if (score < 0.5) dim(timeline, value, 1500 + index * 100, 0.35);
	});
	const x = 18 + 158 * 0.5;
	draw(timeline, line(root, x, 2, x, 114, ANSWER, 1.5), 800, 500);
	timeline.show(
		hidden(text(root, 238, 14, "min 0.50", { color: ANSWER, mono: true })),
		1100,
	);
	rows.forEach(({ row, fill }, index) => {
		if (scores[index] >= 0.5)
			timeline.to(
				fill,
				{ fill: [COLOR.subtle, FOUND] },
				1400 + index * 100,
				240,
			);
		else {
			dim(timeline, row, 1500 + index * 100, 0.3);
			timeline.to(row, { x: [12, 18] }, 1500 + index * 100, 400, "out");
		}
	});
	caption(root, timeline, "weak passages never reach the model", 2200);
};

export const diversityLoop: ExplainerScene = (root, timeline) => {
	const labels = [
		"26 vacation days a year",
		"26 days of vacation",
		"5 days carry over",
	];
	const rows = labels.map((name, index) => {
		const row = group(root, 12, 14 + index * 32);
		const frame = box(row, 0, 0, 200, 25, 5, { fill: REST });
		text(row, 10, 16.5, name, { color: COLOR.strong });
		timeline.show(row, 60 + index * 90);
		return { row, frame };
	});
	const [first, copy, other] = rows;
	if (!first || !copy || !other) return;
	timeline.to(first.frame, { fill: [REST, FOUND_TINT] }, 700, 240);
	const link = drop(root, 226, 26, 226, 58, COLOR.subtle);
	draw(timeline, link, 1000, 300);
	const same = hidden(
		text(root, 234, 46, "says the same", { size: 11, color: COLOR.muted }),
	);
	timeline.show(same, 1100);
	timeline.to(same, { opacity: [1, 0] }, 1900, 200);
	timeline.to(link, { opacity: [1, 0] }, 1900, 200);
	timeline.to(copy.row, { y: [46, 78] }, 1900, 600);
	timeline.to(other.row, { y: [78, 46] }, 1900, 600);
	timeline.to(copy.row, { opacity: [1, 0.35] }, 2100, 300);
	timeline.to(other.frame, { fill: [REST, FOUND_TINT] }, 2400, 240);
	timeline.show(
		hidden(text(root, 222, 62, "new fact", { size: 11, color: FOUND })),
		2500,
	);
	caption(root, timeline, "a repeat moves down, a new fact moves up", 2600);
};

export const rescoreLoop: ExplainerScene = (root, timeline) => {
	text(root, 12, 14, "small vectors: 9 read", {
		size: 11,
		color: COLOR.subtle,
	});
	const order = [2, 0, 4, 1, 3, 5, 6, 7, 8];
	const rows = order.map((target, index) => {
		const row = group(root, 12, 22 + index * 11);
		const mark = box(row, 0, 0, 128 - target * 8, 7, 3.5, {
			fill: COLOR.strongBorder,
		});
		timeline.show(row, 60 + index * 50, 160);
		return { row, mark, target, index };
	});
	const full = hidden(
		text(root, 170, 14, "full vectors: put in order", {
			size: 11,
			color: MODEL,
		}),
	);
	timeline.show(full, 900);
	for (const { row, mark, target, index } of rows) {
		timeline.to(row, { x: [12, 170] }, 1000 + index * 70, 500);
		timeline.to(
			row,
			{ y: [22 + index * 11, 22 + target * 11] },
			1000 + index * 70,
			500,
		);
		if (target < 3)
			timeline.to(mark, { fill: [COLOR.strongBorder, FOUND] }, 2100, 260);
		else dim(timeline, row, 2100, 0.4);
	}
	caption(root, timeline, "read 3 times more, then keep the true best", 2300);
};

export const contextDeliveryLoop: ExplainerScene = (root, timeline) => {
	const left = group(root);
	text(left, 12, 16, "Inject passages", { size: 11, color: COLOR.subtle });
	for (let index = 0; index < 3; index++) {
		const sheet = page(left, 12, 26 + index * 26, 26, 20, FOUND, 3);
		timeline.show(sheet.node, 100 + index * 80);
		draw(timeline, flow(left, 38, 36 + index * 26, 74, 62), 500, 400);
	}
	const once = node(left, 74, 46, 58, 32, "Answer", ANSWER);
	pulse(timeline, once.frame, 900);
	line(root, 154, 12, 154, 108, COLOR.strongBorder).style.strokeDashoffset =
		"0";
	text(root, 170, 16, "Search tool", { size: 11, color: COLOR.subtle });
	const model = node(root, 170, 46, 54, 32, "Model");
	const search = node(root, 254, 46, 54, 32, "Search", FOUND);
	[0, 1].forEach((round) => {
		const at = 1300 + round * 900;
		const ask = drop(root, 200, 46, 278, 46, MODEL);
		ask.setAttribute("d", "M200 46 C200 22 278 22 278 46");
		draw(timeline, ask, at, 380);
		pulse(timeline, search.frame, at + 360);
		const reply = drop(root, 278, 78, 200, 78, FOUND);
		reply.setAttribute("d", "M278 78 C278 104 200 104 200 78");
		draw(timeline, reply, at + 420, 380);
		pulse(timeline, model.frame, at + 780);
		if (round === 0)
			for (const path of [ask, reply])
				timeline.to(path, { opacity: [1, 0] }, at + 860, 40);
	});
	caption(root, timeline, "read what you get, or ask for more", 3100);
};
