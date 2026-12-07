/* Option 01: Sweep lab. One baseline, one variable, a list of values. The result is the curve of that variable. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 1;
const SWEEPABLE = ["top_k", "min_similarity", "candidate_count", "rerank_candidate_count", "judge_candidate_count", "rank_fusion_k", "variant_count", "seed_chunk_count", "max_hops", "max_iterations", "search_result_count"];
const PRESETS = { top_k: [2, 3, 5, 8, 12], min_similarity: [0, 0.2, 0.3, 0.4, 0.5], candidate_count: [10, 20, 40, 80], rerank_candidate_count: [10, 20, 30, 50], judge_candidate_count: [10, 20, 30, 50], rank_fusion_k: [20, 60, 120], variant_count: [2, 3, 4, 6], seed_chunk_count: [3, 5, 8, 12], max_hops: [0, 1, 2, 3], max_iterations: [2, 4, 6, 8], search_result_count: [3, 5, 8] };
const FIELD_VARIABLES = [{ id: "index", label: "Index (chunking)", values: RC.INDEXES.map((x) => x.id), name: (v) => RC.INDEX[v].label }, { id: "answerModel", label: "Answer model", values: RC.ANSWER_MODELS.map((m) => m.id), name: (v) => v }];

/** The draft of a sweep: one baseline config, one variable, its values. Configs derive from them. */
const sweepDraft = () => RC.ensureDraft(() => { const base = RC.newConfig("hybrid_rerank"); return { name: "", datasetId: "ds-rail", base, variable: "top_k", values: [...PRESETS.top_k], configs: [], baselineId: null, hypothesis: "", extraConfigs: [base] }; });
const deriveConfigs = (d) => {
	const field = FIELD_VARIABLES.find((f) => f.id === d.variable);
	d.configs = d.values.map((v) => {
		const same = field ? d.base[d.variable] === v : d.base.params[d.variable] === v;
		if (same) return d.base;
		return field ? RC.cloneConfig(d.base, { [d.variable]: v }) : RC.cloneConfig(d.base, { params: { [d.variable]: v } });
	});
	d.baselineId = d.configs.includes(d.base) ? d.base.id : d.configs[0]?.id;
};
const valueName = (variable, v) => FIELD_VARIABLES.find((f) => f.id === variable)?.name(v) ?? RC.paramFmt(variable, v);
const variableLabel = (variable) => FIELD_VARIABLES.find((f) => f.id === variable)?.label ?? RC.PARAMS[variable].label;

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => {
	const tab = RC.val("o1-tab", "all");
	const rows = RC.store.experiments.filter((e) => tab === "all" || (tab === "sweeps" ? RC.analyzeDesign(e.configs).kind === "sweep" : RC.analyzeDesign(e.configs).kind !== "sweep"));
	const sweeps = RC.store.experiments.filter((e) => RC.analyzeDesign(e.configs).kind === "sweep").length;
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Change one setting, keep the rest fixed, and read its curve.", actions: btn({ label: "New sweep", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.tabs("o1-tab", [{ id: "all", label: "All", count: RC.store.experiments.length }, { id: "sweeps", label: "Sweeps", icon: "chart-line", count: sweeps }, { id: "other", label: "Comparisons", icon: "git-compare", count: RC.store.experiments.length - sweeps }], tab)}
	${RC.table({ id: "o1-exps", columns: [...RC.expColumns(), { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows, hint: "Each sweep changes one setting across its runs.", countLabel: `${rows.length} experiments`, selection: RC.expSelection(), empty: { icon: "chart-line", title: "No sweeps yet", text: "A sweep runs one baseline with one setting changed to each value you list.", action: btn({ label: "New sweep", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New sweep (level 2)
const newScreen = () => {
	const d = sweepDraft(); deriveConfigs(d);
	const arch = RC.ARCH[d.base.arch];
	const vars = [...Object.keys(d.base.params).filter((k) => SWEEPABLE.includes(k)), ...FIELD_VARIABLES.map((f) => f.id)];
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, title: "New sweep", html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "flask-conical", title: "New sweep", sub: "One baseline, one setting, several values. Everything else stays fixed." })}
	<div class="stepbar"><div class="sb-steps">${["Baseline", "Variable", "Values", "Review"].map((s, i) => `<button type="button" class="sb-step" data-act="scroll-to" data-arg="o1-step-${i}"><span class="n">${i + 1}</span>${s}</button>`).join("")}</div><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} configurations`, icon: "play", variant: "primary", act: "o1-launch", disabled: d.values.length < 2 })}</div></div>
	<div class="section" id="o1-step-0"><div class="section-head">${I("flag", 16)}<span>1. Baseline</span><div class="sh-meta">${esc(arch.desc)}</div></div>
		<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${a.id === d.base.arch}" data-act="o1-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>
		${RC.configEditor(d.base, { lockArch: true })}
	</div>
	<div class="section" id="o1-step-1"><div class="section-head">${I("sliders-horizontal", 16)}<span>2. The one setting that changes</span></div>
		<div class="choices">${vars.map((v) => `<button type="button" class="choice" aria-pressed="${v === d.variable}" data-act="o1-variable" data-arg="${v}"><span class="c-ico">${I(RC.PARAMS[v]?.icon || (v === "index" ? "layout-grid" : "cpu"), 16)}</span><span class="c-title">${esc(variableLabel(v))}</span><span class="c-desc">${esc(RC.PARAMS[v]?.desc || (v === "index" ? "Compare chunking strategies on the same pipeline." : "Compare answer models on the same retrieval."))}</span></button>`).join("")}</div>
	</div>
	<div class="section" id="o1-step-2"><div class="section-head">${I("list-ordered", 16)}<span>3. Values of ${esc(variableLabel(d.variable))}</span><div class="sh-meta">${RC.PARAMS[d.variable] ? `recommended ${esc(RC.PARAMS[d.variable].rec)}` : ""}</div></div>
		<div class="row wrap">${valueChoices(d)}</div>
		${RC.PARAMS[d.variable] && !RC.PARAMS[d.variable].bool ? `<div class="row" style="max-width:420px"><input class="input mono" id="o1-add" type="number" min="${RC.PARAMS[d.variable].min}" max="${RC.PARAMS[d.variable].max}" step="${RC.PARAMS[d.variable].step}" placeholder="Add a value" aria-label="Add a value">${btn({ label: "Add value", icon: "plus", variant: "secondary", act: "o1-add-value" })}</div>` : ""}
		${d.values.length < 2 ? RC.alert({ title: "Pick at least two values", body: "A sweep needs two points to draw a curve." }) : ""}
	</div>
	<div class="section" id="o1-step-3"><div class="section-head">${I("list-checks", 16)}<span>4. Review</span><div class="sh-meta">${d.configs.length} configurations × ${cases} cases = ${d.configs.length * cases} answers</div></div>
		<div class="form-grid">${RC.input({ id: "o1-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `${variableLabel(d.variable)} on ${arch.label}` })}${RC.select({ id: "o1-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>
		${RC.input({ id: "o1-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Past 8 passages the answer gets worse.", hint: "The result screen checks the curve against this sentence." })}
		<div id="o1-preview">${previewTable(d)}</div>
	</div>` };
};
const valueChoices = (d) => {
	const field = FIELD_VARIABLES.find((f) => f.id === d.variable);
	const p = RC.PARAMS[d.variable];
	const pool = field ? field.values : p.bool ? [true, false] : [...new Set([...(PRESETS[d.variable] || []), ...d.values])].sort((a, b) => a - b);
	return pool.map((v) => `<button type="button" class="chip" style="cursor:pointer;border:0;${d.values.includes(v) ? "box-shadow:var(--elevation-selected);color:var(--text-strong)" : ""}" aria-pressed="${d.values.includes(v)}" data-act="o1-toggle-value" data-arg="${esc(JSON.stringify(v))}">${d.values.includes(v) ? I("check", 12) : I("plus", 12)}<span class="mono">${esc(valueName(d.variable, v))}</span></button>`).join("");
};
const previewTable = (d) => {
	const ests = d.configs.map((c) => ({ c, e: RC.estimate(c, d.datasetId) }));
	const max = Math.max(...ests.map((x) => x.e.latency_p50));
	return `<div class="panel" style="padding:12px 16px"><div class="panel-title">${I("timer", 16)}<span>Estimated latency and cost before you run</span><div class="pt-actions small subtle">quality is only known after the run</div></div>
	${ests.map(({ c, e }) => `<div class="lat-row"><div class="row">${c.id === d.baselineId ? '<span class="tag brand">baseline</span>' : ""}<span class="mono strong">${esc(valueName(d.variable, d.variable in c.params ? c.params[d.variable] : c[d.variable]))}</span></div>${RC.latencyBar(e.groupMeans, max)}<div class="num">${fmt.ms(e.latency_p50)}<div class="subtle small">${fmt.cost(e.costTotal)}</div></div></div>`).join("")}${RC.latencyLegend()}</div>`;
};

// ---------------------------------------------------------------- Sweep result (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const design = RC.analyzeDesign(exp.configs);
	const metric = RC.val("o1-metric", "correctness");
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "chart-line", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const hypothesis = exp.hypothesis ? `<p class="lede" style="margin-bottom:16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : "";
	if (!design.sweepParam) return { title: exp.name, html: `${head}${error}${hypothesis}${RC.alert({ tone: "notice", title: `This experiment changes ${design.varying.length} settings at once`, body: "A sweep curve needs exactly one changed setting. The scoreboard below compares the configurations instead." })}<div class="grid12" style="margin-top:12px">${RC.panel({ title: "Scoreboard", icon: "trophy", body: RC.scoreboard(exp, { baselineDeltas: true }) })}${RC.panel({ title: "Latency by stage", icon: "clock", body: RC.latencyRows(exp.configs.map((c, i) => ({ label: RC.cfgChip(c, i), groupMeans: RC.expAgg(exp, c.id)?.groupMeans || {} }))) + RC.latencyLegend() })}${RC.panel({ title: "Every case", icon: "grid-3x3", body: RC.caseMatrix(exp) })}</div>` };
	const v = design.sweepParam;
	const points = exp.configs.map((c, i) => ({ c, i, value: v.valueOf(c), agg: RC.expAgg(exp, c.id) })).sort((a, b) => (v.numeric ? Number(a.value) - Number(b.value) : 0));
	const done = points.filter((p) => p.agg);
	const m = RC.METRIC[metric];
	const best = done.length ? [...done].sort((a, b) => (m.higher ? b.agg[metric] - a.agg[metric] : a.agg[metric] - b.agg[metric]))[0] : null;
	const baseAgg = RC.expAgg(exp, exp.baselineId);
	const fastest = done.length ? [...done].sort((a, b) => a.agg.latency_p50 - b.agg.latency_p50)[0] : null;
	const soFar = exp.status === "running" ? " so far" : "";
	const focus = RC.val("o1-focus", best ? best.c.id : exp.configs[0].id);
	const focusPoint = points.find((p) => p.c.id === focus) || points[0];
	const qualitySeries = [
		{ name: "Correctness", color: "var(--series-1)", values: points.map((p) => p.agg?.correctness ?? null) },
		{ name: "Evidence recall", color: "var(--series-2)", values: points.map((p) => p.agg?.recall ?? null) },
		{ name: "Context precision", color: "var(--series-3)", values: points.map((p) => p.agg?.context_precision ?? null), dash: true },
	];
	const verdict = best && baseAgg ? (() => { const dq = RC.delta(metric, baseAgg[metric], best.agg[metric]); const dl = RC.delta("latency_p50", baseAgg.latency_p50, best.agg.latency_p50); return `<strong class="strong">${esc(v.label)} = ${esc(best.value)}</strong> gives the best ${esc(m.label.toLowerCase())}: <span class="mono ${dq.cls}">${dq.text}</span> against the baseline, at <span class="mono ${dl.cls}">${dl.text}</span> latency${soFar ? ". Provisional: the remaining cases can change it" : ""}.`; })() : "The verdict appears when the first configuration finishes.";
	return { title: exp.name, html: `${head}${error}${hypothesis}
	${RC.tiles([
		{ icon: "trophy", label: `Best ${v.label}`, value: best ? esc(best.value) : "-", note: best ? `${RC.metricFmt(metric, best.agg[metric])} ${esc(m.label.toLowerCase())}${soFar}` : "waiting for results" },
		{ icon: "flag", label: "Baseline", value: esc(v.valueOf(exp.configs.find((c) => c.id === exp.baselineId))), note: baseAgg ? `${RC.metricFmt(metric, baseAgg[metric])} ${esc(m.label.toLowerCase())}` : "running" },
		{ icon: "zap", label: "Fastest value", value: fastest ? esc(fastest.value) : "-", note: fastest ? `${fmt.ms(fastest.agg.latency_p50)} p50` : "" },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "the curve fills in live" : `${fmt.cost(done.reduce((a, p) => a + p.agg.costTotal, 0))} spent` },
	])}
	<div class="grid12">
		${RC.panel({ cls: "span8", title: `Quality by ${v.label}`, icon: "chart-line", actions: RC.seg("o1-metric", ["correctness", "recall", "groundedness", "hallucination"].map((x) => ({ id: x, label: RC.METRIC[x].label })), metric, "Metric for the verdict"), body: `${RC.chart.line({ xs: points.map((p) => p.value), series: v.numeric ? qualitySeries : qualitySeries.slice(0, 2), highlight: best ? points.indexOf(best) : undefined, xLabel: v.label, act: "o1-point" })}<div class="legend">${qualitySeries.map((s) => `<span><span class="swatch" style="background:${s.color}"></span>${esc(s.name)}</span>`).join("")}<span><span class="swatch" style="background:var(--accent-brand)"></span>best for ${esc(m.label.toLowerCase())}</span></div>` })}
		${RC.panel({ cls: "span4", title: "Verdict", icon: "gavel", body: `<p style="margin:0;color:var(--text-body);line-height:1.6">${verdict}</p>${exp.hypothesis && best ? `<div class="hr"></div><div class="small subtle">Your expectation: ${esc(exp.hypothesis)}</div>` : ""}<div class="hr"></div><div class="stack gap4">${points.map((p) => `<button type="button" class="choice" style="grid-template-columns:auto 1fr auto;padding:8px 10px" aria-pressed="${p.c.id === focus}" data-act="ui-set" data-arg="o1-focus" data-value="${p.c.id}"><span class="mono strong">${esc(p.value)}</span><span class="small subtle">${p.c.id === exp.baselineId ? "baseline" : ""}</span><span class="mono small">${p.agg ? RC.metricFmt(metric, p.agg[metric]) : `${exp.results[p.c.id].length}/${RC.casesOf(exp.datasetId).length}`}</span></button>`).join("")}</div>` })}
		${RC.panel({ cls: "span7", title: `Latency by ${v.label}`, icon: "clock", body: `${RC.latencyRows(points.map((p) => ({ label: `<span class="mono strong">${esc(p.value)}</span>`, groupMeans: p.agg?.groupMeans || {} })))}${RC.latencyLegend()}` })}
		${RC.panel({ cls: "span5", title: `Why cases fail at ${v.label} = ${focusPoint.value}`, icon: "circle-alert", body: RC.causeRows(focusPoint.agg) })}
		${RC.panel({ title: "Every case at every value", icon: "grid-3x3", actions: `<span class="small subtle">columns are values in sweep order · select a mark for its trace</span>`, body: RC.caseMatrix(exp, { configs: points.map((p) => p.c) }) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question through several values of one setting, stage by stage.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o1-runs", columns: [...RC.runColumns(), { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its stage waterfall per value.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and watch every value of a setting answer it.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => { const base = RC.newConfig("hybrid_rerank"); return { name: "", datasetId: "ds-rail", question: RC.CASES[3].q, base, variable: "top_k", values: [3, 5, 8], configs: [], extraConfigs: [base] }; });
const newRunScreen = () => {
	const d = runDraft(); deriveConfigs(d);
	const vars = [...Object.keys(d.base.params).filter((k) => SWEEPABLE.includes(k)), ...FIELD_VARIABLES.map((f) => f.id)];
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and compare the values of one setting on it." })}
	<div class="stepbar"><span class="strong">Question, baseline, setting</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Run on ${d.configs.length} values`, icon: "play", variant: "primary", act: "o1-run" })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o1-q", label: "Question", icon: "message-square", value: d.question, act: "o1-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 3 === 0).map((c) => `<button type="button" class="btn btn-text btn-sm" data-act="o1-pick-q" data-arg="${c.id}">${I("corner-down-right", 12)}${esc(c.q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Baseline", icon: "flag", body: `${RC.select({ id: "o1-run-arch", label: "Architecture", icon: "sliders-horizontal", value: d.base.arch, options: RC.ARCHITECTURES, act: "o1-run-arch" })}` })}
	${RC.section({ title: "Setting and values", icon: "list-ordered", body: `<div class="seg" role="group" aria-label="Setting">${vars.map((v) => `<button type="button" aria-pressed="${v === d.variable}" data-act="o1-variable" data-arg="${v}">${esc(variableLabel(v))}</button>`).join("")}</div><div class="row wrap">${valueChoices(d)}</div>` })}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const max = RC.runLatency(run);
	const focus = RC.val("o1-run-focus", run.configs[0].id);
	const fr = run.results[focus] || run.results[run.configs[0].id];
	const design = RC.analyzeDesign(run.configs);
	const label = (cfg) => (design.sweepParam ? `${design.sweepParam.label} ${design.sweepParam.valueOf(cfg)}` : RC.cfgName(cfg));
	const done = run.status === "completed";
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: "Stages on one time axis", icon: "activity", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, max))} / ${fmt.ms(max)}</span>`, body: `${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; return `<div class="stack gap4" style="padding:6px 0"><div class="row">${RC.cfgChip(cfg, i)}<span class="small subtle">${esc(label(cfg))}</span><span class="grow"></span>${finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>` : RC.pill("running", "Answering")}${RC.btn({ label: "Passages", icon: "file-text", variant: "text", act: "ui-set", arg: "o1-run-focus", extra: { "data-value": cfg.id } })}</div>${RC.waterfall(r, { elapsed: run.elapsed, max })}</div>`; }).join('<div class="hr"></div>')}${RC.latencyLegend()}` })}
		${done ? RC.panel({ cls: "span6", title: `Answers`, icon: "message-square", body: run.configs.map((cfg, i) => { const r = run.results[cfg.id]; return `<div class="stack gap4"><div class="row">${RC.cfgChip(cfg, i)}${RC.causeBadge(r.cause)}</div><blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${esc(r.cause.detail)}</div>` : ""}</div>`; }).join('<div class="hr"></div>') }) : ""}
		${done ? RC.panel({ cls: "span6", title: `Passages for ${label(run.configs.find((x) => x.id === focus) || run.configs[0])}`, icon: "file-text", actions: `<span class="small subtle">${fr.pool} candidates · top_k ${fr.k}</span>`, body: RC.passages(fr) }) : ""}
	</div>` };
};

RC.option({
	n: N, name: "Sweep lab", idea: "Pick a baseline and one setting; the result is the curve of that setting.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o1-arch": (el) => { const d = RC.draft; d.base.arch = el.dataset.arg; d.base.params = { ...RC.ARCH[el.dataset.arg].defaults }; if (!(d.variable in d.base.params) && !FIELD_VARIABLES.some((f) => f.id === d.variable)) { d.variable = "top_k"; d.values = [...PRESETS.top_k]; } if (d.variable === "top_k" && !("top_k" in d.base.params)) { d.variable = "max_iterations"; d.values = [...PRESETS.max_iterations]; } RC.render(); },
		"o1-variable": (el) => { const d = RC.draft; d.variable = el.dataset.arg; const f = FIELD_VARIABLES.find((x) => x.id === d.variable); d.values = f ? [...f.values] : RC.PARAMS[d.variable].bool ? [true, false] : [...(PRESETS[d.variable] || [d.base.params[d.variable]])]; RC.render(); },
		"o1-toggle-value": (el) => { const d = RC.draft; const v = JSON.parse(el.dataset.arg); d.values = d.values.includes(v) ? d.values.filter((x) => x !== v) : [...d.values, v]; if (typeof v === "number") d.values.sort((a, b) => a - b); RC.render(); },
		"o1-add-value": () => { const d = RC.draft; const p = RC.PARAMS[d.variable]; const raw = Number(document.getElementById("o1-add").value); if (Number.isNaN(raw) || document.getElementById("o1-add").value === "") return RC.toast("Type a number first."); const v = RC.clamp(raw, p.min, p.max); if (!d.values.includes(v)) d.values = [...d.values, v].sort((a, b) => a - b); RC.render(); },
		"o1-launch": () => { const d = RC.draft; deriveConfigs(d); if (!d.name.trim()) d.name = `${variableLabel(d.variable)} on ${RC.ARCH[d.base.arch].label}`; RC.launchDraft(); },
		"o1-point": (el, ev, ctx) => { const exp = RC.experiment(ctx.params.id); const design = RC.analyzeDesign(exp.configs); const v = design.sweepParam; const sorted = [...exp.configs].sort((a, b) => (v.numeric ? Number(v.valueOf(a)) - Number(v.valueOf(b)) : 0)); RC.set("o1-focus", sorted[Number(el.dataset.arg)].id); },
		"o1-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o1-run": () => { const d = RC.draft; deriveConfigs(d); if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
	},
	inputs: {
		"o1-question": (el) => { RC.draft.question = el.value; },
		"o1-run-arch": (el) => { const d = RC.draft; d.base.arch = el.value; d.base.params = { ...RC.ARCH[el.value].defaults }; if (!(d.variable in d.base.params) && !FIELD_VARIABLES.some((f) => f.id === d.variable)) { d.variable = Object.keys(d.base.params)[0]; d.values = [...(PRESETS[d.variable] || [d.base.params[d.variable]])]; } RC.render(); },
	},
	draftChanged: () => { const d = RC.draft; if (d?.base && document.getElementById("o1-preview")) { deriveConfigs(d); RC.patch("o1-preview", previewTable(d)); } },
});
})();
