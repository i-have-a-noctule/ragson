/* Option 11: Latency budget. Every configuration is read against a latency budget: which stage spends it, and what quality it buys. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 11;
const BUDGETS = [500, 1000, 1500, 2000, 3000, 5000];
const COSTS = [0.0005, 0.001, 0.002, 0.005];
const budget = () => Number(RC.val("o11-budget", "2000"));
const costBudget = () => Number(RC.val("o11-cost", "0.002"));
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

if (!document.getElementById("o11-style")) {
	const s = document.createElement("style");
	s.id = "o11-style";
	s.textContent = `
.o11-budget { display: flex; align-items: center; gap: 8px; }
.o11-budget .select { width: auto; min-width: 128px; }
.o11-rows { display: grid; gap: 2px; overflow-x: auto; }
.o11-row { display: grid; grid-template-columns: minmax(150px, 240px) minmax(160px, 1fr) 150px 150px 96px 84px; gap: 12px; align-items: center; min-height: 34px; font-size: 13px; }
.o11-row.no-quality { grid-template-columns: minmax(150px, 240px) minmax(160px, 1fr) 150px 84px; }
.o11-row.head { font-size: 11px; color: var(--text-subtle); min-height: 22px; }
.o11-track { position: relative; height: 18px; }
.o11-row.head .o11-track { height: 22px; }
.o11-line { position: absolute; top: -6px; bottom: -6px; width: 0; border-left: 1.5px dashed var(--text-strong); pointer-events: none; }
.o11-line-label { position: absolute; bottom: 2px; transform: translateX(-50%); font-family: var(--font-code); font-size: 11px; color: var(--text-strong); white-space: nowrap; }
.o11-cell { display: grid; gap: 2px; justify-items: end; }
.wf-track .o11-line { top: -4px; bottom: -4px; }
`;
	document.head.appendChild(s);
}

const budgetSelect = (id, label = "Latency budget") => `<div class="o11-budget"><label class="label" for="${id}">${I("timer", 14)}${esc(label)}</label><select class="select" id="${id}" data-change="o11-budget">${BUDGETS.map((b) => `<option value="${b}"${b === budget() ? " selected" : ""}>${fmt.ms(b)} p50</option>`).join("")}</select></div>`;
const vsTag = (ms, b) => { const d = ms - b; return d > 0 ? `<span class="tag err">over by ${fmt.ms(d)}</span>` : `<span class="tag brand">under by ${fmt.ms(-d)}</span>`; };
const costTag = (c, b) => (c > b ? `<span class="tag err">over ${fmt.cost(b)}</span>` : `<span class="tag brand">within ${fmt.cost(b)}</span>`);
/** Rows of stacked stage bars against the budget line. rows: [{label, groupMeans, p50, p95, correctness, cost}]. */
const budgetRows = (rows, b, { quality = true, costB = costBudget(), p95 = true } = {}) => {
	const scale = Math.max(b * 1.25, ...rows.map((r) => Math.max(sum(r.groupMeans), r.p95 || 0, r.p50 || 0))) || 1;
	const left = `${((b / scale) * 100).toFixed(2)}%`;
	const cls = quality ? "o11-row" : "o11-row no-quality";
	const head = `<div class="${cls} head"><span>Configuration</span><span class="o11-track"><span class="o11-line-label" style="left:${left}">budget ${fmt.ms(b)}</span></span><span class="end" style="text-align:right">p50</span>${quality && p95 ? `<span style="text-align:right">p95</span>` : ""}${quality ? `<span style="text-align:right">Correct</span>` : ""}<span style="text-align:right">Cost / case</span></div>`;
	return `<div class="o11-rows">${head}${rows.map((r) => `<div class="${cls}"><div>${r.label}</div><div class="o11-track">${r.groupMeans && sum(r.groupMeans) ? RC.latencyBar(r.groupMeans, scale) : `<div class="skel" style="height:18px"></div>`}<span class="o11-line" style="left:${left}"></span></div><div class="o11-cell">${r.p50 != null ? `<span class="mono">${fmt.ms(r.p50)}</span>${vsTag(r.p50, b)}` : `<span class="subtle small">waiting</span>`}</div>${quality && p95 ? `<div class="o11-cell">${r.p95 != null ? `<span class="mono">${fmt.ms(r.p95)}</span>${vsTag(r.p95, b)}` : ""}</div>` : ""}${quality ? `<div class="o11-cell">${r.correctness != null ? RC.meter(r.correctness, { best: r.best }) : ""}</div>` : ""}<div class="o11-cell">${r.cost != null ? `<span class="mono">${fmt.cost(r.cost)}</span>${costTag(r.cost, costB)}` : ""}</div></div>`).join("")}</div>${RC.latencyLegend()}`;
};
/** Mean, p95 and share of the total per stage step, from the stages of each result. */
const attribution = (results) => {
	if (!results.length) return [];
	const per = {}; const outliers = {};
	for (const r of results) { const sums = {}; for (const s of r.stages) { sums[s.step] = (sums[s.step] || 0) + s.ms; if (s.outlier) outliers[s.step] = (outliers[s.step] || 0) + 1; } for (const [k, v] of Object.entries(sums)) (per[k] ||= []).push(v); }
	const total = RC.mean(results.map((r) => r.latency));
	return Object.entries(per).map(([step, xs]) => { const m = xs.reduce((a, b) => a + b, 0) / results.length; return { step, mean: m, p95: RC.quantile(xs, 0.95), share: m / total, outliers: outliers[step] || 0 }; }).sort((a, b) => b.mean - a.mean);
};

