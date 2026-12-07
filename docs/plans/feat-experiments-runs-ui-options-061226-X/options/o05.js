/* Option 05: Grid explorer. Two settings make a grid; each cell is one configuration, colored by the metric. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 5;
const PRESETS = { top_k: [3, 5, 8], min_similarity: [0, 0.2, 0.3, 0.4], candidate_count: [10, 20, 40], rerank_candidate_count: [10, 20, 40], judge_candidate_count: [10, 20, 40], rank_fusion_k: [20, 60, 120], variant_count: [2, 4, 6], seed_chunk_count: [3, 5, 8], max_hops: [0, 1, 2], max_iterations: [2, 4, 6], search_result_count: [3, 5, 8] };
const FIELDS = { index: { label: "Index (chunking)", values: RC.INDEXES.map((x) => x.id), name: (v) => RC.INDEX[v].label }, answerModel: { label: "Answer model", values: RC.ANSWER_MODELS.map((m) => m.id), name: (v) => v } };
const varLabel = (v) => FIELDS[v]?.label ?? RC.PARAMS[v].label;
const valName = (v, x) => FIELDS[v]?.name(x) ?? RC.paramFmt(v, x);
const variablesOf = (base) => [...Object.keys(base.params).filter((k) => !RC.PARAMS[k].bool), ...Object.keys(FIELDS)];
const defaultsFor = (v, base) => (FIELDS[v] ? FIELDS[v].values.slice(0, 3) : [...(PRESETS[v] || [base.params[v]])]);
const setVar = (cfg, v, x) => (FIELDS[v] ? { [v]: x } : { params: { [v]: x } });
const getVar = (cfg, v) => (FIELDS[v] ? cfg[v] : cfg.params[v]);
const heatColor = (t) => `rgb(182 171 255 / ${(0.06 + 0.62 * RC.clamp(t, 0, 1)).toFixed(2)})`;
const groupsOf = (r) => { const g = Object.fromEntries(RC.GROUPS.map((x) => [x.id, 0])); for (const s of r.stages) g[RC.STEPS[s.step].group] += s.ms; return g; };

/** Grid draft: one base config, a row setting and a column setting with their values. */
const deriveGrid = (d) => {
	d.configs = [];
	for (const rv of d.rowValues) for (const cv of d.colValues) {
		const same = getVar(d.base, d.rowVar) === rv && getVar(d.base, d.colVar) === cv;
		d.configs.push(same ? d.base : RC.cloneConfig(d.base, { ...setVar(d.base, d.rowVar, rv), ...setVar(d.base, d.colVar, cv), params: { ...(FIELDS[d.rowVar] ? {} : { [d.rowVar]: rv }), ...(FIELDS[d.colVar] ? {} : { [d.colVar]: cv }) } }));
	}
	d.baselineId = d.configs.includes(d.base) ? d.base.id : d.configs[0]?.id;
};
const gridInit = (extra = {}) => { const base = RC.newConfig("hybrid_rerank"); return { name: "", datasetId: "ds-rail", base, rowVar: "top_k", colVar: "min_similarity", rowValues: [3, 5, 8], colValues: [0, 0.2, 0.4], configs: [], extraConfigs: [base], hypothesis: "", ...extra }; };
/** The two axes of an experiment, when it is a grid. */
const axesOf = (configs) => { const d = RC.analyzeDesign(configs); if (d.varying.length !== 2) return null; const [row, col] = d.varying; return { row, col }; };
const cellOf = (configs, axes, rv, cv) => configs.find((c) => axes.row.valueOf(c) === rv && axes.col.valueOf(c) === cv);

const axisPicker = (d, which) => {
	const v = which === "row" ? d.rowVar : d.colVar; const other = which === "row" ? d.colVar : d.rowVar; const values = which === "row" ? d.rowValues : d.colValues;
	const pool = FIELDS[v] ? FIELDS[v].values : [...new Set([...(PRESETS[v] || []), ...values])].sort((a, b) => a - b);
	return `<div class="stack gap4">${RC.select({ id: `o5-${which}-var`, label: which === "row" ? "Rows" : "Columns", icon: which === "row" ? "rows-3" : "columns-3", value: v, options: variablesOf(d.base).filter((x) => x !== other).map((x) => ({ id: x, label: varLabel(x) })), act: "o5-var", arg: which })}<div class="row wrap">${pool.map((x) => `<button type="button" class="chip" style="cursor:pointer;border:0;${values.includes(x) ? "box-shadow:var(--elevation-selected);color:var(--text-strong)" : ""}" aria-pressed="${values.includes(x)}" data-act="o5-toggle" data-arg="${which}" data-value="${esc(JSON.stringify(x))}">${I(values.includes(x) ? "check" : "plus", 12)}<span class="mono">${esc(valName(v, x))}</span></button>`).join("")}</div></div>`;
};

