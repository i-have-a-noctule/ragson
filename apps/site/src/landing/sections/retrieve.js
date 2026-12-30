/** The same question runs through the seven architectures at once, drawn as the metro map of the console's audit. */
import * as DATA from "../../data/sample";
import { clamp, ease, icon, lerp, range, stageHead } from "../kit";

const TITLE = "Seven architectures, ready to compare.";
const BODY = "Drop one question into all seven and see what each one does with it before the answer.";
/** The turns of the agent in the sample: its Max searches setting. */
const AGENT_TURNS = 4;

/** The stages and their tone on the map: retrieval is teal, scoring silver, a model call violet. */
const STAGES = {
	query: { label: "Question", tone: "retrieval" },
	index: { label: "Index", tone: "retrieval" },
	retrieve: { label: "Retrieve", tone: "retrieval" },
	fuse: { label: "Fuse", tone: "retrieval" },
	rerank: { label: "Rerank", tone: "scoring" },
	judge: { label: "Evidence judge", tone: "model" },
	graph: { label: "Graph expand", tone: "retrieval" },
	facts: { label: "Fact filter", tone: "model" },
	entities: { label: "Graph rank", tone: "retrieval" },
	agent: { label: "Agent turn", tone: "model" },
	answer: { label: "Answer", tone: "model" },
};
const LEGEND = [
	["retrieval", "Retrieval"],
	["scoring", "Scoring"],
	["model", "Model call"],
];
/** One answer call and one judge call for each case, plus the calls of the stages in between. */
const callsOf = (stages) => 2 + stages.slice(0, -1).reduce((sum, id) => sum + (id === "agent" ? AGENT_TURNS : STAGES[id].tone === "model" ? 1 : 0), 0);

export const markup = () => `<div class="rs-section wrap">
	<header class="rs-head"><div>${stageHead("04", "Retrieve", "with a prebuilt architecture")}<h2 class="h2">${TITLE}</h2></div><p class="body">${BODY}</p></header>
	<div class="ask"><p class="rs-lead">${DATA.ENRICHMENT_QUESTION}</p><button class="btn btn-secondary" type="button">${icon("refresh")}Ask again</button></div>
	<svg class="map" role="img" aria-label="${DATA.ARCHITECTURES.map((arch) => `${arch.label}: ${arch.stages.map((id) => STAGES[id].label).join(", ")}`).join(". ")}"></svg>
	<div class="foot"><p class="rs-caption">The map shows the order of the stages, not their speed.</p><ul>${LEGEND.map(([tone, label]) => `<li><i data-tone="${tone}"></i>${label}</li>`).join("")}</ul></div>
</div>`;

