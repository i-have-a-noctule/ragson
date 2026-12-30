/** 31 passages fall through three exact lines: the reranker, the minimum score and top_k. Five reach the answer model. */
import { FAILED_PASSAGE, HOSTED_RERANKERS, LOCAL_RERANKERS } from "../../data/sample";
import { clamp, ease, icon, lerp, logo, range, seeded, stageHead } from "../kit";

const TITLE = "Rerank locally, or with the model you pay for.";
const BODY =
	"Three rerankers download from the console and run on your machine at no cost. Compare them with a hosted reranker from Cohere, Voyage AI or Jina AI on the same candidates, and see if the paid one earns its price.";
const FUSED = 31;
const SENT = 5;
const MINIMUM = 30;
/**
 * The place after the fusion, for each place after the rerank. The audit does not keep the first
 * order, so it is an illustration, and the page says so.
 */
const FROM = (() => {
	const random = seeded(17);
	const fixed = { 0: 6, 1: 11, 8: 0 };
	const rest = range(FUSED)
		.filter((i) => !Object.values(fixed).includes(i))
		.map((i) => [i, i + random() * 13])
		.sort((a, b) => a[1] - b[1])
		.map(([i]) => i);
	return range(FUSED).map((i) => fixed[i] ?? rest.shift());
})();
/** The three scores of the audit of case 17, and a straight line between them for the passages it does not name. */
const scoreAt = (i) => (i < 2 ? [94, 88][i] : i <= 8 ? lerp(80, FAILED_PASSAGE.score, (i - 2) / 6) : lerp(19, 1, (i - 9) / 21));

const group = (glyph, title, list) =>
	`<div><dt>${icon(glyph)}${title}</dt>${list.map((model) => `<dd>${logo(model.logo)}<span>${model.label}</span></dd>`).join("")}</div>`;

export const markup = () => `<div class="rs-section sec wrap">
	<header class="rs-head"><div>${stageHead("05", "Rerank")}<h2 class="h2">${TITLE}</h2></div><p class="body">${BODY}</p></header>
	<div class="sieve">
		<div class="band"><b>31 candidates</b><span>In the order of the fusion</span></div>
		<div class="band"><b>Reranker</b><span>Reads each passage with the question, and sorts</span></div>
		<div class="band"><label for="floor"><b>Minimum score</b><output class="mono" for="floor">${MINIMUM}%</output></label><input class="rs-range" id="floor" type="range" min="0" max="90" step="10" value="${MINIMUM}"></div>
		<div class="band"><b>top_k 5</b><span>The answer model reads what is below</span></div>
		<svg role="img" aria-label="31 passages fall through the reranker, the minimum score and top_k"></svg>
	</div>
	<div class="bottom"><p class="body body-sm tell" aria-live="polite"></p><span class="chip chip-sample">Illustration</span></div>
	<dl class="models">${group("download", "Local, no key", LOCAL_RERANKERS)}${group("coins", "Hosted, with your API key", HOSTED_RERANKERS)}</dl>
</div>`;

