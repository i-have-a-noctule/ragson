/** The results of the sample experiment: the views of the console's result screen, each cut to what fits the window of the run. */
import * as DATA from "../../data/sample";
import { icon, range, sampleChip } from "../kit";

const CONTENDERS = DATA.SAMPLE_CONTENDERS;
const SHAPES = [
	'<circle cx="6" cy="6" r="4.5"/>',
	'<path d="M6 1.2 11 10.5H1z"/>',
	'<rect x="1.8" y="1.8" width="8.4" height="8.4"/>',
	'<path d="M6 .8 11.2 6 6 11.2.8 6z"/>',
];
/** The shape that stands for a contender, in contender order. */
export const marker = (i) => `<svg class="marker" viewBox="0 0 12 12" aria-hidden="true">${SHAPES[i]}</svg>`;
const name = (i) => `<strong>${marker(i)}<span>${CONTENDERS[i].name}</span></strong>`;
const tag = (text, tone = "") => `<span class="tag ${tone}">${text}</span>`;
const baselineTag = (i) => (CONTENDERS[i].baseline ? tag("Baseline") : "");
const bar = (share, best) => `<i class="bar${best ? " best" : ""}" style="--value:${share * 100}%"></i>`;
/** What each marker stands for. A phone has no room for the names over the columns, so it shows this instead. */
const names = `<ul class="names">${CONTENDERS.map((_, i) => `<li>${name(i)}</li>`).join("")}</ul>`;
/** A table with one row for each contender. Cells are the inner markup of each value. */
const table = (caption, className, heads, rows) =>
	`<div class="sheet"><table class="${className}"><caption class="sr-only">${caption}</caption><thead>${heads}</thead><tbody>${rows.join("")}</tbody></table></div>`;
const indexes = range(CONTENDERS.length);
const priceOf100 = (contender) => (contender.cost / DATA.SAMPLE_CASES) * 100;
const nextView = (view, text) => `<button type="button" class="btn btn-text" data-view="${view}">${text}${icon("arrow-right")}</button>`;

const overview = () => {
	const best = indexes.reduce((top, i) => (DATA.rightCount(i) > DATA.rightCount(top) ? i : top), 0);
	const fast = CONTENDERS.indexOf(DATA.SAMPLE_FASTEST);
	const standout = (mark, label, i, text) => `<li>${icon(mark, 24)}<span>${label}</span><b>${CONTENDERS[i].name}</b><small>${text}</small></li>`;
	const columns = [
		{
			mark: "check",
			label: "Right answers",
			value: DATA.rightCount,
			text: (i) => `${DATA.rightCount(i)} of ${DATA.SAMPLE_CASES}`,
			full: DATA.SAMPLE_CASES,
			best: Math.max,
		},
		{
			mark: "clock",
			label: "Wait for one answer",
			value: (i) => DATA.totalSeconds(CONTENDERS[i]),
			text: (i) => DATA.formatSeconds(DATA.totalSeconds(CONTENDERS[i])),
			best: Math.min,
		},
		{
			mark: "coins",
			label: "Price of 100 answers",
			value: (i) => priceOf100(CONTENDERS[i]),
			text: (i) => DATA.formatCost(priceOf100(CONTENDERS[i])),
			best: Math.min,
		},
	].map((column) => ({ ...column, full: column.full ?? Math.max(...indexes.map(column.value)), top: column.best(...indexes.map(column.value)) }));
	return `<div class="lead"><h3>Who is best at what</h3><p>${CONTENDERS[best].name} gets the most right answers, and it wins each of its head to head pairings.</p></div>
	<ul class="standouts">${standout("trophy", "Best answers", best, `${DATA.rightCount(best)} of ${DATA.SAMPLE_CASES} right`)}${standout("activity", "Fastest and cheapest", fast, `${DATA.formatSeconds(DATA.totalSeconds(DATA.SAMPLE_FASTEST))} an answer, ${DATA.formatCost(priceOf100(DATA.SAMPLE_CHEAPEST))} for 100`)}</ul>
	${table(
		"Right answers, wait and price of each contender",
		"numbers",
		`<tr><th scope="col">Contender</th>${columns.map((column) => `<th scope="col"><span>${icon(column.mark)}${column.label}</span></th>`).join("")}</tr>`,
		indexes.map(
			(i) =>
				`<tr><th scope="row"><div>${name(i)}${baselineTag(i)}${i === best ? tag("Our pick", "pick") : ""}</div></th>${columns.map((column) => `<td${column.value(i) === column.top ? ' class="best"' : ""}><span class="mono">${column.text(i)}</span>${bar(column.value(i) / column.full, column.value(i) === column.top)}</td>`).join("")}</tr>`,
		),
	)}
	<div class="foot"><p>Violet is the best of its column. For the wait and the price, a shorter bar is better.</p>${nextView("scoreboard", "See all the numbers")}</div>`;
};

