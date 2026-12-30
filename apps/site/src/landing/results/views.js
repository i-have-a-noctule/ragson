/** The eight tabs of the result of an experiment, as apps/console/src/features/experiments/ui draws them. */
import { SAMPLE_CASES, SAMPLE_CONTENDERS } from "../../data/sample";
import { CATEGORIES, QUESTIONS } from "../../data/sample-questions";
import * as R from "../../data/sample-results";
import { esc, icon } from "../kit";
import * as P from "./parts";

const { ALL, nameOf } = P;
const meanTime = (contender) => R.LATENCY[contender].total[0];
const costOf = (contender) => SAMPLE_CONTENDERS[contender].cost / SAMPLE_CASES;
const rightOf = (contender) => R.RUNS[contender].filter((run) => run.right).length;
const bestOf = (valueOf, pick = Math.max) => pick(...ALL.map(valueOf));
const leaderOf = (valueOf, pick) => ALL.find((contender) => valueOf(contender) === bestOf(valueOf, pick));

/* Overview: the pick has the best balance, because the lead of the leaders is inside the margin of error. */
const overview = () => {
	const [pick, rival] = [...ALL].sort((a, b) => rightOf(b) - rightOf(a));
	const quick = leaderOf(meanTime, Math.min);
	const standout = (mark, label, contender, text, isPick) =>
		`<li${isPick ? ' data-pick="true"' : ""}>${icon(mark, 24)}<span class="overview-standout-label">${label}</span><strong>${nameOf(contender)}</strong><span class="overview-standout-text">${text}</span></li>`;
	const columns = [
		{ mark: "check", label: "Right answers", valueOf: rightOf, textOf: (c) => `${rightOf(c)} of ${SAMPLE_CASES}`, full: SAMPLE_CASES, best: bestOf(rightOf) },
		{
			mark: "clock",
			label: "Wait for one answer",
			valueOf: meanTime,
			textOf: (c) => P.formatSeconds(meanTime(c)),
			full: bestOf(meanTime),
			best: bestOf(meanTime, Math.min),
		},
		{
			mark: "coins",
			label: "Price of 100 answers",
			valueOf: costOf,
			textOf: (c) => P.formatCostPer100(costOf(c)),
			full: bestOf(costOf),
			best: bestOf(costOf, Math.min),
		},
	];
	const rows = [...ALL]
		.sort((a, b) => rightOf(b) - rightOf(a))
		.map(
			(contender) =>
				`<tr><th scope="row"><span class="overview-table-name">${nameOf(contender)}${P.isBaseline(contender) ? '<span class="tag">Baseline</span>' : ""}${contender === pick ? '<span class="tag tag-changed">Our pick</span>' : ""}</span></th>${columns
					.map((column) => {
						const isBest = column.valueOf(contender) === column.best;
						return `<td${isBest ? ' data-best="true"' : ""}><span class="mc-mono overview-table-value">${column.textOf(contender)}</span>${P.meter(column.valueOf(contender) / column.full, isBest)}</td>`;
					})
					.join("")}</tr>`,
		);
	return `<section class="overview"><header class="overview-head"><h2>Who is best at what</h2><p>${nameOf(pick)} and ${nameOf(rival)} are too close to call.</p></header>
	<ul class="overview-standouts">${standout("scale", "Best balance", pick, `${rightOf(pick)} of ${SAMPLE_CASES} right`, true)}${standout("zap", "Fastest and cheapest", quick, `${P.formatSeconds(meanTime(quick))} an answer, ${P.formatCostPer100(costOf(quick))} for 100`)}</ul>
	<div class="overview-numbers">${P.table("Right answers, wait and price of each contender", `<tr>${P.head("Contender")}${columns.map((column) => P.head(column.label, column.mark)).join("")}</tr>`, rows.join(""), { className: "scoreboard overview-table" })}
	<p class="hint">Violet is the best of its column. For the wait and the price, a shorter bar is better.</p></div>
	<footer class="overview-foot">${P.button("text", { view: "scoreboard" }, `See all the numbers${icon("arrow-right", 14)}`)}</footer></section>`;
};

