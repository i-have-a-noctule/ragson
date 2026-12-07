/* Option 13: Run console. An operations view: the engine queue, live lanes per configuration and an event log per finished case. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 13;
if (!document.getElementById("o13-style")) {
	const style = document.createElement("style");
	style.id = "o13-style";
	style.textContent = `
.o13-log { display: grid; gap: 1px; max-height: 460px; overflow: auto; font-size: 12px; }
.o13-log-head, .o13-line { display: grid; grid-template-columns: 74px minmax(110px, 1.4fr) 44px 64px 70px minmax(0, 1.6fr); gap: 10px; align-items: center; padding: 6px 8px; }
.o13-log-head { position: sticky; top: 0; background: var(--surface-card); font-size: 11px; text-transform: uppercase; letter-spacing: 0.023em; color: var(--text-subtle); border-bottom: 1px solid var(--border-hairline); z-index: 1; }
.o13-line { border: 0; background: none; color: var(--text-body); text-align: left; border-radius: 6px; cursor: pointer; font-family: var(--font-code); font-size: 12px; width: 100%; }
.o13-line:hover { background: var(--surface-nested); }
.o13-line:focus-visible { outline: var(--focus-ring); }
.o13-ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.o13-lane { display: grid; gap: 6px; padding: 10px 8px; border-radius: var(--radius-buttons); }
.o13-lane[aria-current="true"] { background: var(--surface-raised); }
.o13-stream { display: grid; gap: 1px; max-height: 420px; overflow: auto; font-family: var(--font-code); font-size: 12px; }
.o13-stream > div { display: grid; grid-template-columns: 76px minmax(120px, 1.2fr) minmax(0, 1.8fr); gap: 10px; padding: 5px 8px; }
.o13-engine-item { display: grid; gap: 10px; padding: 4px 0 12px; }
.o13-engine-item + .o13-engine-item { border-top: 1px solid var(--border-hairline); padding-top: 12px; }
`;
	document.head.appendChild(style);
}

const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, "0")}`;
const elapsedOf = (exp) => (exp.startedAt ? (exp.finishedAt || Date.now()) - exp.startedAt : 0);
const allResults = (exp) => exp.configs.flatMap((c) => exp.results[c.id]);
/** One event per finished case. The lane clock is the summed pipeline time of that lane, so it orders events like the engine finished them. */
const events = (exp) => exp.configs.flatMap((cfg, i) => { let t = 0; return exp.results[cfg.id].map((r) => { t += r.latency; return { t, cfg, i, r }; }); }).sort((a, b) => b.t - a.t);

