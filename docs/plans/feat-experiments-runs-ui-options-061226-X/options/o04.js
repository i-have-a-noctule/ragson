/* Option 04: Signal trace. Latency first: every configuration is a lane of stages on one shared time axis. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 4;
if (!document.getElementById("o4-style")) {
	const s = document.createElement("style"); s.id = "o4-style";
	s.textContent = `.o4-lane{display:grid;grid-template-columns:minmax(160px,260px) minmax(0,1fr) 84px 92px;gap:12px;align-items:center;padding:6px 0}
.o4-track{position:relative;height:26px;display:flex;gap:1px}
.o4-seg{height:100%;border:0;padding:0;border-radius:3px;background:var(--latency-color);box-shadow:var(--latency-outline);cursor:pointer;min-width:3px}
.o4-seg:hover{filter:brightness(1.2)}.o4-seg:focus-visible{outline:var(--focus-ring)}
.o4-axis{display:grid;grid-template-columns:minmax(160px,260px) minmax(0,1fr) 84px 92px;gap:12px;font-family:var(--font-code);font-size:11px;color:var(--text-subtle)}
.o4-axis .t{display:flex;justify-content:space-between}
@media (max-width:900px){.o4-lane,.o4-axis{grid-template-columns:110px minmax(0,1fr) 64px}.o4-lane>:last-child,.o4-axis>:last-child{display:none}}`;
	document.head.appendChild(s);
}
const groupsOf = (r) => { const g = Object.fromEntries(RC.GROUPS.map((x) => [x.id, 0])); for (const s of r.stages) g[RC.STEPS[s.step].group] += s.ms; return g; };
/** What sets the cost of each stage group, read from the configuration. */
const driver = (cfg, group) => {
	const p = cfg.params;
	if (group === "embedding") return `${cfg.embeddingModel} embeds each query in about ${RC.EMBEDDING_MODEL[cfg.embeddingModel].ms} ms. bge-m3 runs locally and is faster.`;
	if (group === "search") return cfg.arch === "knowledge_graph" ? `Seed passages (${p.seed_chunk_count}) and maximum hops (${p.max_hops}) set the graph walk.` : cfg.arch === "agentic" ? `Each agent turn runs one search of ${p.search_result_count} results.` : `${"candidate_count" in p ? `Candidates per search (${p.candidate_count})` : "The candidate pool"} and the ${RC.INDEX[cfg.index].label} index (${RC.fmt.int(RC.INDEX[cfg.index].chunks)} chunks) set the search time.`;
	if (group === "scoring") return "Rank fusion and graph ranking are cheap; they grow with the candidate count.";
	if (group === "llm_steps") return cfg.arch === "hybrid_rerank" ? `Candidates to rerank (${p.rerank_candidate_count}) drive the LLM rerank: about 46 ms per candidate.` : cfg.arch === "evidence_judge" ? `Candidates to judge (${p.judge_candidate_count}) drive the judge: about 60 ms per candidate.` : cfg.arch === "multi_query" ? `Question variants (${p.variant_count}) drive the rewrite call.` : cfg.arch === "agentic" ? `Maximum agent turns (${p.max_iterations}) caps the planning calls.` : "This architecture has no LLM step before the answer.";
	return `${"top_k" in p ? `Passages per answer (${p.top_k})` : "The passages the agent gathered"} set the prompt size; ${cfg.answerModel} sets the speed.`;
};

