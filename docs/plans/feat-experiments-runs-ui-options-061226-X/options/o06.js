/* Option 06: Pareto frontier. Quality against latency or cost; keep only the configurations that nothing else beats. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 6;
const PRESETS = {
	cheap: { label: "Cheap", icon: "coins", make: () => RC.newConfig("simple", { embeddingModel: "bge-m3", answerModel: "llama-3.3-70b", params: { top_k: 3 } }) },
	balanced: { label: "Balanced", icon: "scale", make: () => RC.newConfig("hybrid") },
	quality: { label: "Best quality", icon: "trophy", make: () => RC.newConfig("hybrid_rerank", { answerModel: "claude-haiku-4-5", params: { top_k: 8 } }) },
};
const AXES = { p50: { key: "latency_p50", label: "Latency p50", fmt: fmt.ms }, p95: { key: "latency_p95", label: "Latency p95", fmt: fmt.ms }, cost: { key: "cost", label: "Cost per case", fmt: fmt.cost } };
const Y_METRICS = ["correctness", "recall", "context_precision", "groundedness"];

// ---------------------------------------------------------------- shared helpers
const focusId = (d) => (d.configs.some((c) => c.id === RC.val("focusCfg")) ? RC.val("focusCfg") : d.configs[0]?.id);
const configList = (d) => `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row"><button type="button" class="choice grow" style="grid-template-columns:auto 1fr auto" aria-pressed="${c.id === focusId(d)}" data-act="ui-set" data-arg="focusCfg" data-value="${c.id}"><span class="swatch" style="background:${RC.seriesColor(i)};margin-top:4px"></span><span class="c-title">${i + 1}. ${esc(RC.cfgName(c))}</span><span class="mono small subtle">${c.id === d.baselineId ? "baseline" : ""}</span></button>${RC.iconBtn({ icon: "flag", label: "Make baseline", act: "draft-baseline", arg: c.id, disabled: c.id === d.baselineId })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, disabled: d.configs.length < 2 })}</div>`).join("")}</div>`;
const presetButtons = () => `<div class="row wrap">${Object.entries(PRESETS).map(([id, p]) => btn({ label: `Add ${p.label.toLowerCase()}`, icon: p.icon, variant: "quiet", act: "o6-preset", arg: id })).join("")}${btn({ label: "Add custom", icon: "plus", variant: "secondary", act: "o6-custom" })}</div>`;
/** Estimated latency and cost only: quality is unknown before the run. */
const preview = (d, datasetId) => {
	if (!d.configs.length) return "";
	const focus = focusId(d);
	const ests = d.configs.map((c, i) => ({ c, i, e: RC.estimate(c, datasetId) }));
	const maxCost = Math.max(...ests.map((x) => x.e.cost));
	const chart = RC.chart.scatter({ points: ests.map((x) => ({ x: x.e.latency_p50, y: x.e.cost / maxCost, label: `${x.i + 1} ${RC.ARCH[x.c.arch].short}`, color: RC.seriesColor(x.i), arg: x.c.id, showLabel: true, ring: x.c.id === focus })), yFmt: (v) => fmt.cost(v * maxCost), yMin: 0, xLabel: "Estimated latency p50", yLabel: "Cost per case", h: 260, act: "o6-pick" });
	return `<div class="panel" style="padding:14px 16px"><div class="panel-title">${I("chart-scatter", 16)}<span>Where each configuration will land on speed and cost</span><div class="pt-actions small subtle">quality appears after the run</div></div>${chart}
	<table class="scoreboard"><thead><tr><th>Configuration</th><th class="end">Est. latency p50</th><th class="end">Est. cost per case</th><th class="end">Est. total</th></tr></thead><tbody>${ests.map(({ c, i, e }) => `<tr><td>${RC.cfgChip(c, i)}</td><td class="end mono">${fmt.ms(e.latency_p50)}</td><td class="end mono">${fmt.cost(e.cost)}</td><td class="end mono">${fmt.cost(e.costTotal)}</td></tr>`).join("")}</tbody></table></div>`;
};
const frontierIds = (pts, yKey, xKey) => RC.pareto(pts.map((p) => ({ id: p.c.id, quality: p.agg[yKey], latency: p.agg[xKey] }))).map((p) => p.id);
const aggPoints = (exp) => exp.configs.map((c, i) => ({ c, i, agg: RC.expAgg(exp, c.id) })).filter((p) => p.agg);
const roundUp = (v, step) => Math.ceil(v / step) * step;

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Quality against latency and cost. Keep the configurations that nothing else beats.", actions: btn({ label: "New frontier", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o6-exps", columns: [...RC.expColumns(), { key: "frontier", label: "Frontier", icon: "chart-scatter", end: true, sort: (e) => { const p = aggPoints(e); return p.length ? frontierIds(p, "correctness", "latency_p50").length : -1; }, render: (e) => { const p = aggPoints(e); return p.length ? `<span class="mono">${frontierIds(p, "correctness", "latency_p50").length} of ${e.configs.length}</span>` : `<span class="subtle">-</span>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Frontier: configurations no other one beats on correctness and latency p50.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "chart-scatter", title: "No experiments yet", text: "Run a few configurations to see which ones are worth their latency and cost.", action: btn({ label: "New frontier", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New frontier (level 2)
const expDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", configs: [PRESETS.cheap.make(), PRESETS.balanced.make(), PRESETS.quality.make()], baselineId: null, hypothesis: "" }));
const newScreen = () => {
	const d = expDraft();
	const focus = RC.draftConfig(focusId(d));
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "chart-scatter", title: "New frontier", sub: "Add the configurations you can afford. The run finds the ones worth keeping." })}
	<div class="stepbar"><span class="strong">${d.configs.length} configurations × ${cases} cases</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} configurations`, icon: "play", variant: "primary", act: "o6-launch", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Configurations", icon: "layers", meta: "start from a preset, then tune", body: `${presetButtons()}${configList(d)}` })}
	${focus ? RC.section({ title: `Edit ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) }) : ""}
	${RC.section({ title: "Before you run", icon: "timer", body: `<div id="o6-preview">${preview(d, d.datasetId)}</div>` })}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o6-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Speed against quality" })}${RC.select({ id: "o6-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>${RC.input({ id: "o6-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Hybrid BM25 stays on the frontier at under one second." })}` })}` };
};

// ---------------------------------------------------------------- Frontier result (level 2)
const caps = (exp, pts) => {
	const maxLat = roundUp(Math.max(1, ...pts.map((p) => p.agg.latency_p95)), 50);
	const maxCost = Math.max(0.00001, ...pts.map((p) => p.agg.cost)) * 1.02;
	return { maxLat, maxCost, lat: Number(RC.val(`o6-lat-${exp.id}`, maxLat)), cost: Number(RC.val(`o6-cost-${exp.id}`, maxCost)) };
};
const inside = (p, cap) => p.agg.latency_p95 <= cap.lat && p.agg.cost <= cap.cost;
const chartHtml = (exp) => {
	const pts = aggPoints(exp); if (!pts.length) return RC.empty({ icon: "chart-scatter", title: "No finished cases yet", text: "Each configuration lands on the chart when its first case finishes." });
	const ax = AXES[RC.val("o6-x", "p50")]; const y = RC.val("o6-y", "correctness"); const cap = caps(exp, pts);
	const front = frontierIds(pts, y, ax.key); const focus = RC.val("o6-focus", null);
	return `${RC.chart.scatter({ points: pts.map((p) => ({ x: p.agg[ax.key], y: p.agg[y], label: `${p.i + 1} ${RC.ARCH[p.c.arch].short}`, color: RC.seriesColor(p.i), arg: p.c.id, dim: !inside(p, cap), ring: p.c.id === focus, r: front.includes(p.c.id) ? 8 : 6, showLabel: pts.length <= 9 })), frontier: front, xFmt: ax.fmt, xLabel: ax.label, yLabel: RC.METRIC[y].label, act: "o6-pick", h: 320 })}
	<div class="legend"><span><span class="swatch" style="background:transparent;box-shadow:inset 0 0 0 1.5px var(--accent-brand)"></span>frontier (dashed line)</span><span><span class="swatch" style="background:var(--text-disabled)"></span>faded: outside your limits</span><span>${exp.status === "running" ? "partial results, the chart moves while cases finish" : `${pts.length} configurations`}</span></div>`;
};
const recHtml = (exp) => {
	const pts = aggPoints(exp); if (!pts.length) return "";
	const ax = AXES[RC.val("o6-x", "p50")]; const y = RC.val("o6-y", "correctness"); const cap = caps(exp, pts); const m = RC.METRIC[y];
	const sorted = (list) => [...list].sort((a, b) => b.agg[y] - a.agg[y] || a.agg[ax.key] - b.agg[ax.key]);
	const fit = sorted(pts.filter((p) => inside(p, cap)))[0]; const top = sorted(pts)[0];
	if (!fit) return RC.alert({ tone: "notice", title: "No configuration meets both limits", body: "Raise the latency or the cost limit to see a recommendation." });
	const gap = top !== fit ? RC.delta(y, fit.agg[y], top.agg[y]) : null;
	return `<div class="stack gap4"><span class="caption">Best under your limits</span><div class="row wrap">${RC.cfgChip(fit.c, fit.i)}</div>
	<dl class="kv"><dt>${I(m.icon, 14)}${esc(m.label)}</dt><dd class="mono brand">${RC.metricFmt(y, fit.agg[y])}</dd><dt>${I("timer", 14)}Latency p95</dt><dd class="mono">${fmt.ms(fit.agg.latency_p95)}</dd><dt>${I("coins", 14)}Cost per case</dt><dd class="mono">${fmt.cost(fit.agg.cost)}</dd></dl>
	${gap ? `<p class="small subtle" style="margin:0">${esc(RC.cfgName(top.c))} scores <span class="mono ${gap.cls}">${gap.text}</span> more but breaks a limit: ${fmt.ms(top.agg.latency_p95)} p95, ${fmt.cost(top.agg.cost)} per case.</p>` : `<p class="small subtle" style="margin:0">It is also the best overall on ${esc(m.label.toLowerCase())}.</p>`}
	${btn({ label: "See its failures", icon: "circle-alert", variant: "text", act: "ui-set", arg: "o6-focus", extra: { "data-value": fit.c.id } })}</div>`;
};
const dominatedHtml = (exp) => {
	const pts = aggPoints(exp); const ax = AXES[RC.val("o6-x", "p50")]; const y = RC.val("o6-y", "correctness");
	const front = frontierIds(pts, y, ax.key); const rest = pts.filter((p) => !front.includes(p.c.id));
	if (!rest.length) return `<p class="subtle small" style="margin:0">Every configuration is on the frontier: each one is the best choice for some budget.</p>`;
	const rows = rest.map((p) => { const by = pts.filter((o) => front.includes(o.c.id) && o.agg[y] >= p.agg[y] && o.agg[ax.key] <= p.agg[ax.key]).sort((a, b) => b.agg[y] - a.agg[y])[0]; return { p, by }; });
	return `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Dominated</th><th>Beaten by</th><th class="end">${esc(RC.METRIC[y].label)}</th><th class="end">${esc(ax.label)}</th></tr></thead><tbody>${rows.map(({ p, by }) => { const dq = by ? RC.delta(y, p.agg[y], by.agg[y]) : null; const dx = by ? RC.delta(ax.key, p.agg[ax.key], by.agg[ax.key]) : null; return `<tr><td>${RC.cfgChip(p.c, p.i)}</td><td>${by ? RC.cfgChip(by.c, by.i) : "-"}</td><td class="end mono ${dq ? dq.cls : ""}">${dq ? dq.text : "-"}</td><td class="end mono ${dx ? dx.cls : ""}">${dx ? dx.text : "-"}</td></tr>`; }).join("")}</tbody></table></div>`;
};
const limitsHtml = (exp) => {
	const pts = aggPoints(exp); if (!pts.length) return "";
	const cap = caps(exp, pts); const costStep = cap.maxCost / 100;
	return `<div class="field"><label class="label" for="o6-lat">${I("timer", 14)}Latency p95 at most <span class="mono strong" id="o6-lat-label">${fmt.ms(cap.lat)}</span></label><input id="o6-lat" type="range" min="0" max="${cap.maxLat}" step="10" value="${cap.lat}" data-input="o6-lat"></div>
	<div class="field"><label class="label" for="o6-cost">${I("coins", 14)}Cost per case at most <span class="mono strong" id="o6-cost-label">${fmt.cost(cap.cost)}</span></label><input id="o6-cost" type="range" min="0" max="${cap.maxCost}" step="${costStep}" value="${cap.cost}" data-input="o6-cost"></div>
	<div class="hr"></div><div id="o6-rec">${recHtml(exp)}</div>`;
};
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const pts = aggPoints(exp); const ax = AXES[RC.val("o6-x", "p50")]; const y = RC.val("o6-y", "correctness");
	const front = pts.length ? frontierIds(pts, y, ax.key) : [];
	const cap = pts.length ? caps(exp, pts) : null;
	const focusId6 = RC.val("o6-focus", null) || front[0] || exp.configs[0].id;
	const focusIdx = exp.configs.findIndex((c) => c.id === focusId6);
	const focusCfg = exp.configs[focusIdx] || exp.configs[0];
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "chart-scatter", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${exp.hypothesis ? `<p class="lede" style="margin:12px 0 16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}
	${RC.tiles([
		{ icon: "chart-scatter", label: "On the frontier", value: pts.length ? `${front.length} of ${pts.length}` : "-", note: `${RC.METRIC[y].label} against ${ax.label.toLowerCase()}` },
		{ icon: "layers", label: "Dominated", value: pts.length ? pts.length - front.length : "-", note: "something is better and faster" },
		{ icon: "filter", label: "Inside your limits", value: cap ? pts.filter((p) => inside(p, cap)).length : "-", note: cap ? `p95 under ${fmt.ms(cap.lat)}` : "set them on the right" },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "points move while cases finish" : `${fmt.cost(pts.reduce((a, p) => a + p.agg.costTotal, 0))} spent` },
	])}
	<div class="grid12">
		${exp.status === "running" ? RC.panel({ title: "Live progress", icon: "activity", body: RC.liveLanes(exp) }) : ""}
		${RC.panel({ cls: "span8", title: "Frontier", icon: "chart-scatter", actions: `${RC.seg("o6-x", Object.entries(AXES).map(([id, a]) => ({ id, label: a.label })), RC.val("o6-x", "p50"), "X axis")}`, body: `<div class="row wrap">${RC.seg("o6-y", Y_METRICS.map((id) => ({ id, label: RC.METRIC[id].label })), y, "Quality metric")}</div><div id="o6-chart">${chartHtml(exp)}</div>` })}
		${RC.panel({ cls: "span4", title: "Your limits", icon: "sliders-horizontal", body: pts.length ? limitsHtml(exp) : `<p class="subtle small" style="margin:0">Limits appear with the first results.</p>` })}
		${pts.length ? RC.panel({ cls: "span7", title: "Dominated configurations", icon: "layers", body: dominatedHtml(exp) }) : ""}
		${pts.length ? RC.panel({ cls: "span5", title: `Why ${RC.cfgName(focusCfg)} fails`, icon: "circle-alert", body: RC.causeRows(RC.expAgg(exp, focusCfg.id)) }) : ""}
		${pts.length ? RC.panel({ title: "Every metric", icon: "trophy", body: RC.scoreboard(exp, { metrics: ["correctness", "recall", "groundedness", "latency_p50", "latency_p95", "cost"], baselineDeltas: true }) }) : ""}
		${pts.length ? RC.panel({ title: "Latency by stage", icon: "clock", body: `${RC.latencyRows(pts.map((p) => ({ label: RC.cfgChip(p.c, p.i), groupMeans: p.agg.groupMeans })))}${RC.latencyLegend()}` }) : ""}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const fastestCorrect = (r) => r.configs.filter((c) => r.results[c.id].correct).sort((a, b) => r.results[a.id].latency - r.results[b.id].latency)[0];
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question, several configurations. See which one answers right and fast.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o6-runs", columns: [...RC.runColumns(), { key: "best", label: "Fastest correct", icon: "zap", render: (r) => { if (r.status !== "completed") return `<span class="subtle">-</span>`; const f = fastestCorrect(r); return f ? `<span class="small">${esc(RC.cfgName(f))}</span>` : `<span class="small err">none correct</span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run to see each configuration on speed and correctness.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question to several configurations and compare speed and correctness.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-smoke", question: RC.CASES[8].q, configs: [PRESETS.cheap.make(), PRESETS.balanced.make(), PRESETS.quality.make()], baselineId: null }));
const newRunScreen = () => {
	const d = runDraft(); const focus = RC.draftConfig(focusId(d));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and place every configuration on speed and correctness." })}
	<div class="stepbar"><span class="strong">${d.configs.length} configurations</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run question", icon: "play", variant: "primary", act: "o6-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o6-q", label: "Question", icon: "message-square", value: d.question, act: "o6-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 0).map((c) => btn({ label: `${c.q.slice(0, 40)}...`, icon: "corner-down-right", variant: "text", small: true, act: "o6-pick-q", arg: c.id })).join("")}</div>` })}
	${RC.section({ title: "Configurations", icon: "layers", body: `${presetButtons()}${configList(d)}` })}
	${focus ? RC.section({ title: `Edit ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) }) : ""}
	${RC.section({ title: "Typical speed and cost", icon: "timer", meta: "estimated on the smoke set", body: `<div id="o6-preview">${preview(d, "ds-smoke")}</div>` })}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const max = RC.runLatency(run);
	const finished = run.configs.map((cfg, i) => ({ cfg, i, r: run.results[cfg.id] })).filter((x) => run.elapsed >= x.r.latency);
	const front = RC.pareto(finished.map((x) => ({ id: x.cfg.id, quality: x.r.correctness, latency: x.r.latency }))).map((p) => p.id);
	const best = fastestCorrect(run);
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	${RC.tiles([
		{ icon: "zap", label: "Fastest correct", value: run.status === "completed" ? (best ? fmt.ms(run.results[best.id].latency) : "none") : "-", note: best && run.status === "completed" ? esc(RC.cfgName(best)) : "waiting for answers" },
		{ icon: "check-check", label: "Correct", value: `${finished.filter((x) => x.r.correct).length} / ${run.configs.length}`, note: `${finished.length} answered` },
		{ icon: "chart-scatter", label: "On the frontier", value: finished.length ? front.length : "-", note: "judge score against latency" },
	])}
	<div class="grid12">
		${RC.panel({ cls: "span7", title: "Speed against judge score", icon: "chart-scatter", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, max))} / ${fmt.ms(max)}</span>`, body: finished.length ? `${RC.chart.scatter({ points: finished.map((x) => ({ x: x.r.latency, y: x.r.correctness, label: `${x.i + 1} ${RC.ARCH[x.cfg.arch].short}`, color: x.r.correct ? RC.seriesColor(x.i) : "var(--status-error)", arg: x.cfg.id, showLabel: true, r: front.includes(x.cfg.id) ? 8 : 6 })), frontier: front, yMin: 0, xLabel: "Latency", yLabel: "Judge score", act: "o6-run-trace", h: 280 })}<div class="legend"><span><span class="swatch" style="background:var(--status-error)"></span>wrong answer</span><span>select a point for its trace</span></div>` : RC.empty({ icon: "loader", title: "Waiting for the first answer", text: "Each configuration lands on the chart when it answers." }) })}
		${RC.panel({ cls: "span5", title: "Answers", icon: "message-square", body: run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const done = run.elapsed >= r.latency; return `<div class="stack gap4"><div class="row">${RC.cfgChip(cfg, i)}<span class="grow"></span>${done ? RC.pill(r.correct ? "pass" : "fail") : RC.pill("running", "Answering")}</div>${done ? `<div class="small"><span class="mono">${fmt.ms(r.latency)} · ${fmt.cost(r.cost)}</span> ${r.cause ? `<span class="err">${esc(RC.CAUSES[r.cause.kind].label)}</span>` : ""}</div><blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${btn({ label: "Open trace", icon: "activity", variant: "text", act: "o6-run-trace", arg: cfg.id })}` : RC.progress(run.elapsed / r.latency)}</div>`; }).join('<div class="hr"></div>') })}
		${RC.panel({ title: "Stages on one time axis", icon: "activity", body: `${run.configs.map((cfg, i) => `<div class="stack gap4" style="padding:6px 0"><div class="row">${RC.cfgChip(cfg, i)}</div>${RC.waterfall(run.results[cfg.id], { elapsed: run.elapsed, max })}</div>`).join('<div class="hr"></div>')}${RC.latencyLegend()}` })}
	</div>` };
};