// ---------------------------------------------------------------- Experiments (level 1)
const engineItem = (exp) => {
	const done = RC.expDone(exp); const seconds = Math.max(1, elapsedOf(exp) / 1000);
	return `<div class="o13-engine-item"><div class="row">${RC.rowLink(exp.name, "experiments/detail", { id: exp.id })}<span class="grow"></span><span class="mono small subtle">${done} / ${RC.expTotal(exp)} cases · ${(done / seconds).toFixed(1)} cases/s · ${clock(elapsedOf(exp))}</span>${RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: exp.id })}</div>${RC.liveLanes(exp)}</div>`;
};
const experimentsScreen = () => {
	const running = RC.store.experiments.filter((e) => e.status === "running");
	const engine = running.length ? running.map(engineItem).join("") : `<p class="subtle" style="margin:0">The engine is idle. A started experiment shows one lane per configuration here.</p>`;
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Watch every configuration run case by case, and stop what goes wrong.", actions: btn({ label: "New experiment", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	<div class="grid12" style="margin-bottom:12px">${RC.panel({ title: "Engine", icon: "cpu", actions: `<span class="small subtle">${running.length} running · ${running.reduce((a, e) => a + e.configs.length, 0)} lanes</span>`, body: engine })}</div>
	${RC.table({ id: "o13-exps", columns: [...RC.expColumns(), { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Open an experiment for its live console.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "flask-conical", title: "No experiments yet", text: "Start one and its lanes appear in the engine panel.", action: btn({ label: "New experiment", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New experiment (level 2)
const draftOf = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", configs: [RC.newConfig("hybrid"), RC.newConfig("hybrid_rerank")], baselineId: null, hypothesis: "" }));
const configList = (d, focus) => `<div class="stack gap4">${d.configs.map((c, i) => `<div class="o13-lane" aria-current="${c.id === focus.id}"><div class="row">${RC.cfgChip(c, i, { tag: c.id === d.baselineId ? "baseline" : "" })}<span class="grow"></span>${c.id === focus.id ? `<span class="small subtle">editing</span>` : btn({ label: "Edit", icon: "pencil", variant: "text", act: "ui-set", arg: "focusCfg", extra: { "data-value": c.id } })}${c.id === d.baselineId ? "" : RC.iconBtn({ icon: "flag", label: "Make baseline", act: "draft-baseline", arg: c.id })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${d.configs.length > 1 ? RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, tone: "danger" }) : ""}</div></div>`).join("")}</div>`;
const plan = (d) => {
	const ests = d.configs.map((c, i) => ({ c, i, e: RC.estimate(c, d.datasetId) }));
	const cases = RC.casesOf(d.datasetId).length;
	return `${RC.latencyRows(ests.map(({ c, i, e }) => ({ label: RC.cfgChip(c, i), groupMeans: e.groupMeans })))}${RC.latencyLegend()}<p class="small subtle" style="margin:0">Estimated from the pipeline model: p50 per case for each lane, about ${fmt.cost(ests.reduce((a, x) => a + x.e.costTotal, 0))} for ${d.configs.length * cases} answers. Quality is only known after the run.</p>`;
};
const newScreen = () => {
	const d = draftOf();
	const focus = d.configs.find((c) => c.id === RC.val("focusCfg")) || d.configs[0];
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "flask-conical", title: "New experiment", sub: "Compose the lanes and the dataset, then start the engine." })}
	<div class="stepbar"><span class="mono small">${d.configs.length} lanes · ${cases} cases · ${d.configs.length * cases} answers</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: "Start", icon: "play", variant: "primary", act: "o13-start", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Dataset", icon: "database", body: `<div class="form-grid">${RC.input({ id: "o13-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Architecture check before release" })}${RC.select({ id: "o13-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>${RC.input({ id: "o13-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "The reranker fixes the procedure questions." })}` })}
	${RC.section({ title: "Lanes", icon: "layers", meta: `${d.configs.length} configurations`, body: `${configList(d, focus)}<div class="row wrap"><span class="small subtle">Add a lane:</span>${RC.ARCHITECTURES.map((a) => btn({ label: a.short, icon: "plus", variant: "text", act: "o13-add", arg: a.id })).join("")}</div>` })}
	${RC.section({ title: `Settings of ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) })}
	${RC.section({ title: "Engine plan", icon: "cpu", body: `<div id="o13-plan" class="stack">${plan(d)}</div>` })}` };
};

// ---------------------------------------------------------------- Live console (level 2)
const lanes = (exp, filterCfg) => {
	const total = RC.casesOf(exp.datasetId).length;
	return `<div class="stack gap4">${exp.configs.map((c, i) => {
		const res = exp.results[c.id]; const n = res.length; const correct = res.filter((x) => x.correct).length;
		return `<div class="o13-lane" aria-current="${filterCfg === c.id}"><div class="row">${RC.cfgChip(c, i, { tag: c.id === exp.baselineId ? "baseline" : "" })}<span class="grow"></span>${filterCfg === c.id ? btn({ label: "Show all", icon: "x", variant: "text", act: "ui-set", arg: "o13-cfg", extra: { "data-value": "all" } }) : btn({ label: "Filter log", icon: "filter", variant: "text", act: "ui-set", arg: "o13-cfg", extra: { "data-value": c.id } })}</div>${RC.progress(n / total, n === total ? "completed" : exp.status === "failed" ? "failed" : "")}<div class="row small mono subtle"><span>${n} / ${total}</span><span class="grow"></span><span>${n ? `${RC.fmt.pct(correct / n)} correct` : "no case yet"}</span><span>${n ? `${fmt.ms(RC.mean(res.map((x) => x.latency)))} mean` : ""}</span></div></div>`;
	}).join("")}</div>`;
};
const logPanel = (exp) => {
	const filterCfg = RC.val("o13-cfg", "all"); const only = RC.val("o13-only", "all");
	const all = events(exp);
	const list = all.filter((e) => (filterCfg === "all" || e.cfg.id === filterCfg) && (only === "all" || !e.r.correct));
	const shown = list.slice(0, 300);
	const select = `<select class="select" style="height:32px;width:220px;font-size:12px" aria-label="Configuration" data-change="o13-log-cfg"><option value="all">All configurations</option>${exp.configs.map((c) => `<option value="${c.id}"${c.id === filterCfg ? " selected" : ""}>${esc(RC.cfgName(c))}</option>`).join("")}</select>`;
	const body = shown.length ? `<div class="o13-log" data-scroll-key="o13-log"><div class="o13-log-head"><span>Lane time</span><span>Configuration</span><span>Case</span><span>Verdict</span><span class="num">Latency</span><span>Cause</span></div>${shown.map((e) => `<button type="button" class="o13-line" data-act="open-trace" data-arg="${exp.id}|${e.cfg.id}|${e.r.caseId}" aria-label="${esc(`${e.r.caseId} on ${RC.cfgName(e.cfg)}, open the trace`)}"><span class="subtle">+${clock(e.t)}</span><span class="row" style="gap:6px;min-width:0"><span class="swatch" style="background:${RC.seriesColor(e.i)}"></span><span class="o13-ell">${esc(RC.cfgName(e.cfg))}</span></span><span>${e.r.caseId}</span><span class="${e.r.correct ? "brand" : "err"}">${e.r.correct ? "correct" : "wrong"}</span><span class="num${e.r.outlier ? " err" : ""}">${fmt.ms(e.r.latency)}</span><span class="o13-ell ${e.r.cause ? "err" : "subtle"}">${e.r.cause ? esc(RC.CAUSES[e.r.cause.kind].label) : e.r.outlier ? `slow ${esc(e.r.outlier)}` : "ok"}</span></button>`).join("")}</div>` : `<p class="subtle" style="margin:0">${all.length ? "No event matches the filters." : "Events stream here as each case finishes."}</p>`;
	return RC.panel({ cls: "span7", title: "Event log", icon: "scroll-text", actions: `${RC.seg("o13-only", [{ id: "all", label: "All events" }, { id: "fail", label: "Failures only", icon: "circle-alert" }], only, "Event filter")}${select}`, body: `${body}<div class="small subtle">Showing ${shown.length} of ${list.length} events · newest first · select a line for its trace</div>` });
};
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const res = allResults(exp); const done = res.length; const failures = res.filter((x) => !x.correct).length;
	const spend = res.reduce((a, x) => a + x.cost, 0); const elapsed = elapsedOf(exp);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const cancelled = exp.status === "cancelled" ? RC.alert({ tone: "notice", title: "Cancelled", body: `The engine stopped after ${done} of ${RC.expTotal(exp)} cases. The log and the results show the finished cases.` }) : "";
	const agg = RC.aggregate(res);
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "terminal", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} lanes · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${error}${cancelled}
	${RC.tiles([
		{ icon: "activity", label: "Cases done", value: `${done} / ${RC.expTotal(exp)}`, note: `${(done / Math.max(1, elapsed / 1000)).toFixed(1)} cases/s` },
		{ icon: "circle-alert", label: "Wrong answers", value: failures, error: failures > 0, note: done ? `${RC.fmt.pct(failures / done)} of finished cases` : "none yet" },
		{ icon: "coins", label: "Spend", value: fmt.cost(spend), note: agg ? `${fmt.cost(agg.cost)} per case` : "no case yet" },
		{ icon: "timer", label: "Elapsed", value: clock(elapsed), note: exp.status === "running" ? "live" : exp.finishedAt ? `ended ${fmt.ago(exp.finishedAt)}` : RC.fmt.date(exp.createdAt) },
	])}
	<div class="grid12">
		${RC.panel({ cls: "span5", title: "Lanes", icon: "layers", body: lanes(exp, RC.val("o13-cfg", "all")) })}
		${logPanel(exp)}
		${done ? RC.panel({ title: exp.status === "running" ? "Results so far" : "Results", icon: "trophy", body: RC.scoreboard(exp, { baselineDeltas: true }) }) : ""}
		${done ? RC.panel({ cls: "span7", title: "Latency by stage", icon: "clock", body: `${RC.latencyRows(exp.configs.map((c, i) => ({ label: RC.cfgChip(c, i), groupMeans: RC.expAgg(exp, c.id)?.groupMeans || {} })))}${RC.latencyLegend()}` }) : ""}
		${done ? RC.panel({ cls: "span5", title: "Failure causes, all lanes", icon: "circle-alert", body: RC.causeRows(agg) }) : ""}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => {
	const live = RC.store.runs.filter((r) => r.status === "running");
	const engine = live.length ? live.map((r) => `<div class="o13-engine-item"><div class="row">${RC.rowLink(r.question.length > 70 ? `${r.question.slice(0, 68)}...` : r.question, "runs/detail", { id: r.id })}<span class="grow"></span><span class="mono small subtle">${fmt.ms(r.elapsed)}</span></div>${r.configs.map((c, i) => `<div class="lat-row"><div>${RC.cfgChip(c, i)}</div>${RC.progress(Math.min(1, r.elapsed / r.results[c.id].latency), r.elapsed >= r.results[c.id].latency ? "completed" : "")}<div class="num">${fmt.ms(r.results[c.id].latency)}</div></div>`).join("")}</div>`).join("") : `<p class="subtle" style="margin:0">No question is running. A new run streams its stages here.</p>`;
	return `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question through several configurations, streamed stage by stage.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	<div class="grid12" style="margin-bottom:12px">${RC.panel({ title: "Engine", icon: "cpu", actions: `<span class="small subtle">${live.length} running</span>`, body: engine })}</div>
	${RC.table({ id: "o13-runs", columns: [...RC.runColumns(), { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its stage stream and answers.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and stream every configuration on it.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;
};

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[8].q, configs: [RC.newConfig("simple"), RC.newConfig("hybrid_rerank"), RC.newConfig("knowledge_graph")], baselineId: null }));
const newRunScreen = () => {
	const d = runDraft();
	const archs = new Set(d.configs.map((c) => c.arch));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and stream each configuration on it." })}
	<div class="stepbar"><span class="mono small">${d.configs.length} lanes</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Start", icon: "play", variant: "primary", act: "o13-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o13-q", label: "Question", icon: "message-square", value: d.question, act: "o13-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 1).map((c) => btn({ label: `${c.q.slice(0, 40)}...`, icon: "corner-down-right", variant: "text", small: true, act: "o13-pick-q", arg: c.id })).join("")}</div>` })}
	${RC.section({ title: "Lanes", icon: "layers", meta: "one lane per architecture, with its defaults", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${archs.has(a.id)}" data-act="o13-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>${d.configs.length ? "" : RC.alert({ title: "Pick at least one lane", body: "A run needs one configuration to answer the question." })}` })}` };
};

// ---------------------------------------------------------------- Run stream (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const finished = run.configs.filter((cfg) => run.elapsed >= run.results[cfg.id].latency);
	const stream = run.configs.flatMap((cfg, i) => {
		const r = run.results[cfg.id];
		return [...r.stages.flatMap((s) => [{ t: s.start, text: `${s.step} started`, cfg, i, order: 0 }, { t: s.start + s.ms, text: `${s.step} finished in ${fmt.ms(s.ms)}${s.outlier ? ", slow provider response" : ""}`, cfg, i, order: 1, err: s.outlier }]), { t: r.latency + 0.1, text: `answer ${r.correct ? "correct" : "wrong"}${r.cause ? `: ${RC.CAUSES[r.cause.kind].label.toLowerCase()}` : ""}`, cfg, i, order: 2, err: !r.correct, ok: r.correct }];
	}).filter((e) => e.t <= run.elapsed).sort((a, b) => b.t - a.t || b.order - a.order);
	const correct = finished.filter((cfg) => run.results[cfg.id].correct).length;
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "terminal", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	${RC.tiles([
		{ icon: "timer", label: "Elapsed", value: fmt.ms(Math.min(run.elapsed, RC.runLatency(run))), note: `slowest lane ${fmt.ms(RC.runLatency(run))}` },
		{ icon: "layers", label: "Lanes answered", value: `${finished.length} / ${run.configs.length}`, note: run.status === "running" ? "streaming" : "all done" },
		{ icon: "check-check", label: "Correct", value: `${correct} / ${finished.length}`, note: "of the lanes that answered" },
		{ icon: "coins", label: "Spend", value: fmt.cost(finished.reduce((a, cfg) => a + run.results[cfg.id].cost, 0)), note: "answered lanes" },
	])}
	<div class="grid12">
		${RC.panel({ cls: "span5", title: "Lanes", icon: "layers", body: run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const doneLane = run.elapsed >= r.latency; return `<div class="o13-lane"><div class="row">${RC.cfgChip(cfg, i)}<span class="grow"></span>${doneLane ? RC.pill(r.correct ? "pass" : "fail") : RC.pill("running", "Answering")}</div>${RC.progress(Math.min(1, run.elapsed / r.latency), doneLane ? "completed" : "")}<div class="row small mono subtle"><span>${fmt.ms(Math.min(run.elapsed, r.latency))} / ${fmt.ms(r.latency)}</span><span class="grow"></span><span>${r.stages.filter((s) => s.start + s.ms <= run.elapsed).length} / ${r.stages.length} stages</span></div></div>`; }).join("") })}
		${RC.panel({ cls: "span7", title: "Stage stream", icon: "scroll-text", actions: `<span class="small subtle">newest first</span>`, body: stream.length ? `<div class="o13-stream" data-scroll-key="o13-stream">${stream.map((e) => `<div><span class="subtle">+${fmt.ms(e.t)}</span><span class="row" style="gap:6px;min-width:0"><span class="swatch" style="background:${RC.seriesColor(e.i)}"></span><span class="o13-ell">${esc(RC.cfgName(e.cfg))}</span></span><span class="o13-ell ${e.err ? "err" : e.ok ? "brand" : ""}">${esc(e.text)}</span></div>`).join("")}</div>` : `<p class="subtle" style="margin:0">Stages stream here as they start.</p>` })}
		${finished.length ? RC.panel({ title: "Answers", icon: "message-square", body: finished.map((cfg) => { const r = run.results[cfg.id]; const i = run.configs.indexOf(cfg); return `<div class="stack gap4"><div class="row">${RC.cfgChip(cfg, i)}${RC.causeBadge(r.cause)}<span class="grow"></span><span class="mono small">${fmt.ms(r.latency)} · ${fmt.cost(r.cost)}</span>${btn({ label: "Trace", icon: "activity", variant: "text", act: "o13-run-trace", arg: `${run.id}|${cfg.id}` })}</div><blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${esc(r.cause.detail)}</div>` : ""}</div>`; }).join('<div class="hr"></div>') }) : ""}
	</div>` };
};

RC.option({
	n: N, name: "Run console", idea: "An operations view: the engine queue, live lanes per configuration, and a log line per finished case.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o13-add": (el) => { const c = RC.newConfig(el.dataset.arg); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
		"o13-start": () => { const d = RC.draft; if (!d.configs.length) return RC.toast("Add a lane first."); if (!d.name.trim()) d.name = `${d.configs.length} lanes on ${RC.DATASET[d.datasetId].name}`; RC.ui.vals["o13-cfg"] = "all"; RC.launchDraft(); },
		"o13-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o13-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.configs = d.configs.some((c) => c.arch === a) ? d.configs.filter((c) => c.arch !== a) : [...d.configs, RC.newConfig(a)]; RC.render(); },
		"o13-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); if (!d.configs.length) return RC.toast("Pick at least one lane."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o13-run-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: {
		"o13-question": (el) => { RC.draft.question = el.value; },
		"o13-log-cfg": (el) => RC.set("o13-cfg", el.value),
	},
	draftChanged: () => { const d = RC.draft; if (d && document.getElementById("o13-plan")) RC.patch("o13-plan", plan(d)); },
});
})();