export const mount = (k) => {
	const svg = k.$(".map");
	const LAST_ROW = 5;
	let lanes = [];
	let run = 0;
	let finished = false;

	const build = () => {
		const width = svg.clientWidth;
		const flat = width < 900;
		const LANE = 104;
		const ROW = 84;
		const height = flat ? DATA.ARCHITECTURES.length * LANE : LAST_ROW * ROW + 108;
		const branch = flat ? 11 : 16;
		svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		svg.style.height = `${height}px`;
		const column = width / DATA.ARCHITECTURES.length;
		let out = "";
		lanes = DATA.ARCHITECTURES.map((arch, i) => {
			const { stages } = arch;
			const last = stages.length - 1;
			const middle = flat ? i * LANE + 46 : i * column + 8;
			/** Where stage n stands. Flat, the lane runs to the right; else it falls, and every answer shares the last row. */
			const point = (n, side = 0) => (flat ? [lerp(10, width - 10, n / last), middle + side] : [middle + side, 86 + (n === last ? LAST_ROW : n) * ROW]);
			const sidesAt = (n) => (stages.includes("fuse") && stages[n] === "retrieve" ? [-branch, branch] : [0]);
			const curve = ([x0, y0], [x1, y1]) => {
				if (flat) return `M${x0} ${y0}C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
				const bend = Math.min(ROW, y1 - y0) / 2;
				return `M${x0} ${y0}C${x0} ${y0 + bend} ${x1} ${y1 - bend} ${x1} ${y1}`;
			};
			// Every step of the run: the tracks it travels, side by side when the search forks.
			const steps = stages.slice(1).flatMap((id, n) => {
				const [from, to] = [sidesAt(n), sidesAt(n + 1)];
				const tracks = range(Math.max(from.length, to.length)).map((s) => curve(point(n, from[s % from.length]), point(n + 1, to[s % to.length])));
				const move = { to: n + 1, tone: STAGES[id].tone, tracks };
				if (id !== "agent") return [move];
				const [x, y] = point(n + 1);
				const loop = flat ? `M${x} ${y}C${x + 42} ${y + 42} ${x - 42} ${y + 42} ${x} ${y}` : `M${x} ${y}C${x - 46} ${y - 46} ${x - 46} ${y + 46} ${x} ${y}`;
				return [move, ...range(AGENT_TURNS).map((turn) => ({ to: n + 1, tone: "model", tracks: [loop], again: turn > 0 }))];
			});
			const words = flat ? [arch.label] : arch.label.split(" + ");
			const calls = `${callsOf(stages)} calls per case`;
			out += flat
				? `<text class="title" x="0" y="${middle - 22}">${arch.label}</text><text class="calls" x="${width}" y="${middle - 22}" text-anchor="end">${calls}</text>`
				: `<text class="title" x="${middle - 8}" y="${words[1] ? 14 : 32}">${words[0]}</text>${words[1] ? `<text class="title" x="${middle - 8}" y="32">+ ${words[1]}</text>` : ""}<text class="calls" x="${middle - 8}" y="50">${calls}</text>`;
			for (const lit of ["", " lit"])
				steps.forEach(
					(step, s) =>
						step.again ||
						step.tracks.forEach((d) => (out += `<path class="track${lit}" data-step="${i}-${s}" data-tone="${step.tone}" pathLength="1" d="${d}"/>`)),
				);
			stages.forEach((id, n) => {
				for (const side of sidesAt(n)) {
					const [x, y] = point(n, side);
					out += `<circle class="halo" data-at="${i}-${n}" cx="${x}" cy="${y}" r="${flat ? 10 : 16}"/><circle class="station" data-at="${i}-${n}" data-tone="${STAGES[id].tone}" cx="${x}" cy="${y}" r="${flat ? 6 : 7}"/>`;
				}
				const [x, y] = point(n);
				const anchor = n === 0 ? "start" : n === last ? "end" : "middle";
				out += flat
					? `<text class="name" data-at="${i}-${n}" x="${n === 0 ? 0 : n === last ? width : x}" y="${y + (id === "agent" ? 48 : 30)}" text-anchor="${anchor}">${STAGES[id].label}</text>`
					: `<text class="name" data-at="${i}-${n}" x="${x + (sidesAt(n).length > 1 ? branch : 0) + 18}" y="${y + 4.5}">${STAGES[id].label}</text>`;
			});
			out += `<g class="riders" data-riders="${i}"><circle r="4"/><circle r="4"/></g>`;
			return { steps };
		});
		svg.innerHTML = out;
		lanes.forEach((lane, i) => {
			lane.riders = k.$$(`[data-riders="${i}"] circle`);
			lane.marks = k.$$(`[data-at^="${i}-"]`);
			lane.lit = lane.steps.map((_, s) => k.$$(`.lit[data-step="${i}-${s}"]`));
			// The turns of the agent travel the same loop.
			lane.steps.forEach((step, s) => {
				if (step.again) lane.lit[s] = lane.lit[s - 1];
			});
		});
	};

	/** Draws every lane at one moment, counted in steps. */
	const draw = (time) => {
		for (const { steps, riders, marks, lit } of lanes) {
			const at = Math.min(steps.length - 1, Math.floor(time));
			const done = time >= steps.length;
			const f = done ? 1 : ease.inOut(clamp((time - at) * 1.2));
			const reached = f >= 0.97 ? steps[at].to : at ? steps[at - 1].to : 0;
			for (const mark of marks) {
				const n = Number(mark.dataset.at.split("-")[1]);
				mark.classList.toggle("passed", n <= reached);
				mark.classList.toggle("here", n === reached && !done);
			}
			lit.forEach((paths, s) => {
				if (steps[s].again) return;
				for (const path of paths) path.style.strokeDashoffset = s < at || done ? 0 : s === at ? 1 - f : 1;
			});
			riders.forEach((rider, r) => {
				const path = lit[at][r];
				rider.style.opacity = path && !done ? 1 : 0;
				if (!path) return;
				const spot = path.getPointAtLength(path.getTotalLength() * f);
				rider.setAttribute("cx", spot.x);
				rider.setAttribute("cy", spot.y);
			});
		}
	};

	const LONGEST = 7;
	const play = async () => {
		const now = ++run;
		finished = false;
		await k.tween({ to: LONGEST, ms: 7000, curve: (t) => t, step: (time) => now === run && draw(time) });
		if (now === run) finished = true;
	};
	build();
	// The whole map is lit until its question runs, so it never waits as an empty drawing.
	draw(LONGEST);
	k.visible(svg, play, 0.3);
	k.on(k.$(".btn"), "click", play);
	let width = svg.clientWidth;
	k.on(window, "resize", () => {
		if (svg.clientWidth === width) return;
		width = svg.clientWidth;
		build();
		draw(finished ? LONGEST : 0);
	});
};
