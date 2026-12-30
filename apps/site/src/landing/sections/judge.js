/** Twelve working instruments: each one draws how its metric reads an answer. They take turns, and the reader can point at any of them. */
import * as DATA from "../../data/sample";
import { icon, logo, range, sampleChip, stageHead } from "../kit";

const VALUES = Object.fromEntries([...DATA.SAMPLE_METRICS.map((m) => [m.name, m.value]), ...DATA.SAMPLE_JUDGEMENT.map((m) => [m.name, `${m.value}%`])]);
const TITLE = "Two kinds of evidence on every answer.";
const BODY = `Free metrics from the passages first. Then one call per answer to the decision model you choose. One judge scores every contender. The sample uses <span class="nowrap"><b class="strong jev-name">${logo("jev")}Jev</b>,</span> which returns a probability for each criterion, not a paragraph.`;
const RULE = "With an expected answer, the judge scores correctness and completeness. Without one, it scores faithfulness and relevance.";

/* The pen of every instrument: .g is the paper, .s the signal line, .f the signal shape, .t a line of text. */
const line = (d, i = 0) => `<path class="s" pathLength="1" style="--i:${i}" d="${d}"/>`;
const text = (x, y, width) => `<rect class="t" x="${x}" y="${y - 3}" width="${width}" height="6" rx="3"/>`;
const texts = (y, list) => list.map(([x, width]) => text(x, y, width)).join("");

const sheet = (x, i) =>
	`<g class="rise" style="--i:${i}"><path class="g" d="M${x + 4} 14h42l16 16v62a4 4 0 0 1-4 4h-54a4 4 0 0 1-4-4v-74a4 4 0 0 1 4-4Z"/><path class="g" d="M${x + 46} 14v12a4 4 0 0 0 4 4h12"/>${texts(46, [[x + 12, 38]])}${texts(60, [[x + 12, 30]])}</g><g class="pop" style="--i:${i * 2 + 3}"><circle class="f solid" cx="${x + 56}" cy="88" r="12"/><path class="ink" d="M${x + 50.5} 88.5l4 4 7-8"/></g>`;
const slots = (hits) =>
	range(5)
		.map(
			(i) =>
				`<g class="${hits.includes(i) ? "pop" : ""}" style="--i:${i + 2}"><rect class="${hits.includes(i) ? "f" : "g"}" x="${2 + i * 46}" y="24" width="36" height="46" rx="6"/>${texts(38, [[10 + i * 46, 20]])}${texts(50, [[10 + i * 46, 13]])}</g>`,
		)
		.join("");

/** A half dial with 41 ticks. A criterion that the judge did not score has no needle. */
const dial = (value) => {
	const [cx, cy, r] = [88, 98, 84];
	const at = (share, radius) => {
		const angle = Math.PI * (1 - share);
		return `${(cx + Math.cos(angle) * radius).toFixed(1)} ${(cy - Math.sin(angle) * radius).toFixed(1)}`;
	};
	const ticks = range(41).map(
		(n) =>
			`<path class="tick${value !== undefined && n * 2.5 <= value ? " lit" : ""}" style="--i:${n}" d="M${at(n / 40, r)}L${at(n / 40, n % 10 ? r - 8 : r - 13)}"/>`,
	);
	return `${ticks.join("")}${value === undefined ? "" : `<g class="needle" style="--turn:${value * 1.8}deg"><path d="M${cx} ${cy}L${cx - 58} ${cy}"/></g><circle class="hub" cx="${cx}" cy="${cy}" r="5"/>`}`;
};