export const mount = (k) => {
	const input = k.$("input");
	const svg = k.$("svg");
	const bands = k.$$(".band");
	let floor = MINIMUM;
	let lines = [];
	let xs = [];
	let threads = [];
	let moving = 0;
	const passes = (i) => scoreAt(i) >= floor;
	const isHome = (i) => passes(i) && i < SENT;
	/** The height at which passage i comes to rest: on the minimum score, on top_k or under it. */
	const restOf = (i) => (isHome(i) ? lines[3] + 24 : passes(i) ? lines[3] - 12 : lines[2] - 12);

	/** One long curve: straight out of the fusion, across at the reranker, straight down to its place. */
	const pathOf = (i, rest) => {
		const [a, b] = [xs[FROM[i]], xs[i]];
		const [from, to] = [lines[0] + 12, lines[2] - 34];
		const middle = (from + to) / 2;
		return `M${a} ${from - 6}V${from}C${a} ${middle} ${b} ${middle} ${b} ${to}V${rest}`;
	};
	/** Puts every passage at its share p of the fall. */
	const place = () => {
		for (const thread of threads) {
			const { track, light, dot, length } = thread;
			const spot = track.getPointAtLength(length * thread.p);
			light.style.strokeDashoffset = 1 - thread.p;
			dot.setAttribute("cx", spot.x);
			dot.setAttribute("cy", spot.y);
		}
	};
	const shape = () => {
		threads.forEach((thread, i) => {
			const d = pathOf(i, thread.rest);
			thread.track.setAttribute("d", d);
			thread.light.setAttribute("d", d);
			thread.length = thread.track.getTotalLength();
		});
		place();
	};
	const tell = () => {
		input.style.setProperty("--value", `${(floor / 90) * 100}%`);
		k.$("output").textContent = `${floor}%`;
		const pass = range(FUSED).filter(passes).length;
		k.$(".tell").textContent =
			`${pass >= SENT ? `${pass} passages score ${floor}% or more, and the best five go to the answer model.` : `Only ${pass} ${pass === 1 ? "passage scores" : "passages score"} ${floor}% or more, so the answer model reads ${pass}.`} ${FAILED_PASSAGE.file} has ${FAILED_PASSAGE.score}%, so it stops at ${floor > FAILED_PASSAGE.score ? "the minimum score" : "top_k 5"}.`;
		threads.forEach(({ group: item }, i) => item.classList.toggle("home", isHome(i)));
	};
	const settle = () => {
		const now = ++moving;
		const from = threads.map((thread) => thread.rest);
		tell();
		k.tween({
			ms: 700,
			step: (t) => {
				if (now !== moving) return;
				threads.forEach((thread, i) => (thread.rest = lerp(from[i], restOf(i), t)));
				shape();
			},
		});
	};
	const build = () => {
		const width = svg.clientWidth;
		const wide = width > 600;
		lines = bands.map((band) => band.offsetTop + band.offsetHeight);
		if (wide) lines[0] -= 12;
		xs = range(FUSED).map((i) => 8 + (i * (width - 16)) / (FUSED - 1));
		const fade = (id, color, low) =>
			`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${lines[0]}" y2="${lines[3] + 24}"><stop stop-color="${color}" stop-opacity="${low}"/><stop offset=".55" stop-color="${color}"/></linearGradient>`;
		svg.innerHTML = `<defs>${fade("rerank-quiet", "#61626b", 0.25)}${fade("rerank-kept", "#b6abff", 0.35)}</defs>${range(FUSED)
			.map(
				(i) =>
					`<g><path class="track"/><path class="light" pathLength="1"/><circle r="${wide ? 5 : 3.5}"/>${i < SENT ? `<text x="${xs[i]}" y="${lines[3] + 52}" text-anchor="middle">${wide ? "#" : ""}${i + 1}</text>` : ""}<circle class="origin" cx="${xs[FROM[i]]}" cy="${lines[0] + 4}" r="${wide ? 2.5 : 2}"/></g>`,
			)
			.join("")}`;
		const before = threads;
		threads = k.$$("g", svg).map((item, i) => ({
			group: item,
			track: item.children[0],
			light: item.children[1],
			dot: item.children[2],
			rest: restOf(i),
			p: before[i]?.p ?? 1,
			length: 0,
		}));
		// The passages that reach the model are drawn last, so their threads stay on top.
		for (const { group: item } of threads.slice(0, SENT).reverse()) svg.append(item);
		tell();
		shape();
	};

	build();
	k.on(input, "input", () => {
		floor = Number(input.value);
		settle();
	});
	let width = svg.clientWidth;
	new ResizeObserver(() => {
		if (svg.clientWidth === width || !svg.clientWidth) return;
		width = svg.clientWidth;
		build();
	}).observe(svg);
	k.visible(
		svg,
		() =>
			k.tween({
				to: 3400,
				ms: 3400,
				curve: (t) => t,
				step: (time) => {
					threads.forEach((thread, i) => (thread.p = ease.inOut(clamp((time - FROM[i] * 36) / 2200))));
					place();
				},
			}),
		0.4,
	);
};