/** Quality against price. The line joins the contenders that no other one beats on both. */
const priceChart = (width, className) => {
	const height = 186;
	const plot = { left: 48, right: 24, top: 14, bottom: 30 };
	const x = (cost) => plot.left + (cost / 2) * (width - plot.left - plot.right);
	const y = (score) => plot.top + ((90 - score) / 25) * (height - plot.top - plot.bottom);
	const points = CONTENDERS.map((contender) => ({ ...contender, x: x(priceOf100(contender)), y: y(contender.correct) }));
	const frontier = points
		.filter((point) => !points.some((other) => other !== point && other.cost <= point.cost && other.correct >= point.correct))
		.sort((a, b) => a.cost - b.cost);
	return `<svg class="price ${className}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Correct against the price of 100 answers, one point for each contender">
		${[70, 80, 90].map((score) => `<line class="grid" x1="${plot.left}" x2="${width - plot.right}" y1="${y(score)}" y2="${y(score)}"/><text x="${plot.left - 10}" y="${y(score) + 4}" text-anchor="end">${score}%</text>`).join("")}
		${[0, 0.5, 1, 1.5, 2].map((cost) => `<text x="${x(cost)}" y="${height - 8}" text-anchor="middle">${DATA.formatCost(cost)}</text>`).join("")}
		<polyline points="${frontier.map((point) => `${point.x},${point.y}`).join(" ")}"/>
		${points
			.map((point, i) => {
				const right = point.x < width * 0.7;
				return `<g class="${frontier.includes(point) ? "on" : ""}"><g transform="translate(${point.x - 7} ${point.y - 7}) scale(1.17)">${SHAPES[i]}</g><text class="who" x="${point.x + (right ? 15 : -15)}" y="${point.y + 5}" text-anchor="${right ? "start" : "end"}">${point.name}</text></g>`;
			})
			.join("")}</svg>`;
};

const scoreboard = () => {
	const columns = [
		...DATA.SCOREBOARD.map((column) => ({ ...column, text: (value) => `${value}%`, top: Math.max(...column.values) })),
		{ group: "Cost", label: "Latency", values: CONTENDERS.map(DATA.totalSeconds), text: DATA.formatSeconds },
		{ group: "Cost", label: "Price of 100", values: CONTENDERS.map(priceOf100), text: DATA.formatCost },
	].map((column) => ({ ...column, top: column.top ?? Math.min(...column.values) }));
	const groups = [...new Set(columns.map((column) => column.group))];
	return `${table(
		"Every score of each contender",
		"scores",
		`<tr class="groups"><td></td>${groups.map((group) => `<th scope="colgroup" colspan="${columns.filter((column) => column.group === group).length}">${group}</th>`).join("")}</tr><tr><th scope="col">Contender</th>${columns.map((column) => `<th scope="col" class="${column.extra ? "extra" : ""}">${column.label}</th>`).join("")}</tr>`,
		indexes.map(
			(i) =>
				`<tr><th scope="row"><div>${name(i)}${baselineTag(i)}</div></th>${columns.map((column) => `<td class="mono${column.extra ? " extra" : ""}${column.values[i] === column.top ? " best" : ""}">${column.text(column.values[i])}</td>`).join("")}</tr>`,
		),
	)}
	<div class="lead small"><h3>The price of quality</h3><p>Correct against the price of 100 answers. The line joins the contenders that no other one beats on both.</p></div><div>${priceChart(980, "is-wide")}${priceChart(340, "is-narrow")}</div>`;
};

const headToHead =
	() => `<div class="lead"><h3>How often the row wins</h3><p>Each question is a duel. The better answer wins it, and in a tie the faster one wins.</p></div>
	${table(
		"The share of questions the row wins against the column",
		"matrix",
		`<tr><td></td>${indexes.map((i) => `<th scope="col">${name(i)}</th>`).join("")}</tr>`,
		indexes.map(
			(row) =>
				`<tr><th scope="row">${name(row)}</th>${DATA.HEAD_TO_HEAD[row]
					.map((share, column) => {
						if (share === null) return '<td class="self"><span class="sr-only">Same contender</span></td>';
						const result = DATA.pairingOf(share);
						return `<td class="${result}" title="${CONTENDERS[row].name} against ${CONTENDERS[column].name}"><b class="mono">${share}%</b><small>${{ win: "wins", even: "even", loss: "loses" }[result]}</small></td>`;
					})
					.join("")}</tr>`,
		),
	)}
	<div class="foot"><p>Violet: the row wins clearly. Between 45% and 55%, the two are even.</p></div>`;