/* Scoreboard */
const FORMATS = {
	percent: (value) => `${Math.round(value)}%`,
	score: (value) => value.toFixed(3),
	count: (value) => value.toLocaleString("en-US"),
	seconds: P.formatSeconds,
	cost: P.formatCost,
};
const scoreCell = (column, contender) => {
	const value = column.values[contender];
	const isBest = value === (column.lowerIsBetter ? Math.min : Math.max)(...column.values);
	const text = FORMATS[column.format](value);
	const share = { percent: value / 100, score: value }[column.format];
	const best = isBest ? ' data-best="true"' : "";
	return `<td>${share === undefined ? `<span class="metric-value mc-mono"${best}>${text}</span>` : `<span class="experiment-meter-cell"${best}>${P.meter(share, isBest)}<span class="mc-mono">${text}</span></span>`}</td>`;
};

/* The price of quality: the frontier holds the contenders that no other one beats on both. */
const WIDE_PLOT = { width: 760, height: 350, left: 52, right: 24, top: 40, bottom: 52 };
/* A phone draws the chart at its own width, with the markers as labels. */
const NARROW_PLOT = { ...WIDE_PLOT, width: 330, height: 300, left: 44 };
const priceOfQuality = ({ axis }) => {
	const isNarrow = innerWidth <= 720;
	const PLOT = isNarrow ? NARROW_PLOT : WIDE_PLOT;
	// The price as it shows, so a step adds up with the prices around it.
	const priceOf = axis === "cost" ? (contender) => Number((costOf(contender) * 100).toFixed(2)) / 100 : meanTime;
	const formatPrice = axis === "cost" ? P.formatCostPer100 : P.formatSeconds;
	const [most, step] = axis === "cost" ? [0.02, 0.005] : [5000, 1000];
	const points = ALL.map((contender) => ({ contender, price: priceOf(contender), quality: SAMPLE_CONTENDERS[contender].correct }));
	const beaterOf = (point) => points.find((other) => other !== point && other.price <= point.price && other.quality >= point.quality);
	const frontier = points.filter((point) => !beaterOf(point)).sort((a, b) => a.price - b.price);
	const beaten = points.filter(beaterOf);
	const x = (price) => PLOT.left + (price / most) * (PLOT.width - PLOT.left - PLOT.right);
	const y = (quality) => PLOT.top + ((90 - quality) / 25) * (PLOT.height - PLOT.top - PLOT.bottom);
	const floor = PLOT.height - PLOT.bottom;
	const ticks = Array.from({ length: Math.round(most / step) + 1 }, (_, i) => i * step);
	const chart = `<div class="quality-chart-scroll"><svg class="quality-chart" viewBox="0 0 ${PLOT.width} ${PLOT.height}" role="img" aria-label="Correct against ${axis === "cost" ? "the price of 100 answers" : "mean latency"}, one point per contender">
		${[70, 80, 90].map((tick) => `<line class="quality-chart-grid" x1="${PLOT.left}" x2="${PLOT.width - PLOT.right}" y1="${y(tick)}" y2="${y(tick)}"/><text class="quality-chart-tick" x="${PLOT.left - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}%</text>`).join("")}
		${ticks.map((tick) => `<text class="quality-chart-tick" x="${x(tick)}" y="${floor + 20}" text-anchor="middle">${axis === "cost" ? P.formatCostPer100(tick) : `${tick / 1000} s`}</text>`).join("")}
		<line class="quality-chart-axis" x1="${PLOT.left}" x2="${PLOT.width - PLOT.right}" y1="${floor}" y2="${floor}"/>
		<text class="quality-chart-caption" x="${PLOT.width - PLOT.right}" y="${PLOT.height - 6}" text-anchor="end">${axis === "cost" ? "Price of 100 answers, lower is better" : "Mean latency, lower is better"}</text>
		<text class="quality-chart-caption" x="${PLOT.left - 8}" y="16">Correct (a failed run counts as 0), higher is better</text>
		<polyline class="quality-chart-frontier" points="${frontier.map((point) => `${x(point.price)},${y(point.quality)}`).join(" ")}"/>
		${points
			.map((point) => {
				const isOn = frontier.includes(point);
				const isLeft = !isNarrow && x(point.price) > PLOT.width - PLOT.right - 170;
				return `<g class="quality-chart-point"${isOn ? ' data-frontier="true"' : ""}><circle cx="${x(point.price)}" cy="${y(point.quality)}" r="${isOn ? 7 : 5.5}"/><text x="${x(point.price) + (isLeft ? -14 : 14)}" y="${y(point.quality) + 4}" text-anchor="${isLeft ? "end" : "start"}">${isNarrow ? nameOf(point.contender)[0] : nameOf(point.contender)}</text></g>`;
			})
			.join("")}</svg></div>`;
	const steps = frontier.slice(1).map((to, i) => {
		const from = frontier[i];
		const [gain, extra] = [to.quality - from.quality, to.price - from.price];
		return `<tr><td>${nameOf(from.contender)} to ${nameOf(to.contender)}</td><td class="num mc-mono">+${gain.toFixed(1)} pts</td><td class="num mc-mono">+${formatPrice(extra)}</td><td class="num mc-mono">${axis === "cost" ? `$${((extra * 100) / gain).toFixed(3)}` : formatPrice(extra / gain)}</td></tr>`;
	});
	return P.panel(
		"chart-scatter",
		"The price of quality",
		P.segmented(
			"Compare quality with",
			"axis",
			[
				{ id: "cost", label: "Quality and cost", icon: "coins" },
				{ id: "latency", label: "Quality and latency", icon: "clock" },
			],
			(id) => id === axis,
		),
		`<p class="verdict-details">Best quality at ${axis === "cost" ? "its price" : "its speed"}: ${frontier.map((point) => nameOf(point.contender)).join(", ")}. ${beaten.map((point) => `${nameOf(point.contender)} is not worth it next to ${nameOf(beaterOf(point).contender)}`).join("; ")}: no better and ${axis === "cost" ? "no cheaper" : "no faster"}.</p>${chart}
		<h4 class="inspector-heading">${icon("trending-up", 14)}What each step up costs</h4>${P.table("The quality that each step up adds, and its price", `<tr>${P.head("Step")}${["Quality gain", `Extra ${axis === "cost" ? "cost" : "time"}`, "Price per point"].map((label) => P.head(label, "", 'scope="col" class="num"')).join("")}</tr>`, steps.join(""), { className: "scoreboard verdict-table price-steps-table" })}`,
	);
};
const scoreboard = (state) => {
	const columns = R.SCOREBOARD_GROUPS.flatMap((group) => group.columns);
	const heads = `<tr>${P.head("Contender", "sliders", 'scope="col" rowspan="2" class="sticky-col score-contender"')}${R.SCOREBOARD_GROUPS.map((group) => P.head(group.label, group.icon, `scope="colgroup" colspan="${group.columns.length}"`)).join("")}</tr><tr>${columns.map((column) => P.head(column.label)).join("")}</tr>`;
	const rows = ALL.map(
		(contender) =>
			`<tr><th scope="row" class="sticky-col score-contender">${P.identity(contender)}</th>${columns.map((column) => scoreCell(column, contender)).join("")}</tr>`,
	);
	return `<div class="result-stack">${P.panel("list-ordered", "Scoreboard", '<span class="mc-sub">Violet is the best value. Scroll sideways for every metric.</span>', P.table("Scores per contender", heads, rows.join(""), { scroll: "table-scroll-capped" }))}${priceOfQuality(state)}</div>`;
};

/* Head to head */
const tieExample = ({ tie, tieIndex }) => {
	const example = R.TIE_EXAMPLES[tieIndex % R.TIE_EXAMPLES.length];
	const id = QUESTIONS.findIndex((item) => item.question === example.question);
	const winner = R.tieWinnerOf(example, tie);
	const side = (contender) => {
		const run = R.RUNS[contender][id];
		const fact = (name, label, text) => `<div${name === tie ? ' data-decides="true"' : ""}><dt>${label}</dt><dd class="mc-mono">${text}</dd></div>`;
		return `<div class="tie-answer"${contender === winner ? ' data-wins="true"' : ""}><p class="tie-answer-name">${nameOf(contender)}${contender === winner ? `<span class="tie-answer-win">${icon("check", 12)}Wins</span>` : ""}</p><dl>${fact("", "Correct", `${run.score}%`)}${fact("latency", "Time", P.formatSeconds(run.milliseconds))}${fact("cost", "Cost", P.formatCost(run.cost))}</dl></div>`;
	};
	const rule = P.segmented(
		"Who wins when two answers are equally good",
		"tie",
		[
			{ id: "latency", label: "faster", icon: "clock" },
			{ id: "cost", label: "cheaper", icon: "coins" },
		],
		(name) => name === tie,
	);
	return `<section class="tie-example" aria-label="How a tie is decided"><div class="tie-rule"><span>When two answers are equally good, the</span>${rule}<span>one wins.</span></div>
	<div class="tie-example-body"><div class="tie-example-question"><span>A real tie from this experiment</span><strong>${example.question}</strong>${P.button("text", { tieIndex: (tieIndex + 1) % R.TIE_EXAMPLES.length }, `${icon("refresh", 14)}Another tie`, 'data-key="another-tie"')}</div>${example.pair.map(side).join("")}</div>
	<p class="hint">Equally good: less than 10 points apart. This rule never changes who answers best.</p></section>`;
};
const winRateCell = (row, column, tie) => {
	if (row === column) return '<td><span class="win-rate-diagonal"></span></td>';
	const rate = R.winRateOf(row, column, tie);
	const result = R.pairingOf(rate);
	const tint =
		result === "win" ? `color-mix(in srgb, var(--accent-brand) ${Math.round(14 + Math.abs(rate - 0.5) * 120)}%, transparent)` : "var(--surface-raised)";
	return `<td><span class="win-rate-cell" data-result="${result}" style="--cell-tint:${tint}">${P.formatPercent(rate)}${result === "even" ? '<span class="win-rate-even">even</span>' : ""}</span></td>`;
};
const headToHead = (state) => {
	const { tie } = state;
	const heads = `<tr>${P.head("Row against column")}${ALL.map((contender) => `<th scope="col" title="${nameOf(contender)}"><span class="win-rate-column-name">${P.columnName(contender)}</span></th>`).join("")}</tr>`;
	const rows = ALL.map(
		(row) =>
			`<tr><th scope="row" class="win-rate-row-label"><span class="win-rate-row-name">${nameOf(row)}</span></th>${ALL.map((column) => winRateCell(row, column, tie)).join("")}</tr>`,
	);
	return `${tieExample(state)}${P.panel(
		"grid",
		`How often the row wins, with ties going to the ${tie === "cost" ? "cheaper" : "faster"} answer`,
		"",
		`${P.table("Share of cases the row contender wins against the column contender", heads, rows.join(""), { className: "matrix", scroll: "win-rate-matrix" })}<p class="hint">${R.TIES} of ${R.COMPARISONS} comparisons here are ties, so ${tie === "cost" ? "cost" : "speed"} decides them. A contender with more right answers can lose here. Violet: the row wins clearly. Between 45% and 55%, the two are even.</p>`,
	)}`;
};

/* Latency */
const statisticHeads = (first) =>
	`<tr>${[
		["sliders", first],
		["clock", "Mean"],
		["timer", "p50"],
		["timer", "p90"],
		["timer", "p99"],
		["hash", "Answers"],
	]
		.map(([mark, label]) => P.head(label, mark))
		.join("")}</tr>`;
const statisticRow = (label, statistics, className = "") =>
	`<tr><th scope="row" class="${className}">${label}</th>${statistics.map((value) => `<td class="mc-mono">${P.formatStageTime(value)}</td>`).join("")}<td class="mc-mono">${SAMPLE_CASES}</td></tr>`;
const latency = () => {
	const longest = bestOf(meanTime);
	const bars = ALL.map(
		(contender) =>
			`<li class="stage-latency-row"><span class="stage-latency-label" title="${nameOf(contender)}">${nameOf(contender)}</span><span class="stage-latency-track" aria-hidden="true">${R.LATENCY[
				contender
			].stages
				.map((stage) => {
					const share = stage.milliseconds / longest;
					return `<span class="stage-latency-segment" data-group="${stage.id}" style="width:${share * 100}%" title="${stage.label}: ${P.formatStageTime(stage.milliseconds)}">${share >= 0.07 ? P.formatStageTime(stage.milliseconds) : ""}</span>`;
				})
				.join("")}</span><span class="stage-latency-total">${P.formatStageTime(meanTime(contender))}</span></li>`,
	);
	const legend = R.STAGE_GROUPS.map((group) => `<li data-group="${group.id}"><span class="stage-latency-swatch" aria-hidden="true"></span>${group.label}</li>`);
	const components = ALL.map((contender) =>
		P.collapsible(
			`Components of ${nameOf(contender)}`,
			P.table(
				`Latency per component of ${nameOf(contender)}`,
				statisticHeads("Component"),
				R.LATENCY[contender].components.map((part) => statisticRow(part.name, part.statistics, "mc-mono")).join(""),
			),
			`components-${contender}`,
		),
	);
	return `<div class="result-stack">${P.panel("clock", "Latency by stage", '<span class="mc-sub">Each bar adds the mean time of the stages.</span>', `<div class="stage-latency"><ul class="stage-latency-rows" aria-label="Latency by stage">${bars.join("")}</ul><ul class="stage-latency-legend" aria-label="Stages">${legend.join("")}</ul></div>`)}
	${P.panel("timer", "Mean and tail latency", '<span class="mc-sub">p90: nine answers in ten finish within this time.</span>', `${P.table("Mean and percentile latency per contender", statisticHeads("Contender"), ALL.map((contender) => statisticRow(nameOf(contender), R.LATENCY[contender].total)).join(""))}${components.join("")}`)}</div>`;
};

/* Categories: the report card */
const GRADES = { strong: "Strong", mixed: "Mixed", weak: "Weak" };
const cellTexts = {
	right: (value, count) => `${Math.round(value * count)} of ${count} right`,
	win_rate: P.formatPercent,
	correct: P.formatPercent,
	latency: P.formatSeconds,
	cost: P.formatCost,
};
const missedIn = (category, contender) => R.questionsOf(category).filter(({ id }) => !R.RUNS[contender][id - 1].right);
const cellDetail = (category, contender) => {
	const missed = missedIn(category.id, contender);
	const helpers = ALL.filter((other) => other !== contender && missed.some(({ id }) => R.RUNS[other][id - 1].right)).map(nameOf);
	const shown = missed.length > 0 ? missed : R.questionsOf(category.id);
	const summary =
		missed.length === 0
			? `right on all ${category.count} questions.`
			: `${missed.length} of ${category.count} questions not right. ${helpers.length > 0 ? `${P.listed(helpers)} got some of them right.` : "Nobody got them right."}`;
	return `<div class="report-card-detail"><p><strong>${nameOf(contender)} on ${category.label}: </strong>${summary}</p><ul class="report-card-questions scroll-visible">${shown
		.map(
			(item) =>
				`<li><span class="report-card-question">${item.question}</span>${P.verdictTag(R.RUNS[contender][item.id - 1].right)}${P.button("text", { compare: item.id }, `${icon("columns", 14)}Compare`)}</li>`,
		)
		.join("")}</ul></div>`;
};
const categories = ({ metric, turned, cell }) => {
	const measure = R.MEASURES.find((item) => item.id === metric);
	const card = R.reportCardOf(metric);
	const spots = ALL.map((contender) => [
		contender,
		card.filter((category) => category.cells[contender].grade === "weak").map((category) => category.label),
	]).filter(([, weak]) => weak.length > 0);
	const lead =
		spots.length > 0
			? `Weak spots: ${spots.map(([contender, weak]) => `${nameOf(contender)} on ${weak.length === card.length ? "every category" : P.listed(weak)}`).join("; ")}.`
			: "No contender is weak in any category.";
	const cellButton = (category, contender) => {
		const { value, grade } = category.cells[contender];
		const key = `${category.id}|${contender}`;
		return `<button type="button" class="report-card-cell" data-grade="${grade}" data-key="${key}" aria-expanded="${cell === key}" ${P.sets({ cell: cell === key ? null : key })}><span class="report-card-cell-name">${turned ? category.label : nameOf(contender)}</span><strong>${GRADES[grade]}</strong><span class="mc-mono">${cellTexts[metric](value, category.count)}</span></button>`;
	};
	const detailOf = (isHere) => {
		const [categoryId, contender] = cell?.split("|") ?? [];
		return cell && isHere(categoryId, Number(contender))
			? cellDetail(
					card.find((category) => category.id === categoryId),
					Number(contender),
				)
			: "";
	};
	const rows = turned
		? ALL.map(
				(contender) =>
					`<div class="report-card-row"><strong class="report-card-contender">${nameOf(contender)}</strong>${card.map((category) => cellButton(category, contender)).join("")}</div>${detailOf((_, picked) => picked === contender)}`,
			)
		: card.map(
				(category) =>
					`<div class="report-card-row"><span class="report-card-category"><strong>${category.label}</strong><span>${category.count} questions</span></span>${ALL.map((contender) => cellButton(category, contender)).join("")}</div>${detailOf((picked) => picked === category.id)}`,
			);
	const heads = turned ? card.map((category) => category.label) : ALL.map(nameOf);
	const scale = measure.isShare
		? "Strong: 80% or more. Mixed: 50% to 80%. Weak: under 50%."
		: "Strong: within 25% of the best of its category. Mixed: up to twice as far. Weak: worse than that.";
	const tools = `<span class="report-card-tools">${P.button("quiet", { turned: !turned }, `${icon("arrow-left-right", 14)}Swap rows and columns`, `data-key="swap" aria-pressed="${turned}"`)}<span class="category-metric-picker"><label class="field-label" for="result-metric">${icon("gauge", 14)}Compare by</label>${P.select("result-metric", "metric", R.MEASURES, metric)}</span></span>`;
	return P.panel(
		"list-checks",
		"Report card",
		tools,
		`<p class="report-card-lead">${lead}</p><div class="report-card" style="--columns:${heads.length}"><div class="report-card-row report-card-head"><span>${turned ? "Contender" : "Category"}</span>${heads.map((label) => `<strong>${label}</strong>`).join("")}</div>${rows.join("")}</div><p class="hint">${measure.meaning} ${scale} Select a cell to see what it got wrong.</p>`,
		"report-card-panel",
	);
};

/* Questions */
const rightCount = (id) => ALL.filter((contender) => R.RUNS[contender][id - 1].right).length;
const FILTERS = [
	{ id: "all", label: "All", keeps: () => true },
	{ id: "disagree", label: "Contenders disagree", keeps: ({ id }) => rightCount(id) > 0 && rightCount(id) < ALL.length },
	{ id: "baseline", label: "Baseline not right", keeps: ({ id }) => !R.RUNS[R.BASELINE][id - 1].right },
	{ id: "nobody", label: "Nobody right", keeps: ({ id }) => rightCount(id) === 0 },
];
const ORDERS = [
	{ id: "testset", label: "Testset order" },
	{ id: "hardest", label: "Hardest first" },
];
const questions = ({ filter, order }) => {
	const matching = QUESTIONS.filter(FILTERS.find((item) => item.id === filter).keeps);
	const count = (id) => QUESTIONS.filter(FILTERS.find((item) => item.id === id).keeps).length;
	const row = (item) =>
		`<tr><td class="question-grid-question">${item.question}</td>${ALL.map((contender) => {
			const run = R.RUNS[contender][item.id - 1];
			return `<td class="question-grid-score mc-mono" data-verdict="${run.right ? "correct" : "wrong"}" title="${nameOf(contender)}: ${run.right ? "Correct" : "Wrong"}">${run.score}%</td>`;
		}).join(
			"",
		)}<td class="question-grid-action"><div class="question-grid-actions">${P.button("text", { compare: item.id }, `${icon("columns", 14)}Compare`)}${P.button("text", { audit: { id: item.id, contender: R.BASELINE } }, `${icon("list-tree", 14)}Audit${icon("arrow-right", 14)}`)}</div></td></tr>`;
	const rows =
		order === "hardest"
			? [...matching].sort((a, b) => rightCount(a.id) - rightCount(b.id)).map(row)
			: CATEGORIES.flatMap((category) => {
					const inside = matching.filter((item) => item.category === category.id);
					return inside.length > 0
						? [`<tr class="category-row"><th scope="colgroup" colspan="${ALL.length + 2}">${category.label}</th></tr>`, ...inside.map(row)]
						: [];
				});
	const heads = `<tr>${P.head("Question", "document")}${ALL.map((contender) => `<th scope="col" class="question-grid-score" title="${nameOf(contender)}">${P.columnName(contender)}</th>`).join("")}<th scope="col" class="question-grid-action"><span class="sr-only">Actions</span></th></tr>`;
	const tools = `<div class="question-grid-tools">${P.segmented("Show questions", "filter", FILTERS, (id) => id === filter)}${P.segmented("Order", "order", ORDERS, (id) => id === order)}</div>`;
	return P.panel(
		"list-checks",
		`Questions (${matching.length} of ${QUESTIONS.length})`,
		tools,
		`<p class="verdict-details">Contenders disagree on ${count("disagree")} questions, and nobody is right on ${count("nobody")}.</p>${P.table("Questions with the score of each contender", heads, rows.join(""), { className: "scoreboard question-grid", scroll: "table-scroll-capped question-grid-scroll" })}<p class="hint">Each cell is Correct, the judge score of that answer. Violet: right, grey: wrong. Compare opens the expected answer above every answer, and Audit shows each stage of the baseline answer.</p>`,
	);
};

/* Setup */
const toneOf = (row, contender) => (row.values[contender] === null ? "absent" : row.values[contender] === row.values[R.BASELINE] ? "same" : "changed");
const readout = (contender, isOpen) => {
	const settings = R.SETUP.flatMap((group) => group.rows);
	const columns = R.PIPELINES[contender].map(
		(column) =>
			`<div class="contender-stage"><span class="contender-stage-nodes">${column.stages.map(([label, kind]) => `<span class="pipeline-flow-node" data-kind="${kind}">${label}</span>`).join("")}</span><dl class="contender-readout">${column.settings
				.map((id) => settings.find((row) => row.id === id))
				.map(
					(row) =>
						`<div class="contender-readout-row"${toneOf(row, contender) === "changed" ? ' data-changed="true"' : ""}><dt>${row.label}</dt><dd>${row.values[contender] ?? "Not used"}</dd></div>`,
				)
				.join("")}</dl></div>`,
	);
	const architecture = settings[0].values[contender];
	return `<li class="contender-row"${isOpen ? ' data-expanded="true"' : ""}><div class="contender-head"><button type="button" class="contender-toggle" aria-expanded="${isOpen}" data-key="contender-${contender}" ${P.sets({ open: isOpen ? null : contender })}>${icon(isOpen ? "chevron-up" : "chevron-down", 16)}<span class="contender-name">${nameOf(contender)}</span></button>${P.isBaseline(contender) ? `<span class="tag">${icon("flag", 12)}Baseline</span>` : P.changeTag(contender)}</div>${isOpen ? `<fieldset class="contender-pipeline"><legend class="sr-only">${architecture} pipeline</legend><div class="contender-pipeline-head"><span class="contender-pipeline-title">Pipeline · ${architecture} · ${columns.length} stages</span></div><div class="contender-stages scroll-visible">${columns.join("")}</div></fieldset>` : ""}</li>`;
};
const setup = ({ open }) => {
	const key = ALL.map(
		(contender) =>
			`<li class="contender-key-entry"><span class="contender-identity-name"><span class="contender-key-name">${nameOf(contender)}</span>${P.changeTag(contender)}</span>${P.facts(contender)}</li>`,
	);
	const shared = [...R.SHARED_SETUP.slice(0, 2), ["Baseline", nameOf(R.BASELINE)], ...R.SHARED_SETUP.slice(2)].map(
		([label, value, mono]) => `<dt>${label}</dt><dd${mono ? ' class="mc-mono"' : ""}>${value}</dd>`,
	);
	const heads = `<tr>${P.head("Setting", "", 'scope="col" class="sticky-col"')}${ALL.map((contender) => `<th scope="col"><span class="setup-contender-head">${nameOf(contender)}${P.changeTag(contender)}</span></th>`).join("")}</tr>`;
	const rows = R.SETUP.map(
		(group) =>
			`<tr class="setup-group-row"><th scope="colgroup" colspan="${ALL.length + 1}">${group.label}</th></tr>${group.rows.map((row) => `<tr><th scope="row" class="sticky-col">${row.label}</th>${ALL.map((contender) => `<td class="setup-cell mc-mono" data-tone="${toneOf(row, contender)}">${row.values[contender] ?? "Not used"}</td>`).join("")}</tr>`).join("")}`,
	);
	return `<div class="result-stack">${P.section("users", "Contenders", `<ul class="contender-key">${key.join("")}</ul>`)}<div class="experiment-details">${P.section("flask", "Shared by every contender", `<dl class="knowledge-base-facts">${shared.join("")}</dl>`)}${P.section(
		"users",
		"Contenders",
		`<ul class="contender-list">${[R.BASELINE, ...ALL.filter((contender) => !P.isBaseline(contender))].map((contender) => readout(contender, contender === open)).join("")}</ul>${P.table("The setup of each contender", heads, rows.join(""), { className: "scoreboard setup-table", scroll: "table-scroll-capped" })}`,
		'<span class="mc-sub">Open a contender to read its pipeline. Violet marks a setting that differs from the baseline.</span>',
	)}</div></div>`;
};

/* Details. The console also renames and deletes here, which a sample cannot do. */
const details = () => {
	const models = R.MODELS_USED.map(
		([role, model, connection, source]) =>
			`<tr><th scope="row">${role}</th><td><code>${model}</code></td><td>${connection}</td><td class="muted">${source}</td></tr>`,
	);
	const stores = R.STORES_USED.map(
		([kind, store, version]) => `<tr><th scope="row">${kind}</th><td>${store}</td><td class="muted"><code>${version}</code></td></tr>`,
	);
	const headsOf = (labels) => `<tr>${labels.map((label) => P.head(label)).join("")}</tr>`;
	return `<div class="experiment-details">${P.section("scale", "Judge", `<p class="hint"><code>typesafe/jev</code> · prompt <code>acac2803c502</code> · ${SAMPLE_CASES * ALL.length} answers judged · $0.0480</p>`)}${P.section("cpu", "Models used", P.table("Models this experiment used", headsOf(["Role", "Model", "Connection", "Source"]), models.join("")))}${P.section("server", "Stores used", P.table("Stores this experiment used", headsOf(["Kind", "Store", "Version"]), stores.join("")))}</div>`;
};

/** Compare answers: the question and its expected answer, then the answer of each contender. */
export const compareAnswers = (id) => {
	const item = P.questionOf(id);
	const part = (mark, label, body) => `<div class="compare-reference-part"><p class="compare-reference-label">${icon(mark, 14)}${label}</p>${body}</div>`;
	const answers = ALL.map((contender) => {
		const run = R.RUNS[contender][id - 1];
		const stages = R.auditOf(contender, id);
		const answer = stages.at(-1);
		const score = (label, value) => `<div><dt>${label}</dt><dd class="mc-mono">${value}</dd></div>`;
		const evidence = `<div class="question-inspector"><div class="inspector-part"><h5 class="inspector-heading">${icon("scale", 14)}Judge</h5><dl class="inspector-scores">${score("Correct", `${run.score}%`)}${score("Complete", `${Math.max(6, run.score - (run.right ? 5 : 2))}%`)}${score("Faithful", run.right ? "95%" : "88%")}${score("Relevant", run.right ? "97%" : "71%")}</dl></div><div class="inspector-part"><h5 class="inspector-heading">${icon("document", 14)}${answer.input.length} passages sent to the model</h5><ol class="inspector-passages scroll-visible">${answer.input.map((passage) => `<li><span class="mc-mono mc-sub">${passage.label} · score ${passage.detail}</span><p>${esc(passage.text)}</p></li>`).join("")}</ol></div><div class="inspector-part"><h5 class="inspector-heading">${icon("clock", 14)}Stage times</h5><dl class="inspector-scores">${stages
			.filter((stage) => stage.milliseconds)
			.map((stage) => `<div><dt class="mc-mono">${stage.step}</dt><dd class="mc-mono">${P.formatStageTime(stage.milliseconds)}</dd></div>`)
			.join("")}</dl></div></div>`;
		return `<article class="compared-answer"><header class="compared-answer-side"><h4 class="compared-answer-title">${nameOf(contender)}</h4><div class="compared-answer-verdict">${P.verdictTag(run.right)}<span class="mc-mono compared-answer-score">${run.score}%</span>${P.isBaseline(contender) ? `<span class="tag">${icon("flag", 12)}Baseline</span>` : ""}</div><ul class="compared-answer-meta"><li>${icon("clock", 12)}${P.formatStageTime(run.milliseconds)}</li><li>${icon("coins", 12)}${P.formatCost(run.cost)}</li><li>${icon("document", 12)}${answer.input.length} passages</li></ul>${P.button("text", { compare: null, audit: { id, contender } }, `${icon("list-tree", 14)}Audit this answer${icon("arrow-right", 14)}`)}</header><div class="compared-answer-body">${P.answerText(
			answer.answer,
			answer.output.map((passage) => passage.label),
		)}${P.collapsible("Judge, passages and stage times", evidence, `evidence-${contender}`)}</div></article>`;
	});
	const sources =
		item.sources.length > 0
			? `<ul class="compare-reference-sources">${item.sources.map((file) => `<li class="tag tag-mono">${icon("document", 12)}${file}</li>`).join("")}</ul>`
			: "";
	return `<section class="compare-reference" aria-label="Question and expected answer">${part("message-square", "Question", `<p class="compare-reference-question">${item.question}</p>`)}${part("gauge", "Expected answer", `<div class="compare-reference-answer">${P.answerText(item.expected)}</div>${sources}`)}</section>${P.section("scale", `Answers of ${ALL.length} contenders`, `<div class="compared-answers">${answers.join("")}</div>`)}`;
};

export const VIEWS = [
	{ id: "overview", label: "Overview", icon: "trophy", markup: overview },
	{ id: "scoreboard", label: "Scoreboard", icon: "gauge", markup: scoreboard },
	{ id: "head_to_head", label: "Head to head", icon: "grid", markup: headToHead },
	{ id: "latency", label: "Latency", icon: "clock", markup: latency },
	{ id: "categories", label: "Categories", icon: "layout-grid", markup: categories },
	{ id: "questions", label: "Questions", icon: "document", markup: questions },
	{ id: "setup", label: "Setup", icon: "settings", markup: setup },
	{ id: "details", label: "Details", icon: "info", markup: details },
];