// ---------------------------------------------------------------- Experiments (level 1)
const configAggs = (e) => e.configs.map((c, i) => ({ c, i, a: RC.expAgg(e, c.id) })).filter((x) => x.a);
const experimentsScreen = () => {
	const b = budget();
	const all = RC.store.experiments.flatMap((e) => configAggs(e).map((x) => ({ ...x, e })));
	const under = all.filter((x) => x.a.latency_p50 <= b);
	const fastest = [...all].sort((x, y) => x.a.latency_p50 - y.a.latency_p50)[0];
	const bestUnder = [...under].sort((x, y) => y.a.correctness - x.a.correctness)[0];
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Every configuration against a latency budget: which stage spends the time, and what quality it buys.", actions: `${budgetSelect("o11-budget-l1")}${btn({ label: "New budget check", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" })}` })}
	${RC.tiles([
		{ icon: "timer", label: "Latency budget", value: fmt.ms(b), note: "p50 per question" },
		{ icon: "check", label: "Configurations under budget", value: `${under.length} / ${all.length}`, note: "at p50, every experiment" },
		{ icon: "trophy", label: "Best correctness under budget", value: bestUnder ? fmt.pct(bestUnder.a.correctness) : "-", note: bestUnder ? esc(RC.cfgName(bestUnder.c)) : "no configuration fits" },
		{ icon: "zap", label: "Fastest p50", value: fastest ? fmt.ms(fastest.a.latency_p50) : "-", note: fastest ? esc(RC.cfgName(fastest.c)) : "" },
	])}
	${RC.table({ id: "o11-exps", columns: [
		{ key: "name", label: "Experiment", icon: "flask-conical", sort: (e) => e.name.toLowerCase(), render: (e) => `<div class="stack gap4">${RC.rowLink(e.name, "experiments/detail", { id: e.id })}<span class="small subtle">${esc(RC.DATASET[e.datasetId].name)} · ${e.configs.length} configurations</span></div>` },
		{ key: "status", label: "Status", icon: "activity", sort: (e) => e.status, render: (e) => (e.status === "running" ? `<div class="stack gap4" style="min-width:110px">${RC.pill("running", `Running ${Math.round(RC.expProgress(e) * 100)}%`)}${RC.progress(RC.expProgress(e))}</div>` : RC.pill(e.status)) },
		{ key: "best", label: "Best correctness", icon: "trophy", end: true, sort: (e) => RC.best(e, "correctness")?.agg.correctness ?? -1, render: (e) => { const x = RC.best(e, "correctness"); return x ? `<div class="stack gap4" style="justify-items:end">${RC.meter(x.agg.correctness, { best: true })}<span class="small subtle">${esc(RC.cfgName(x.cfg))}</span></div>` : `<span class="subtle">-</span>`; } },
		{ key: "p50", label: "Its p50", icon: "clock", end: true, sort: (e) => RC.best(e, "correctness")?.agg.latency_p50 ?? 1e9, render: (e) => { const x = RC.best(e, "correctness"); return x ? `<div class="stack gap4" style="justify-items:end"><span class="mono">${fmt.ms(x.agg.latency_p50)}</span>${vsTag(x.agg.latency_p50, b)}</div>` : `<span class="subtle">-</span>`; } },
		{ key: "p95", label: "Its p95", icon: "timer", end: true, sort: (e) => RC.best(e, "correctness")?.agg.latency_p95 ?? 1e9, render: (e) => { const x = RC.best(e, "correctness"); return x ? `<div class="stack gap4" style="justify-items:end"><span class="mono">${fmt.ms(x.agg.latency_p95)}</span>${vsTag(x.agg.latency_p95, b)}</div>` : `<span class="subtle">-</span>`; } },
		{ key: "under", label: "Under budget", icon: "check", end: true, sort: (e) => configAggs(e).filter((x) => x.a.latency_p50 <= b).length, render: (e) => { const xs = configAggs(e); return `<span class="mono">${xs.filter((x) => x.a.latency_p50 <= b).length} / ${xs.length}</span>`; } },
		{ key: "created", label: "Started", icon: "clock", end: true, sort: (e) => e.createdAt, firstDir: -1, render: (e) => `<span class="mono small">${fmt.ago(e.createdAt)}</span>` },
		{ key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` },
	], rows: RC.store.experiments, hint: "p50 and p95 of each experiment's most correct configuration, against the budget.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "timer", title: "No budget checks yet", text: "Pick configurations and a latency budget to see which stage spends it.", action: btn({ label: "New budget check", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New budget check (level 2)