const latency =
	() => `<div class="lead"><h3>Where the time goes</h3><p>The mean time of one answer, split by stage. The answer model takes most of it, except in Agentic.</p></div>
	<ul class="key">${DATA.LATENCY_STAGES.map((stage) => `<li><i class="${stage.stage}"></i>${stage.label}</li>`).join("")}</ul>
	<ul class="times">${indexes
		.map((i) => {
			const total = DATA.totalSeconds(CONTENDERS[i]);
			return `<li><div>${name(i)}${baselineTag(i)}</div><div class="stack" style="--value:${(total / DATA.SLOWEST_SECONDS) * 100}%">${CONTENDERS[i].stages
				.map((part) => {
					const label = DATA.LATENCY_STAGES.find((stage) => stage.stage === part.stage).label;
					return `<i class="${part.stage}" style="--share:${part.seconds}" title="${label}: ${part.seconds} s">${part.seconds >= 0.8 ? `${part.seconds.toFixed(1)} s` : ""}</i>`;
				})
				.join("")}</div><b class="mono">${DATA.formatSeconds(total)}</b></li>`;
		})
		.join("")}</ul>`;

/** A share is graded on a fixed scale, as the report card of the console does. */
const gradeOf = (share) => (share >= 0.8 ? "Strong" : share >= 0.5 ? "Mixed" : "Weak");
const categories =
	() => `<div class="lead"><h3>Where each contender is weak</h3><p>Questions that need several documents are the hard ones, for every contender.</p></div>
	${names}${table(
		"Right answers of each contender in each category",
		"card",
		`<tr><th scope="col">Category</th>${indexes.map((i) => `<th scope="col">${name(i)}</th>`).join("")}</tr>`,
		DATA.CATEGORIES.map(
			(category) =>
				`<tr><th scope="row"><b>${category.label}</b><small>${category.count} questions</small></th>${indexes
					.map((i) => {
						const right = category.count - category.hard.filter((id) => !DATA.isRight(i, id)).length;
						const grade = gradeOf(right / category.count);
						return `<td class="is-${grade.toLowerCase()}"><b>${grade}</b><small class="mono">${right} of ${category.count}</small></td>`;
					})
					.join("")}</tr>`,
		),
	)}
	<div class="foot"><p>Strong is 80% right or more. Weak is less than 50%.</p></div>`;

const questions = () => {
	const wrong = range(DATA.SAMPLE_CASES).map((q) => indexes.filter((i) => !DATA.isRight(i, q + 1)).length);
	const split = wrong.filter((count) => count > 0 && count < CONTENDERS.length).length;
	const nobody = wrong.filter((count) => count === CONTENDERS.length).length;
	return `<div class="lead"><h3>The questions that decide it</h3><p>Contenders disagree on ${split} of ${DATA.SAMPLE_CASES} questions, and nobody is right on ${nobody}. These are ${DATA.QUESTIONS.length} of them.</p></div>
	${names}${table(
		"Judge score of each contender on each question",
		"asked",
		`<tr><th scope="col">Question</th>${indexes.map((i) => `<th scope="col">${name(i)}</th>`).join("")}</tr>`,
		DATA.QUESTIONS.map(
			(item) =>
				`<tr><th scope="row">${item.question}</th>${item.scores.map((score, i) => `<td class="mono${DATA.isRight(i, item.id) ? " best" : ""}">${score}%</td>`).join("")}</tr>`,
		),
	)}
	<div class="foot"><p>Each cell is Correct, the judge score of that answer. Violet: right. Grey: wrong.</p></div>`;
};

export const VIEWS = [
	{ id: "overview", label: "Overview", icon: "trophy", markup: overview },
	{ id: "scoreboard", label: "Scoreboard", icon: "gauge", markup: scoreboard },
	{ id: "head-to-head", label: "Head to head", icon: "scale", markup: headToHead },
	{ id: "latency", label: "Latency", icon: "clock", markup: latency },
	{ id: "categories", label: "Categories", icon: "chunks", markup: categories },
	{ id: "questions", label: "Questions", icon: "document", markup: questions },
];

export const results = () => `<div class="result" hidden>
	<div class="bar-top"><div role="tablist" aria-label="Experiment results">${VIEWS.map((view, i) => `<button type="button" role="tab" id="tab-${view.id}" aria-controls="result-${view.id}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${icon(view.icon)}${view.label}</button>`).join("")}</div>${sampleChip}<button type="button" class="btn btn-quiet back">${icon("arrow-left")}Back to the run</button></div>
	${VIEWS.map((view, i) => `<div class="view" role="tabpanel" id="result-${view.id}" aria-labelledby="tab-${view.id}"${i ? " hidden" : ""}>${view.markup()}</div>`).join("")}
</div>`;