// ---------------------------------------------------------------- Experiments (level 1)
const shapeOf = (e) => { const a = axesOf(e.configs); return a ? `${a.row.values.length} × ${a.col.values.length}` : null; };
const experimentsScreen = () => {
	const columns = [
		...RC.expColumns().filter((c) => c.key !== "design"),
		{ key: "shape", label: "Grid", icon: "grid-3x3", sort: (e) => (shapeOf(e) ? e.configs.length : 0), render: (e) => { const a = axesOf(e.configs); return a ? `<div class="stack gap4"><span class="mono strong">${shapeOf(e)}</span><span class="small subtle">${esc(a.row.label)} by ${esc(a.col.label)}</span></div>` : `<span class="small subtle">${e.configs.length} in a row</span>`; } },
		{ key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` },
	];
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Two settings make a grid. Read how they interact, cell by cell.", actions: btn({ label: "New grid", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o5-exps", columns, rows: RC.store.experiments, hint: "An experiment with one changed setting shows as a single row of cells.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "grid-3x3", title: "No grids yet", text: "Pick two settings and their values; every pair becomes one configuration.", action: btn({ label: "New grid", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New grid (level 2)
const previewGrid = (d) => {
	if (!d.configs.length) return `<p class="subtle small" style="margin:0">Pick at least one value on each axis.</p>`;
	const ests = d.configs.map((c) => RC.estimate(c, d.datasetId));
	const lo = Math.min(...ests.map((e) => e.latency_p50)); const hi = Math.max(...ests.map((e) => e.latency_p50));
	let i = 0;
	return `<div class="heat" style="grid-template-columns:minmax(80px,auto) repeat(${d.colValues.length}, minmax(70px,1fr))"><span class="h-head">${esc(RC.PARAMS[d.rowVar]?.short ?? varLabel(d.rowVar))} \\ ${esc(RC.PARAMS[d.colVar]?.short ?? varLabel(d.colVar))}</span>${d.colValues.map((cv) => `<span class="h-head">${esc(valName(d.colVar, cv))}</span>`).join("")}${d.rowValues.map((rv) => `<span class="h-head">${esc(valName(d.rowVar, rv))}</span>${d.colValues.map(() => { const e = ests[i]; const c = d.configs[i]; i += 1; return `<span class="h-cell" style="cursor:default;background:${heatColor(hi > lo ? 1 - (e.latency_p50 - lo) / (hi - lo) : 0.5)}" title="${esc(RC.cfgName(c))}"><span>${fmt.ms(e.latency_p50)}<br><span class="subtle small">${fmt.cost(e.costTotal)}</span></span></span>`; }).join("")}`).join("")}</div><div class="small subtle">Estimated p50 and total cost per cell. Brighter is faster. Quality is only known after the run.</div>`;
};
const newScreen = () => {
	const d = RC.ensureDraft(() => gridInit()); deriveGrid(d);
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "grid-3x3", title: "New grid", sub: "Pick two settings and their values. Every pair becomes one configuration." })}
	<div class="stepbar"><span class="strong">${d.rowValues.length} × ${d.colValues.length} = ${d.configs.length} configurations</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} configurations`, icon: "play", variant: "primary", act: "o5-launch", disabled: d.configs.length < 2 })}</div></div>
	${RC.section({ title: "Base pipeline", icon: "flag", meta: "the settings that stay fixed", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${a.id === d.base.arch}" data-act="o5-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>${RC.configEditor(d.base, { lockArch: true })}` })}
	${RC.section({ title: "Axes", icon: "grid-3x3", body: `<div class="grid12"><div class="span6">${axisPicker(d, "row")}</div><div class="span6">${axisPicker(d, "col")}</div></div>` })}
	${RC.section({ title: "Preview", icon: "timer", meta: `${d.configs.length} configurations × ${cases} cases = ${d.configs.length * cases} answers`, body: `<div id="o5-preview">${previewGrid(d)}</div>` })}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o5-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `${varLabel(d.rowVar)} by ${varLabel(d.colVar)}` })}${RC.select({ id: "o5-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>` })}` };
};

// ---------------------------------------------------------------- Heatmap (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const metric = RC.val("o5-metric", "correctness"); const m = RC.METRIC[metric];
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "grid-3x3", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}`;
	const metricSeg = RC.seg("o5-metric", ["correctness", "recall", "context_precision", "latency_p50", "cost"].map((x) => ({ id: x, label: RC.METRIC[x].label })), metric, "Metric");
	let axes = axesOf(exp.configs);
	const design = RC.analyzeDesign(exp.configs);
	const single = !axes && design.varying.length === 1;
	if (single) axes = { row: { label: "All", values: ["all"], valueOf: () => "all" }, col: design.varying[0] };
	if (!axes) return { title: exp.name, html: `${head}${RC.alert({ tone: "notice", title: `This experiment changes ${design.varying.length} settings at once`, body: "A grid needs two changed settings. The scoreboard compares the configurations instead." })}<div class="grid12" style="margin-top:12px">${RC.panel({ title: "Scoreboard", icon: "trophy", body: RC.scoreboard(exp, { baselineDeltas: true }) })}${RC.panel({ title: "Latency by stage", icon: "clock", body: RC.latencyRows(exp.configs.map((c, i) => ({ label: RC.cfgChip(c, i), groupMeans: RC.expAgg(exp, c.id)?.groupMeans || {} }))) + RC.latencyLegend() })}</div>` };
	const vals = exp.configs.map((c) => RC.expAgg(exp, c.id)?.[metric]).filter((v) => v != null);
	const lo = Math.min(...vals); const hi = Math.max(...vals);
	const norm = (v) => (hi > lo ? (m.higher ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)) : 0.5);
	const best = RC.best(exp, metric);
	const cell = (rv, cv) => {
		const c = cellOf(exp.configs, axes, rv, cv); if (!c) return `<span class="h-cell" style="cursor:default;background:var(--surface-nested)"><span class="subtle small">not run</span></span>`;
		const a = RC.expAgg(exp, c.id); const n = exp.results[c.id].length; const total = RC.casesOf(exp.datasetId).length;
		if (!a) return `<span class="h-cell" style="cursor:default;background:var(--surface-raised)"><span class="subtle small mono">0 / ${total}</span></span>`;
		return `<button type="button" class="h-cell" style="background:${heatColor(norm(a[metric]))};${best?.cfg.id === c.id ? "outline:1.5px solid var(--text-strong)" : ""}" data-act="o5-cell" data-arg="${c.id}" aria-label="${esc(`${axes.row.label} ${rv}, ${axes.col.label} ${cv}: ${RC.metricFmt(metric, a[metric])}`)}"><span>${RC.metricFmt(metric, a[metric])}${c.id === exp.baselineId ? `<br><span class="small subtle">baseline</span>` : n < total ? `<br><span class="small subtle">${n} / ${total}</span>` : ""}</span></button>`;
	};
	const marginal = (axis, other) => axis.values.map((v) => { const aggs = exp.configs.filter((c) => axis.valueOf(c) === v).map((c) => RC.expAgg(exp, c.id)).filter(Boolean); const meanV = aggs.length ? RC.mean(aggs.map((a) => a[metric])) : null; return { v, meanV }; });
	const bars = (axis) => { const rows = marginal(axis); const known = rows.filter((r) => r.meanV != null); const top = m.kind === "pct" ? 1 : Math.max(...known.map((r) => r.meanV), 1e-9); const bestV = known.length ? (m.higher ? Math.max(...known.map((r) => r.meanV)) : Math.min(...known.map((r) => r.meanV))) : null; return RC.hbars(rows.map((r) => ({ label: `<span class="mono">${esc(r.v)}</span>`, value: r.meanV == null ? 0 : r.meanV / top, text: r.meanV == null ? "-" : RC.metricFmt(metric, r.meanV), best: r.meanV === bestV }))); };
	const ba = best?.agg;
	return { title: exp.name, html: `${head}
	${RC.tiles([
		{ icon: "trophy", label: `Best cell on ${m.label}`, value: ba ? RC.metricFmt(metric, ba[metric]) : "-", note: best ? `${esc(axes.row.label)} ${esc(axes.row.valueOf(best.cfg))} · ${esc(axes.col.label)} ${esc(axes.col.valueOf(best.cfg))}` : "waiting for results" },
		{ icon: "grid-3x3", label: "Cells", value: `${exp.configs.filter((c) => exp.results[c.id].length).length} / ${exp.configs.length}`, note: single ? "one changed setting" : `${axes.row.values.length} × ${axes.col.values.length}` },
		{ icon: "arrow-up-down", label: "Spread across the grid", value: vals.length > 1 ? RC.delta(metric, m.higher ? lo : hi, m.higher ? hi : lo).text : "-", note: `worst to best ${esc(m.label.toLowerCase())}` },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "cells fill in live" : "" },
	])}
	<div class="grid12">
		${RC.panel({ cls: "span8", title: `${m.label} by ${axes.row.label} and ${axes.col.label}`, icon: "grid-3x3", actions: metricSeg, body: `<div class="heat" style="grid-template-columns:minmax(90px,auto) repeat(${axes.col.values.length}, minmax(64px,1fr))"><span class="h-head">${single ? "" : `${esc(axes.row.label)} \\ ${esc(axes.col.label)}`}</span>${axes.col.values.map((cv) => `<span class="h-head">${esc(cv)}</span>`).join("")}${axes.row.values.map((rv) => `<span class="h-head">${single ? esc(axes.col.label) : esc(rv)}</span>${axes.col.values.map((cv) => cell(rv, cv)).join("")}`).join("")}</div><div class="small subtle">${m.higher ? "Brighter is higher." : "Brighter is lower, so better."} The outlined cell is the best. Select a cell for its scores and causes.</div>` })}
		${RC.panel({ cls: "span4", title: "Effect of each axis", icon: "chart-bar", body: `${single ? "" : `<div class="caption">${esc(axes.row.label)}, averaged over the columns</div>${bars(axes.row)}<div class="hr"></div>`}<div class="caption">${esc(axes.col.label)}, averaged over the rows</div>${bars(axes.col)}` })}
		${RC.panel({ title: "Latency of each cell", icon: "clock", body: `${RC.latencyRows(exp.configs.map((c, i) => ({ label: `${RC.cfgChip(c, i)}`, groupMeans: RC.expAgg(exp, c.id)?.groupMeans || {} })))}${RC.latencyLegend()}` })}
	</div>` };
};
const cellDrawer = ({ expId, cfgId }) => {
	const exp = RC.experiment(expId); if (!exp) return null;
	const cfg = exp.configs.find((c) => c.id === cfgId); const a = RC.expAgg(exp, cfgId); if (!cfg || !a) return null;
	const base = exp.configs.find((c) => c.id === exp.baselineId); const ba = RC.expAgg(exp, exp.baselineId);
	return {
		title: RC.cfgName(cfg), description: `${a.n} cases scored${cfg.id === exp.baselineId ? " · baseline" : ""}`, wide: true,
		body: `${RC.section({ title: "Settings against the baseline", icon: "git-compare", body: `<div class="row wrap">${RC.diffTags(base, cfg)}</div>` })}
		${RC.section({ title: "Scores", icon: "target", body: `<table class="scoreboard"><thead><tr><th>Metric</th><th class="end">This cell</th><th class="end">Against baseline</th></tr></thead><tbody>${RC.METRICS.map((m) => { const dl = ba && cfg.id !== exp.baselineId ? RC.delta(m.id, ba[m.id], a[m.id]) : null; return `<tr><td>${I(m.icon, 14, "subtle")} ${esc(m.label)}</td><td class="end mono">${RC.metricFmt(m.id, a[m.id])}</td><td class="end mono ${dl ? dl.cls : "subtle"}">${dl ? dl.text : "-"}</td></tr>`; }).join("")}</tbody></table>` })}
		${RC.section({ title: "Why cases fail", icon: "circle-alert", body: RC.causeRows(a) })}
		${RC.section({ title: "Latency by stage", icon: "clock", body: `${RC.latencyRows([{ label: "This cell", groupMeans: a.groupMeans }, ...(ba && cfg.id !== exp.baselineId ? [{ label: "Baseline", groupMeans: ba.groupMeans }] : [])])}${RC.latencyLegend()}` })}`,
		actions: btn({ label: "Close", variant: "quiet", act: "drawer-close" }),
	};
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question across a small grid of two settings.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o5-runs", columns: [...RC.runColumns(), { key: "grid", label: "Grid", icon: "grid-3x3", render: (r) => { const a = axesOf(r.configs); return a ? `<span class="mono small">${a.row.values.length} × ${a.col.values.length}</span>` : `<span class="small subtle">${r.configs.length} in a row</span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its grid of answers.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question across two settings.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => gridInit({ question: RC.CASES[5].q, rowValues: [3, 5, 8], colValues: [0, 0.3], base: RC.newConfig("simple") }));
	if (!d.extraConfigs.includes(d.base)) d.extraConfigs = [d.base];
	deriveGrid(d);
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question across a small grid of two settings." })}
	<div class="stepbar"><span class="strong">${d.rowValues.length} × ${d.colValues.length} = ${d.configs.length} answers</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Run the grid of ${d.configs.length}`, icon: "play", variant: "primary", act: "o5-run", disabled: !d.configs.length || d.configs.length > 16 })}</div></div>
	${d.configs.length > 16 ? RC.alert({ title: "The grid is too large for one question", body: "Keep it at 16 cells or fewer, or run it as an experiment." }) : ""}
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o5-q", label: "Question", icon: "message-square", value: d.question, act: "o5-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 5 === 0).map((c) => `<button type="button" class="btn btn-text btn-sm" data-act="o5-pick-q" data-arg="${c.id}">${I("corner-down-right", 12)}${esc(c.q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Base pipeline", icon: "flag", body: RC.select({ id: "o5-run-arch", label: "Architecture", icon: "sliders-horizontal", value: d.base.arch, options: RC.ARCHITECTURES, act: "o5-run-arch" }) })}
	${RC.section({ title: "Axes", icon: "grid-3x3", body: `<div class="grid12"><div class="span6">${axisPicker(d, "row")}</div><div class="span6">${axisPicker(d, "col")}</div></div>` })}` };
};

// ---------------------------------------------------------------- Grid of answers (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const design = RC.analyzeDesign(run.configs);
	let axes = axesOf(run.configs);
	if (!axes) axes = { row: { label: "", values: ["all"], valueOf: () => "all" }, col: { label: design.varying.length === 1 ? design.varying[0].label : "Configuration", values: run.configs.map((x) => (design.varying.length === 1 ? design.varying[0].valueOf(x) : RC.cfgName(x))), valueOf: (x) => (design.varying.length === 1 ? design.varying[0].valueOf(x) : RC.cfgName(x)) } };
	const focusId = RC.val("o5-run-focus", run.configs[0].id);
	const focus = run.configs.find((x) => x.id === focusId) || run.configs[0];
	const fr = run.results[focus.id];
	const cell = (rv, cv) => {
		const cfg = cellOf(run.configs, axes, rv, cv); if (!cfg) return `<span class="h-cell" style="cursor:default;background:var(--surface-nested)"></span>`;
		const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency;
		return `<button type="button" class="h-cell" style="background:${finished ? (r.correct ? "rgb(182 171 255 / 0.45)" : "var(--tint-error)") : "var(--surface-raised)"};padding:8px;${cfg.id === focus.id ? "outline:1.5px solid var(--text-strong)" : ""}" data-act="ui-set" data-arg="o5-run-focus" data-value="${cfg.id}" aria-label="${esc(RC.cfgName(cfg))}"><span>${finished ? `${I(r.correct ? "check" : "circle-alert", 14)} <span class="mono">${fmt.ms(r.latency)}</span><br><span class="small subtle">${r.sentCount} passages</span>` : `${I("refresh-cw", 14, "spin")} <span class="small">answering</span>`}</span></button>`;
	};
	const finished = run.elapsed >= fr.latency;
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ cls: "span6", title: "Grid of answers", icon: "grid-3x3", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, RC.runLatency(run)))} / ${fmt.ms(RC.runLatency(run))}</span>`, body: `<div class="heat" style="grid-template-columns:minmax(70px,auto) repeat(${axes.col.values.length}, minmax(80px,1fr))"><span class="h-head">${axes.row.label ? `${esc(axes.row.label)} \\ ${esc(axes.col.label)}` : esc(axes.col.label)}</span>${axes.col.values.map((cv) => `<span class="h-head">${esc(cv)}</span>`).join("")}${axes.row.values.map((rv) => `<span class="h-head">${axes.row.label ? esc(rv) : ""}</span>${axes.col.values.map((cv) => cell(rv, cv)).join("")}`).join("")}</div><div class="small subtle">Violet is correct, coral is wrong. Select a cell to read its answer.</div>` })}
		${RC.panel({ cls: "span6", title: RC.cfgName(focus), icon: "message-square", actions: finished ? btn({ label: "Trace", icon: "activity", variant: "text", act: "o5-trace", arg: `${run.id}|${focus.id}` }) : "", body: finished ? `${RC.pill(fr.correct ? "pass" : "fail")} ${RC.causeBadge(fr.cause)}<blockquote class="quote${fr.correct ? " brand" : ""}">${esc(fr.answer)}</blockquote>${fr.cause ? `<div class="small subtle">${esc(fr.cause.detail)}</div>` : ""}<div class="hr"></div>${RC.passages(fr, { limit: 8 })}` : `${RC.waterfall(fr, { elapsed: run.elapsed })}` })}
		${RC.panel({ title: "Latency of each cell", icon: "clock", body: `${RC.latencyRows(run.configs.map((x, i) => ({ label: RC.cfgChip(x, i), groupMeans: groupsOf(run.results[x.id]) })))}${RC.latencyLegend()}` })}
	</div>` };
};

const toggleValue = (d, which, x) => { const key = which === "row" ? "rowValues" : "colValues"; d[key] = d[key].includes(x) ? d[key].filter((y) => y !== x) : [...d[key], x]; if (typeof x === "number") d[key].sort((a, b) => a - b); };
const setAxis = (d, which, v) => { if (which === "row") { d.rowVar = v; d.rowValues = defaultsFor(v, d.base); } else { d.colVar = v; d.colValues = defaultsFor(v, d.base); } };
const resetArch = (d, arch) => { d.base.arch = arch; d.base.params = { ...RC.ARCH[arch].defaults }; const vars = variablesOf(d.base); if (!vars.includes(d.rowVar)) setAxis(d, "row", vars[0]); if (!vars.includes(d.colVar) || d.colVar === d.rowVar) setAxis(d, "col", vars.find((x) => x !== d.rowVar)); };

RC.option({
	n: N, name: "Grid explorer", idea: "Two settings make a grid; each cell is one configuration, colored by the metric you pick.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	drawers: { "o5-cell": cellDrawer },
	actions: {
		"o5-arch": (el) => { resetArch(RC.draft, el.dataset.arg); RC.render(); },
		"o5-toggle": (el) => { toggleValue(RC.draft, el.dataset.arg, JSON.parse(el.dataset.value)); RC.render(); },
		"o5-launch": () => { const d = RC.draft; deriveGrid(d); if (!d.name.trim()) d.name = `${varLabel(d.rowVar)} by ${varLabel(d.colVar)} on ${RC.ARCH[d.base.arch].label}`; RC.launchDraft(); },
		"o5-cell": (el, ev, ctx) => RC.openDrawer("o5-cell", { expId: ctx.params.id, cfgId: el.dataset.arg }),
		"o5-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o5-run": () => { const d = RC.draft; deriveGrid(d); if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o5-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: {
		"o5-var": (el) => { setAxis(RC.draft, el.dataset.arg, el.value); RC.render(); },
		"o5-question": (el) => { RC.draft.question = el.value; },
		"o5-run-arch": (el) => { resetArch(RC.draft, el.value); RC.render(); },
	},
	draftChanged: () => { const d = RC.draft; if (d?.base && document.getElementById("o5-preview")) { deriveGrid(d); RC.patch("o5-preview", previewGrid(d)); } },
});
})();