// ---------------------------------------------------------------- Experiments (level 1)
const slowestGroup = (e) => { const aggs = e.configs.map((c) => RC.expAgg(e, c.id)).filter(Boolean); if (!aggs.length) return null; const sums = RC.GROUPS.map((g) => [g, aggs.reduce((a, x) => a + x.groupMeans[g.id], 0)]); return sums.sort((a, b) => b[1] - a[1])[0][0]; };
const experimentsScreen = () => {
	const columns = [
		...RC.expColumns().filter((c) => c.key !== "best" && c.key !== "design"),
		{ key: "range", label: "p50 range", icon: "clock", end: true, sort: (e) => Math.min(...e.configs.map((c) => RC.expAgg(e, c.id)?.latency_p50 ?? Infinity)), render: (e) => { const v = e.configs.map((c) => RC.expAgg(e, c.id)?.latency_p50).filter((x) => x != null); return v.length ? `<span class="mono">${fmt.ms(Math.min(...v))} to ${fmt.ms(Math.max(...v))}</span>` : `<span class="subtle">-</span>`; } },
		{ key: "slowest", label: "Heaviest stage", icon: "snail", render: (e) => { const g = slowestGroup(e); return g ? `<span class="row" data-group="${g.id}"><span class="lat-swatch"></span><span class="small">${esc(g.label)}</span></span>` : `<span class="subtle">-</span>`; } },
		{ key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` },
	];
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Where the time goes, stage by stage, for every configuration.", actions: btn({ label: "New experiment", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o4-exps", columns, rows: RC.store.experiments, hint: `${RC.latencyLegend()}`, countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "activity", title: "No traces yet", text: "Build a few pipelines and run them to see their stages on one time axis.", action: btn({ label: "New experiment", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- Pipeline builder (level 2)
const draftInit = () => { const a = RC.newConfig("hybrid"); return { name: "", datasetId: "ds-rail", configs: [a, RC.newConfig("hybrid_rerank"), RC.newConfig("multi_query")], baselineId: a.id, hypothesis: "" }; };
const estimateLanes = (d, selectedId) => {
	const rows = d.configs.map((c) => ({ c, agg: RC.aggregate(RC.simulateConfig(c, d.datasetId)) }));
	const max = Math.max(1, ...rows.map((x) => x.agg.latency_p50));
	const sel = rows.find((x) => x.c.id === selectedId) || rows[0];
	const steps = sel ? Object.entries(sel.agg.stepMeans).sort((a, b) => b[1] - a[1]) : [];
	const stepMax = Math.max(1, ...steps.map((s) => s[1]));
	return `${rows.map(({ c, agg }) => { const scale = agg.latency_p50 / Math.max(1, Object.values(agg.groupMeans).reduce((a, b) => a + b, 0)); const g = Object.fromEntries(Object.entries(agg.groupMeans).map(([k, v]) => [k, v * scale])); return `<div class="lat-row"><div>${RC.cfgChip(c, d.configs.indexOf(c))}</div>${RC.latencyBar(g, max)}<div class="num">${fmt.ms(agg.latency_p50)}</div></div>`; }).join("")}${RC.latencyLegend()}
	${sel ? `<div class="hr" style="margin:12px 0"></div><div class="section-head">${I("list-ordered", 16)}<span>Estimated time per step of ${esc(RC.cfgName(sel.c))}</span></div>${steps.map(([step, ms]) => `<div class="lat-row" data-group="${RC.STEPS[step].group}"><div class="mono small">${esc(step)}</div><div class="lat-bar"><span class="lat-seg" style="width:${(ms / stepMax) * 100}%"></span></div><div class="num">${fmt.ms(ms)}</div></div>`).join("")}` : ""}`;
};
const newScreen = () => {
	const d = RC.ensureDraft(draftInit);
	const selId = RC.val("o4-sel", d.configs[0]?.id);
	const sel = d.configs.find((c) => c.id === selId) || d.configs[0];
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "activity", title: "New experiment", sub: "Build each pipeline and watch its estimated stage times change before you run it." })}
	<div class="stepbar"><span class="strong">${d.configs.length} pipelines</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} pipelines`, icon: "play", variant: "primary", act: "o4-launch", disabled: !d.configs.length })}</div></div>
	<div class="grid12">
		<div class="span5">${RC.section({ title: "Pipelines", icon: "workflow", meta: `${d.configs.length}`, body: `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row" style="padding:8px 10px;border-radius:8px;${c.id === sel?.id ? "background:var(--surface-raised)" : ""}">${RC.cfgChip(c, i)}<span class="grow"></span>${btn({ label: c.id === sel?.id ? "Open" : "Edit", icon: "pencil", variant: "text", act: "o4-sel", arg: c.id, disabled: c.id === sel?.id })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "x", label: "Remove", act: "cfg-remove", arg: c.id })}</div>`).join("")}</div><div class="row wrap"><span class="small subtle">Add:</span>${RC.ARCHITECTURES.map((a) => `<button type="button" class="btn btn-text btn-sm" data-act="o4-add" data-arg="${a.id}">${I("plus", 12)}${esc(a.short)}</button>`).join("")}</div>` })}
		${RC.section({ title: "Review", icon: "list-checks", body: `${RC.input({ id: "o4-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Latency of three hybrids" })}${RC.select({ id: "o4-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}` })}</div>
		<div class="span7">${RC.panel({ title: "Estimated stage times", icon: "timer", actions: `<span class="small subtle">p50 per case · updates as you edit</span>`, body: `<div id="o4-est">${d.configs.length ? estimateLanes(d, sel?.id) : `<p class="subtle small" style="margin:0">Add a pipeline.</p>`}</div>` })}</div>
	</div>
	${sel ? RC.section({ title: `Stages of ${RC.cfgName(sel)}`, icon: "workflow", body: `${RC.pipeline(sel)}${RC.configEditor(sel)}` }) : ""}` };
};

// ---------------------------------------------------------------- Lanes (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const stat = RC.val("o4-stat", "latency_p50");
	const sortBy = RC.val("o4-sort", "latency");
	const rows = exp.configs.map((c, i) => ({ c, i, agg: RC.expAgg(exp, c.id) }));
	const done = rows.filter((r) => r.agg);
	const total = (a) => (stat === "mean" ? a.latency_mean : a[stat]);
	const max = Math.max(1, ...done.map((r) => total(r.agg)));
	const ordered = [...rows].sort((a, b) => (!a.agg ? 1 : !b.agg ? -1 : sortBy === "latency" ? total(a.agg) - total(b.agg) : b.agg.correctness - a.agg.correctness));
	const fastest = done.length ? [...done].sort((a, b) => total(a.agg) - total(b.agg))[0] : null;
	const slowGroup = slowestGroup(exp);
	const outliers = done.reduce((a, r) => a + r.agg.outliers, 0);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => fmt.ms(max * f));
	const lane = ({ c, i, agg }) => {
		if (!agg) return `<div class="o4-lane"><div>${RC.cfgChip(c, i)}</div><div>${RC.progress(exp.results[c.id].length / RC.casesOf(exp.datasetId).length)}</div><div class="num subtle">waiting</div><div></div></div>`;
		const sum = Object.values(agg.groupMeans).reduce((a, b) => a + b, 0) || 1; const scale = total(agg) / sum;
		return `<div class="o4-lane"><div class="stack gap4">${RC.cfgChip(c, i, { tag: c.id === exp.baselineId ? "baseline" : "" })}${exp.status === "running" ? `<span class="small subtle">${exp.results[c.id].length} of ${RC.casesOf(exp.datasetId).length} cases</span>` : ""}</div><div class="o4-track">${RC.GROUPS.filter((g) => agg.groupMeans[g.id] > 0).map((g) => `<button type="button" class="o4-seg" data-group="${g.id}" style="width:${((agg.groupMeans[g.id] * scale) / max) * 100}%" aria-label="${esc(`${g.label}: ${fmt.ms(agg.groupMeans[g.id] * scale)}. Open why this stage is slow`)}" data-tip="${esc(`${g.label} ${fmt.ms(agg.groupMeans[g.id] * scale)}`)}" data-act="o4-stage" data-arg="${c.id}|${g.id}"></button>`).join("")}</div><div class="num strong">${fmt.ms(total(agg))}</div><div>${RC.meter(agg.correctness, { best: fastest?.c.id === c.id })}</div></div>`;
	};
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "activity", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${RC.tiles([
		{ icon: "zap", label: `Fastest ${stat === "mean" ? "mean" : stat.slice(-3)}`, value: fastest ? fmt.ms(total(fastest.agg)) : "-", note: fastest ? esc(RC.cfgName(fastest.c)) : "waiting for results" },
		{ icon: "snail", label: "Heaviest stage overall", value: slowGroup ? esc(slowGroup.label.split(" ")[0]) : "-", note: slowGroup ? esc(slowGroup.label) : "" },
		{ icon: "circle-alert", label: "Slow provider responses", value: outliers, note: "cases with an outlier stage", error: outliers > 0 },
		{ icon: "timer", label: "Spread", value: done.length > 1 ? `${(Math.max(...done.map((r) => total(r.agg))) / Math.min(...done.map((r) => total(r.agg)))).toFixed(1)}x` : "-", note: "slowest against fastest" },
	])}
	<div class="grid12">
		${RC.panel({ title: "Lanes on one time axis", icon: "activity", actions: `${RC.seg("o4-stat", [{ id: "latency_p50", label: "p50" }, { id: "latency_p95", label: "p95" }, { id: "mean", label: "mean" }], stat, "Latency statistic")}${RC.seg("o4-sort", [{ id: "latency", label: "Fastest first", icon: "clock" }, { id: "quality", label: "Best first", icon: "check-check" }], sortBy, "Sort lanes")}`, body: `<div class="o4-axis"><span>Configuration</span><span class="t">${ticks.map((t) => `<span>${t}</span>`).join("")}</span><span style="text-align:right">Total</span><span style="text-align:right">Correct</span></div>${ordered.map(lane).join('<div class="hr"></div>')}<div class="row wrap">${RC.latencyLegend()}<span class="grow"></span><span class="small subtle">${I("mouse-pointer-click", 12)} select a segment to see why it is slow</span></div>` })}
		${RC.panel({ cls: "span7", title: "Mean time per step", icon: "list-ordered", body: done.length ? `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Step</th>${done.map((r) => `<th class="end"><span class="swatch" style="background:${RC.seriesColor(r.i)}"></span> ${r.i + 1}</th>`).join("")}</tr></thead><tbody>${Object.keys(RC.STEPS).filter((s) => done.some((r) => r.agg.stepMeans[s])).map((s) => { const vals = done.map((r) => r.agg.stepMeans[s]).filter((v) => v != null); const lo = Math.min(...vals); return `<tr><td><span class="row" data-group="${RC.STEPS[s].group}"><span class="lat-swatch"></span><span class="mono small">${esc(s)}</span></span></td>${done.map((r) => { const v = r.agg.stepMeans[s]; return `<td class="end mono${v != null && v === lo && vals.length > 1 ? " best" : ""}">${v != null ? fmt.ms(v) : "-"}</td>`; }).join("")}</tr>`; }).join("")}</tbody></table></div>` : `<p class="subtle small" style="margin:0">Steps appear when cases finish.</p>` })}
		${RC.panel({ cls: "span5", title: "Quality next to speed", icon: "target", body: RC.scoreboard(exp, { metrics: ["correctness", "latency_p50", "latency_p95"], configs: ordered.map((r) => r.c) }) })}
	</div>` };
};
const stageDrawer = ({ expId, cfgId, group }) => {
	const exp = RC.experiment(expId); if (!exp) return null;
	const cfg = exp.configs.find((c) => c.id === cfgId); const agg = RC.expAgg(exp, cfgId); if (!cfg || !agg) return null;
	const g = RC.GROUPS.find((x) => x.id === group);
	const per = exp.results[cfgId].map((r) => ({ r, ms: groupsOf(r)[group], outlier: r.stages.some((s) => s.outlier && RC.STEPS[s.step].group === group) })).sort((a, b) => b.ms - a.ms);
	const share = agg.groupMeans[group] / Math.max(1, Object.values(agg.groupMeans).reduce((a, b) => a + b, 0));
	const steps = Object.entries(agg.stepMeans).filter(([s]) => RC.STEPS[s].group === group);
	const top = per[0]?.ms || 1;
	return {
		title: `Why ${g.label.toLowerCase()} is slow`, description: esc(RC.cfgName(cfg)), wide: true,
		body: `${RC.section({ title: "The stage", icon: "activity", body: `<dl class="kv"><dt>${I("clock", 14)}Mean per case</dt><dd class="mono">${fmt.ms(agg.groupMeans[group])}</dd><dt>${I("chart-pie", 14)}Share of the case</dt><dd class="mono">${RC.fmt.pct(share)}</dd><dt>${I("snail", 14)}Cases with a slow provider response</dt><dd class="mono">${per.filter((x) => x.outlier).length}</dd></dl>${steps.map(([s, ms]) => `<div class="lat-row" data-group="${group}"><div class="mono small">${esc(s)}</div><div class="lat-bar"><span class="lat-seg" style="width:${(ms / Math.max(...steps.map((x) => x[1]))) * 100}%"></span></div><div class="num">${fmt.ms(ms)}</div></div>`).join("")}` })}
		${RC.section({ title: "What drives it", icon: "sliders-horizontal", body: `<p class="lede" style="margin:0">${esc(driver(cfg, group))}</p>${RC.pipeline(cfg, { hot: steps.sort((a, b) => b[1] - a[1])[0]?.[0] })}` })}
		${RC.section({ title: "Slowest cases in this stage", icon: "list-ordered", body: `<div class="stack gap4">${per.slice(0, 8).map((x) => `<div class="lat-row" data-group="${group}"><div class="row"><span class="mono subtle">${x.r.caseId}</span>${x.outlier ? `<span class="tag err">slow provider</span>` : ""}</div><div class="lat-bar"><span class="lat-seg" style="width:${(x.ms / top) * 100}%"></span></div><div class="num">${fmt.ms(x.ms)}</div></div>`).join("")}</div>` })}`,
		actions: btn({ label: "Close", variant: "quiet", act: "drawer-close" }),
	};
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question, every stage of every pipeline on one clock.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o4-runs", columns: [...RC.runColumns(), { key: "slowest", label: "Slowest step", icon: "snail", render: (r) => { const all = r.configs.flatMap((c) => r.results[c.id].stages); const s = all.sort((a, b) => b.ms - a.ms)[0]; return `<span class="row" data-group="${RC.STEPS[s.step].group}"><span class="lat-swatch"></span><span class="mono small">${esc(s.step)} ${fmt.ms(s.ms)}</span></span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run to replay its stages.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and watch every stage on one clock.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[8].q, configs: ["hybrid", "hybrid_rerank", "knowledge_graph"].map((a) => RC.newConfig(a)) }));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and replay every stage of every pipeline on one clock." })}
	<div class="stepbar"><span class="strong">${d.configs.length} pipelines</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Start the clock", icon: "play", variant: "primary", act: "o4-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o4-q", label: "Question", icon: "message-square", value: d.question, act: "o4-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 0).map((c) => `<button type="button" class="btn btn-text btn-sm" data-act="o4-pick-q" data-arg="${c.id}">${I("corner-down-right", 12)}${esc(c.q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Pipelines", icon: "workflow", meta: "select to add or remove", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => { const on = d.configs.some((c) => c.arch === a.id); return `<button type="button" class="choice" aria-pressed="${on}" data-act="o4-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(on ? "check" : "plus", 16)}</span><span class="c-title">${I(a.icon, 14)}${esc(a.label)}</span><span class="c-desc mono">${esc(a.steps.join(" › "))}</span></button>`; }).join("")}</div>` })}` };
};