const draftInit = () => ({ name: "", datasetId: "ds-rail", configs: ["simple", "hybrid", "hybrid_rerank"].map((a) => RC.newConfig(a)), baselineId: null, hypothesis: "", budget: budget(), costBudget: costBudget(), focus: null });
const previewHtml = (d) => {
	if (!d.configs.length) return RC.empty({ icon: "layers", title: "No configurations", text: "Add an architecture above to see its estimated stages against the budget." });
	const rows = d.configs.map((c, i) => { const e = RC.estimate(c, d.datasetId); return { label: RC.cfgChip(c, i), groupMeans: e.groupMeans, p50: e.latency_p50, cost: e.cost }; });
	return `${budgetRows(rows, d.budget, { quality: false, costB: d.costBudget })}<p class="hint" style="margin:6px 0 0">Estimated on ${esc(RC.DATASET[d.datasetId].name)}. Bars are mean stage times; the tag reads the p50. Quality is only known after the run.</p>`;
};
const newScreen = () => {
	const d = RC.ensureDraft(draftInit);
	const focus = d.configs.find((c) => c.id === d.focus);
	const count = (a) => d.configs.filter((c) => c.arch === a).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "timer", title: "New budget check", sub: "Set the budget first, then see which configurations fit before you run them." })}
	<div class="stepbar"><div class="sb-steps">${["Budgets", "Configurations", "Estimate", "Review"].map((s, i) => `<button type="button" class="sb-step" data-act="scroll-to" data-arg="o11-step-${i}"><span class="n">${i + 1}</span>${s}</button>`).join("")}</div><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} configurations`, icon: "play", variant: "primary", act: "o11-launch", disabled: !d.configs.length })}</div></div>
	<div class="section" id="o11-step-0"><div class="section-head">${I("timer", 16)}<span>1. Budgets</span><div class="sh-meta">the line every result is read against</div></div>
		<div class="form-grid">${RC.select({ id: "o11-d-budget", label: "Latency budget (p50 per question)", icon: "timer", value: String(d.budget), options: BUDGETS.map((b) => ({ id: String(b), label: fmt.ms(b) })), act: "o11-d-budget" })}${RC.select({ id: "o11-d-cost", label: "Cost budget per question", icon: "coins", value: String(d.costBudget), options: COSTS.map((c) => ({ id: String(c), label: fmt.cost(c) })), act: "o11-d-cost" })}</div>
	</div>
	<div class="section" id="o11-step-1"><div class="section-head">${I("layers", 16)}<span>2. Configurations</span><div class="sh-meta">select an architecture to add one with its defaults</div></div>
		<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${count(a.id) > 0}" data-act="o11-add-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}${count(a.id) ? ` <span class="tag brand">${count(a.id)}</span>` : ""}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>
		<div class="stack gap4">${d.configs.map((c, i) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--border-hairline)">${RC.cfgChip(c, i)}<span class="grow"></span>${btn({ label: c.id === d.focus ? "Close" : "Edit", icon: c.id === d.focus ? "x" : "pencil", variant: "text", act: "o11-focus", arg: c.id })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "x", label: "Remove", act: "cfg-remove", arg: c.id })}</div>`).join("")}</div>
		${focus ? `<div class="stack gap16" style="padding-top:8px"><div class="section-head">${I("pencil", 16)}<span>Edit ${esc(RC.cfgName(focus))}</span></div>${RC.configEditor(focus)}</div>` : ""}
	</div>
	<div class="section" id="o11-step-2"><div class="section-head">${I("chart-bar", 16)}<span>3. Estimated stages against the budget</span></div><div class="panel" id="o11-preview">${previewHtml(d)}</div></div>
	<div class="section" id="o11-step-3"><div class="section-head">${I("list-checks", 16)}<span>4. Review</span></div>
		<div class="form-grid">${RC.input({ id: "o11-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `Budget check at ${fmt.ms(d.budget)}` })}${RC.select({ id: "o11-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>
	</div>` };
};

// ---------------------------------------------------------------- Budget result (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const b = budget(); const cb = costBudget();
	const actions = `${budgetSelect("o11-budget-l2", "Budget")}${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "timer", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const aggs = exp.configs.map((c, i) => ({ c, i, a: RC.expAgg(exp, c.id) }));
	const done = aggs.filter((x) => x.a);
	const bestQ = done.length ? Math.max(...done.map((x) => x.a.correctness)) : null;
	const under = done.filter((x) => x.a.latency_p50 <= b);
	const bestUnder = [...under].sort((x, y) => y.a.correctness - x.a.correctness)[0];
	const fastest = [...done].sort((x, y) => x.a.latency_p50 - y.a.latency_p50)[0];
	const steps = done.flatMap((x) => attribution(exp.results[x.c.id]).map((s) => ({ ...s, c: x.c })));
	const topStep = [...steps].sort((x, y) => y.mean - x.mean)[0];
	const focusId = RC.val("o11-cfg", (bestUnder || fastest || aggs[0]).c.id);
	const focus = aggs.find((x) => x.c.id === focusId) || aggs[0];
	const res = exp.results[focus.c.id];
	const attr = attribution(res);
	const slow = [...res].sort((x, y) => y.latency - x.latency).slice(0, 6);
	const rows = aggs.map((x) => ({ label: RC.cfgChip(x.c, x.i, { tag: x.c.id === exp.baselineId ? "baseline" : "" }), groupMeans: x.a?.groupMeans, p50: x.a?.latency_p50, p95: x.a?.latency_p95, correctness: x.a?.correctness, best: x.a && x.a.correctness === bestQ, cost: x.a?.cost }));
	const points = done.map((x) => ({ x: x.a.latency_p50, y: x.a.correctness, label: RC.cfgName(x.c), color: x.a.latency_p50 <= b ? "var(--accent-brand)" : "var(--text-disabled)", arg: x.c.id, ring: x.c.id === focus.c.id }));
	const frontier = RC.pareto(done.map((x) => ({ id: x.c.id, quality: x.a.correctness, latency: x.a.latency_p50 }))).map((p) => p.id);
	const live = exp.status === "running" ? RC.panel({ title: "Live progress", icon: "activity", body: RC.liveLanes(exp) }) : "";
	return { title: exp.name, html: `${head}${error}
	${RC.tiles([
		{ icon: "check", label: "Under the budget", value: `${under.length} / ${done.length}`, note: `p50 at or under ${fmt.ms(b)}` },
		{ icon: "trophy", label: "Best correctness that fits", value: bestUnder ? fmt.pct(bestUnder.a.correctness) : "-", note: bestUnder ? esc(RC.cfgName(bestUnder.c)) : "no configuration fits the budget" },
		{ icon: "zap", label: "Fastest p50", value: fastest ? fmt.ms(fastest.a.latency_p50) : "-", note: fastest ? esc(RC.cfgName(fastest.c)) : "waiting for results" },
		{ icon: "hourglass", label: "Largest stage", value: topStep ? `<span style="font-size:18px">${esc(topStep.step)}</span>` : "-", note: topStep ? `${fmt.ms(topStep.mean)} mean on ${esc(RC.cfgName(topStep.c))}` : "" },
	])}
	<div class="grid12">${live}
		${RC.panel({ title: `Stages against the ${fmt.ms(b)} budget`, icon: "chart-bar", actions: `<span class="small subtle">bars are mean stage times · quality next to them</span>`, body: budgetRows(rows, b, { costB: cb }) })}
		${RC.panel({ cls: "span5", title: "Quality against latency", icon: "chart-scatter", body: points.length ? `${RC.chart.scatter({ points, frontier, xLabel: "latency p50", yLabel: "correctness", act: "o11-pick" })}<div class="legend"><span><span class="swatch" style="background:var(--accent-brand)"></span>under budget</span><span><span class="swatch" style="background:var(--text-disabled)"></span>over budget</span><span><span class="swatch" style="border:1px dashed var(--accent-brand)"></span>best trade-offs</span></div>` : `<p class="subtle small" style="margin:0">The chart appears when the first configuration finishes.</p>` })}
		${RC.panel({ cls: "span7", title: "Where the time goes", icon: "hourglass", actions: `<select class="select" style="width:auto;max-width:260px;height:32px" aria-label="Configuration" data-change="o11-cfg">${aggs.map((x) => `<option value="${x.c.id}"${x.c.id === focus.c.id ? " selected" : ""}>${esc(RC.cfgName(x.c))}</option>`).join("")}</select>`, body: attr.length ? `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Stage</th><th class="end">Mean</th><th class="end">p95</th><th class="end">Share of total</th><th class="end">Slow responses</th></tr></thead><tbody>${attr.map((s) => `<tr><td><span class="row" data-group="${RC.STEPS[s.step].group}"><span class="lat-swatch"></span><span class="mono">${esc(s.step)}</span><span class="small subtle">${esc(RC.STEPS[s.step].label)}</span></span></td><td class="end mono">${fmt.ms(s.mean)}</td><td class="end mono">${fmt.ms(s.p95)}</td><td class="end">${RC.meter(Math.min(1, s.share), { best: s === attr[0] })}</td><td class="end mono${s.outliers ? " err" : ""}">${s.outliers}</td></tr>`).join("")}</tbody></table></div><p class="hint" style="margin:0">Parallel stages overlap in time, so shares can add up to more than 100%.</p>` : `<p class="subtle small" style="margin:0">No finished cases for this configuration yet.</p>` })}
		${RC.panel({ title: `Slowest cases on ${RC.cfgName(focus.c)}`, icon: "snail", body: slow.length ? `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Question</th><th class="end">Latency</th><th>Slowest stage</th><th>Slow response</th><th>Result</th><th></th></tr></thead><tbody>${slow.map((r) => { const c = RC.CASE[r.caseId]; return `<tr><td><span class="mono subtle">${c.id}</span> ${esc(c.q)}</td><td class="end"><div class="o11-cell"><span class="mono">${fmt.ms(r.latency)}</span>${vsTag(r.latency, b)}</div></td><td class="mono">${esc(r.slowest)}</td><td>${r.outlier ? `<span class="tag err">${I("snail", 12)} ${esc(r.outlier)}</span>` : `<span class="subtle">-</span>`}</td><td>${RC.causeBadge(r.cause)}</td><td class="end">${btn({ label: "Trace", icon: "activity", variant: "text", act: "open-trace", arg: `${exp.id}|${focus.c.id}|${c.id}` })}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="subtle small" style="margin:0">No finished cases for this configuration yet.</p>` })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => {
	const b = budget();
	return `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question through several pipelines, each stage read against the latency budget.", actions: `${budgetSelect("o11-budget-runs")}${btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" })}` })}
	${RC.runTiles()}
	${RC.table({ id: "o11-runs", columns: [...RC.runColumns(), { key: "under", label: "Under budget", icon: "timer", end: true, sort: (r) => r.configs.filter((c) => r.results[c.id].latency <= b).length, render: (r) => `<span class="mono">${r.configs.filter((c) => r.results[c.id].latency <= b).length} / ${r.configs.length}</span>` }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: `Budget ${fmt.ms(b)} per answer. Open a run for its stage waterfall.`, countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and see which pipeline answers inside the budget.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;
};

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASE.c14.q, archs: ["simple", "hybrid_rerank", "agentic"], configs: [] }));
	const ests = d.archs.map((a) => ({ a, e: RC.estimate(RC.newConfig(a), "ds-rail") }));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and watch each pipeline spend the budget." })}
	<div class="stepbar"><span class="strong">Question and pipelines</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Run on ${d.archs.length} pipelines`, icon: "play", variant: "primary", act: "o11-run", disabled: !d.archs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o11-q", label: "Question", icon: "message-square", value: d.question, act: "o11-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${["c14", "c04", "c09", "c13"].map((id) => `<button type="button" class="btn btn-text btn-sm" data-act="o11-pick-q" data-arg="${id}">${I("corner-down-right", 12)}${esc(RC.CASE[id].q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Budget", icon: "timer", body: budgetSelect("o11-budget-run") })}
	${RC.section({ title: "Pipelines", icon: "layers", meta: "select one or more", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${d.archs.includes(a.id)}" data-act="o11-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>` })}
	${RC.section({ title: "Stages each pipeline runs", icon: "workflow", meta: "typical p50 on the Rail operations QA dataset", body: ests.length ? `<div class="stack">${ests.map(({ a, e }) => `<div class="row wrap"><span class="strong" style="min-width:150px">${esc(RC.ARCH[a].label)}</span>${RC.pipeline(RC.newConfig(a))}<span class="grow"></span><span class="mono">${fmt.ms(e.latency_p50)}</span>${vsTag(e.latency_p50, budget())}</div>`).join('<div class="hr"></div>')}</div>` : `<p class="subtle small" style="margin:0">Select a pipeline above.</p>` })}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const budgetWaterfall = (r, elapsed, max, b) => {
	const left = `${((b / max) * 100).toFixed(2)}%`;
	return `<div class="waterfall"><div class="wf-axis"><span>Stage</span><span class="o11-track" style="height:16px"><span class="o11-line-label" style="left:${left}">budget ${fmt.ms(b)}</span></span><span></span></div>${r.stages.filter((s) => s.start <= elapsed).map((s) => { const g = RC.STEPS[s.step].group; const shown = Math.min(s.ms, elapsed - s.start); return `<div class="wf-row"><span class="wf-name" title="${esc(RC.STEPS[s.step].label)}">${esc(s.step)}${s.outlier ? ` ${I("snail", 12, "err")}` : ""}</span><span class="wf-track"><span class="wf-bar${shown < s.ms ? " live" : ""}" data-group="${g}" style="left:${(s.start / max) * 100}%;width:${(shown / max) * 100}%"></span><span class="o11-line" style="left:${left}"></span></span><span class="num${s.outlier ? " err" : ""}">${fmt.ms(shown)}</span></div>`; }).join("")}</div>`;
};
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const b = budget(); const c = RC.CASE[run.caseId];
	const max = Math.max(RC.runLatency(run), b * 1.15);
	const fits = run.configs.filter((cfg) => run.results[cfg.id].latency <= b);
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: `${budgetSelect("o11-budget-rd", "Budget")}${RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" })}` })}
	${run.status === "completed" ? RC.tiles([
		{ icon: "check", label: "Inside the budget", value: `${fits.length} / ${run.configs.length}`, note: `${fmt.ms(b)} per answer` },
		{ icon: "check-check", label: "Correct inside the budget", value: String(fits.filter((cfg) => run.results[cfg.id].correct).length), note: "the answers worth their time" },
		{ icon: "zap", label: "Fastest answer", value: fmt.ms(Math.min(...run.configs.map((cfg) => run.results[cfg.id].latency))), note: esc(RC.cfgName(run.configs.reduce((a, x) => (run.results[x.id].latency < run.results[a.id].latency ? x : a)))) },
	]) : ""}
	<div class="grid12">${RC.panel({ title: "Stages against the budget", icon: "activity", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, RC.runLatency(run)))} / ${fmt.ms(RC.runLatency(run))}</span>`, body: `${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; return `<div class="stack gap4" style="padding:8px 0"><div class="row wrap">${RC.cfgChip(cfg, i)}<span class="grow"></span>${finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>${vsTag(r.latency, b)}${btn({ label: "Trace", icon: "activity", variant: "text", act: "o11-trace", arg: `${run.id}|${cfg.id}` })}` : RC.pill("running", "Answering")}</div>${budgetWaterfall(r, run.elapsed, max, b)}${finished ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>` : ""}</div>`; }).join('<div class="hr"></div>')}${RC.latencyLegend()}` })}</div>` };
};

RC.option({
	n: N, name: "Latency budget", idea: "Set a latency budget; see which stage spends it and which configurations stay under it.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o11-add-arch": (el) => { const d = RC.draft; const cfg = RC.newConfig(el.dataset.arg); d.configs.push(cfg); if (!d.baselineId) d.baselineId = cfg.id; RC.render(); },
		"o11-focus": (el) => { const d = RC.draft; d.focus = d.focus === el.dataset.arg ? null : el.dataset.arg; RC.render(); },
		"o11-launch": () => { const d = RC.draft; if (!d.configs.length) return RC.toast("Add a configuration first."); RC.ui.vals["o11-budget"] = String(d.budget); RC.ui.vals["o11-cost"] = String(d.costBudget); if (!d.name.trim()) d.name = `Budget check at ${fmt.ms(d.budget)}`; if (!d.configs.some((c) => c.id === d.baselineId)) d.baselineId = d.configs[0].id; RC.launchDraft(); },
		"o11-pick": (el) => RC.set("o11-cfg", el.dataset.arg),
		"o11-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o11-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.archs = d.archs.includes(a) ? d.archs.filter((x) => x !== a) : [...d.archs, a]; RC.render(); },
		"o11-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); if (!d.archs.length) return RC.toast("Select a pipeline first."); const run = RC.createRun({ question: d.question, configs: d.archs.map((a) => RC.newConfig(a)) }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o11-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId, caseId: RC.run(runId).caseId }); },
	},
	inputs: {
		"o11-budget": (el) => { if (RC.draft) RC.draft.budget = Number(el.value); RC.set("o11-budget", el.value); },
		"o11-d-budget": (el) => { RC.draft.budget = Number(el.value); RC.ui.vals["o11-budget"] = el.value; RC.render(); },
		"o11-d-cost": (el) => { RC.draft.costBudget = Number(el.value); RC.ui.vals["o11-cost"] = el.value; RC.render(); },
		"o11-cfg": (el) => RC.set("o11-cfg", el.value),
		"o11-question": (el) => { RC.draft.question = el.value; },
	},
	draftChanged: () => { const d = RC.draft; if (d?.configs && document.getElementById("o11-preview")) RC.patch("o11-preview", previewHtml(d)); },
});
})();