const DRAWINGS = {
	"Source recall": sheet(1, 0) + sheet(89, 1),
	"Hit rate@k": `${slots([1])}<rect class="frame" x="43" y="19" width="46" height="56" rx="9"/><path class="g" d="M2 90h220"/>`,
	"Precision@k": `${slots([1, 2])}<path class="gauge" d="M2 90h220"/><path class="s wide" pathLength="1" style="--i:3" d="M2 90h88"/>`,
	MRR: `${range(5)
		.map((i) => `<rect class="${i === 1 ? "f row" : "t"}" x="22" y="${12 + i * 19}" width="${150 - i * 16}" height="10" rx="5"/>`)
		.join("")}<path class="cursor" d="M2 31l10 5-10 5Z"/>`,
	nDCG: `${range(9)
		.map(
			(i) =>
				`<rect class="bar ${[1, 2, 4].includes(i) ? "f" : "t"}" style="--i:${i}" x="${2 + i * 26}" y="${100 - 86 / Math.log2(i + 2)}" width="17" height="${86 / Math.log2(i + 2)}" rx="3"/>`,
		)
		.join("")}<path class="g" d="M2 104h226"/>`,
	"ROUGE-L": `${texts(22, [
		[48, 24],
		[140, 28],
	])}${texts(90, [
		[2, 26],
		[90, 24],
		[180, 46],
	])}${[
		[2, 38, 36, 40],
		[80, 52, 122, 48],
		[176, 50, 122 + 56, 0],
	]
		.slice(0, 2)
		.map(
			([x, w, x2, w2], i) =>
				`<g class="pop" style="--i:${i * 4}"><rect class="f" x="${x}" y="15" width="${w}" height="14" rx="7"/><rect class="f" x="${x2}" y="83" width="${w2}" height="14" rx="7"/></g>${line(`M${x + w / 2} 29C${x + w / 2} 58 ${x2 + w2 / 2} 54 ${x2 + w2 / 2} 83`, i * 4 + 2)}`,
		)
		.join("")}`,
	"Unsupported figures": `${texts(22, [
		[2, 66],
		[78, 92],
		[180, 46],
	])}${texts(56, [
		[2, 54],
		[138, 76],
	])}${texts(90, [
		[2, 92],
		[104, 58],
	])}<g class="pop" style="--i:5"><rect class="f" x="66" y="40" width="62" height="32" rx="7"/></g>${line("M84 56l8 8c3-7 8-13 17-17", 8)}<path class="scan" d="M0 6v100"/>`,
	"Hallucinated characters": `${texts(22, [
		[2, 66],
		[78, 92],
		[180, 46],
	])}${texts(90, [
		[2, 92],
		[104, 58],
	])}${texts(56, [
		[2, 48],
		[170, 54],
	])}<rect class="f sweep" x="60" y="44" width="100" height="24" rx="6"/>${texts(56, [[70, 80]])}${line(
		`M62 76${range(12)
			.map((i) => `q4 ${i % 2 ? 5 : -5} 8 0`)
			.join("")}`,
		6,
	)}`,
	Correctness: dial(97),
	Completeness: dial(84),
	Faithfulness: dial(),
	Relevance: dial(),
};

const instrument = (metric) => {
	const value = VALUES[metric.name];
	return `<li class="instrument" tabindex="0"><svg viewBox="0 0 240 112" aria-hidden="true">${DRAWINGS[metric.name]}</svg><h4>${metric.name}${value ? `<b data-value>${value}</b>` : "<small>Not scored</small>"}</h4><p>${metric.detail}${value ? "" : " Scored only without an expected answer."}</p></li>`;
};
const group = (glyph, title, list) => `<div class="group"><h3 class="rs-label">${glyph}${title}</h3><ul>${list.map(instrument).join("")}</ul></div>`;

export const markup = () => `<div class="wrap rs-section">
	<header class="rs-head"><div>${stageHead("07", "Judge", "with evals out of the box")}<h2 class="h2">${TITLE}</h2></div><p class="body">${BODY}</p></header>
	<div class="panel">
		${group(icon("hash"), "Deterministic, no model call", DATA.DETERMINISTIC_METRICS)}
		${group(logo("jev"), "Decision model, one call per answer", DATA.JUDGE_CRITERIA)}
	</div>
	<div class="foot"><p class="case">${sampleChip}<span class="rs-data">case 17 · Hybrid BM25 + rerank</span></p><p class="rs-caption">${RULE}</p></div>
</div>`;

export const mount = (k) => {
	const TURN = 3000;
	const all = k.$$(".instrument");
	let now = -1;
	let held = false;

	const read = (index) => {
		if (index === now) return;
		now = index;
		all.forEach((item, i) => item.classList.toggle("on", i === index));
		const figure = k.$("[data-value]", all[index]);
		if (!figure) return;
		figure.dataset.full ??= figure.textContent;
		const { full } = figure.dataset;
		const unit = full.endsWith("%") ? "%" : "";
		k.tween({ to: Number.parseInt(full, 10), ms: 1300, step: (value) => (figure.textContent = `${Math.round(value)}${unit}`) });
	};

	for (const [i, item] of all.entries())
		for (const type of ["pointerenter", "focus"])
			k.on(item, type, () => {
				held = true;
				read(i);
			});
	const panel = k.$(".panel");
	const release = () => {
		held = panel.matches(":hover") || panel.contains(document.activeElement);
	};
	k.on(panel, "pointerleave", release);
	k.on(panel, "focusout", () => setTimeout(release));
	if (k.reduced) return;
	k.visible(
		panel,
		() => {
			if (!held) read(0);
			k.every(TURN, () => held || read((now + 1) % all.length));
		},
		0.2,
	);
};