// ---------------------------------------------------------------- Replay (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const max = RC.runLatency(run); const now = Math.min(run.elapsed, max);
	const ordered = [...run.configs].sort((a, b) => run.results[a.id].latency - run.results[b.id].latency);
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "activity", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	${RC.tiles([{ icon: "clock", label: "Clock", value: fmt.ms(now), note: `of ${fmt.ms(max)}` }, { icon: "zap", label: "First answer", value: fmt.ms(run.results[ordered[0].id].latency), note: esc(RC.cfgName(ordered[0])) }, { icon: "check-check", label: "Correct", value: `${run.configs.filter((x) => run.elapsed >= run.results[x.id].latency && run.results[x.id].correct).length} / ${run.configs.length}`, note: run.status === "completed" ? "all answers in" : "answers arrive live" }])}
	<div class="grid12">${ordered.map((cfg) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; const slow = [...r.stages].sort((a, b) => b.ms - a.ms)[0]; return RC.panel({ title: RC.cfgName(cfg), icon: RC.ARCH[cfg.arch].icon, actions: `${finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>${btn({ label: "Trace", icon: "activity", variant: "text", act: "o4-trace", arg: `${run.id}|${cfg.id}` })}` : RC.pill("running", `${RC.STEPS[(r.stages.filter((s) => s.start <= run.elapsed).pop() || r.stages[0]).step].label}`)}`, body: `${RC.waterfall(r, { elapsed: run.elapsed, max })}${finished ? `<div class="row wrap small"><span class="subtle">Slowest step</span><span class="mono">${esc(slow.step)} ${fmt.ms(slow.ms)}</span>${r.outlier ? `<span class="tag err">slow provider response on ${esc(r.outlier)}</span>` : ""}<span class="grow"></span><span class="subtle">${esc(r.answer)}</span></div>` : ""}` }); }).join("")}</div>${RC.latencyLegend()}` };
};

RC.option({
	n: N, name: "Signal trace", idea: "Latency first: every configuration is a lane of stages on one time axis; select a stage to see why it is slow.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	drawers: { "o4-stage": stageDrawer },
	actions: {
		"o4-stage": (el, ev, ctx) => { const [cfgId, group] = el.dataset.arg.split("|"); RC.openDrawer("o4-stage", { expId: ctx.params.id, cfgId, group }); },
		"o4-sel": (el) => RC.set("o4-sel", el.dataset.arg),
		"o4-add": (el) => { const c = RC.newConfig(el.dataset.arg); RC.draft.configs.push(c); if (!RC.draft.baselineId) RC.draft.baselineId = c.id; RC.set("o4-sel", c.id); },
		"o4-launch": () => { const d = RC.draft; if (!d.name.trim()) d.name = `Latency of ${d.configs.length} pipelines`; RC.launchDraft(); },
		"o4-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o4-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.configs = d.configs.some((c) => c.arch === a) ? d.configs.filter((c) => c.arch !== a) : [...d.configs, RC.newConfig(a)]; RC.render(); },
		"o4-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o4-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: { "o4-question": (el) => { RC.draft.question = el.value; } },
	draftChanged: () => { const d = RC.draft; if (d?.configs && document.getElementById("o4-est")) RC.patch("o4-est", estimateLanes(d, RC.val("o4-sel", d.configs[0]?.id))); },
});
})();