// ---------------------------------------------------------------- registration
const patchDetail = (ctx) => { const exp = RC.experiment(ctx.params.id); if (!exp) return; RC.patch("o6-chart", chartHtml(exp)); RC.patch("o6-rec", recHtml(exp)); };
RC.option({
	n: N, name: "Pareto frontier", idea: "Quality against latency and cost; only configurations on the frontier are worth keeping.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o6-preset": (el) => { const c = PRESETS[el.dataset.arg].make(); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
		"o6-custom": () => { const c = RC.newConfig("hybrid_rerank"); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
		"o6-pick": (el, ev, ctx) => { if (ctx.route === "experiments/detail") RC.set("o6-focus", el.dataset.arg); else RC.set("focusCfg", el.dataset.arg); },
		"o6-launch": () => { const d = RC.draft; if (!d.name.trim()) d.name = `Frontier of ${d.configs.length} configurations`; RC.launchDraft(); },
		"o6-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o6-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o6-run-trace": (el, ev, ctx) => RC.openDrawer("case-trace", { runId: ctx.params.id, cfgId: el.dataset.arg }),
	},
	inputs: {
		"o6-question": (el) => { RC.draft.question = el.value; },
		"o6-lat": (el, ev, ctx) => { RC.ui.vals[`o6-lat-${ctx.params.id}`] = Number(el.value); RC.patch("o6-lat-label", fmt.ms(Number(el.value))); patchDetail(ctx); },
		"o6-cost": (el, ev, ctx) => { RC.ui.vals[`o6-cost-${ctx.params.id}`] = Number(el.value); RC.patch("o6-cost-label", fmt.cost(Number(el.value))); patchDetail(ctx); },
	},
	draftChanged: (ctx) => { const d = RC.draft; if (d && document.getElementById("o6-preview")) RC.patch("o6-preview", preview(d, ctx.route === "runs/new" ? "ds-smoke" : d.datasetId)); },
});
})();
