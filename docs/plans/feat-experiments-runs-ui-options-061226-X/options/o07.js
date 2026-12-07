/* Option 07: Case matrix. Questions as rows, configurations as columns; find the questions that split them. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 7;
const TAG_ORDER = Object.keys(RC.TAGS);
if (!document.getElementById("o7-style")) {
	const s = document.createElement("style"); s.id = "o7-style";
	s.textContent = `.o7-q{all:unset;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text-body);padding-right:8px;align-self:center;font-size:12px}
.o7-q:hover{color:var(--text-strong);text-decoration:underline;text-underline-offset:3px}.o7-q:focus-visible{outline:var(--focus-ring)}
.o7-group{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:12px 0 4px;border-bottom:1px solid var(--border-hairline);margin-bottom:2px}
.o7-count{font-family:var(--font-code);font-size:11px;color:var(--text-subtle);text-align:right;align-self:center}
.o7-colhead{display:grid;justify-items:center;gap:2px;font-family:var(--font-code);font-size:10px;color:var(--text-subtle)}`;
	document.head.appendChild(s);
}

// ---------------------------------------------------------------- helpers
const focusId = (d) => (d.configs.some((c) => c.id === RC.val("focusCfg")) ? RC.val("focusCfg") : d.configs[0]?.id);
const configList = (d) => `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row"><button type="button" class="choice grow" style="grid-template-columns:auto 1fr auto" aria-pressed="${c.id === focusId(d)}" data-act="ui-set" data-arg="focusCfg" data-value="${c.id}"><span class="swatch" style="background:${RC.seriesColor(i)};margin-top:4px"></span><span class="c-title">Column ${i + 1}: ${esc(RC.cfgName(c))}</span><span class="mono small subtle">${c.id === d.baselineId ? "baseline" : ""}</span></button>${RC.iconBtn({ icon: "flag", label: "Make baseline", act: "draft-baseline", arg: c.id, disabled: c.id === d.baselineId })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, disabled: d.configs.length < 2 })}</div>`).join("")}</div>`;
const addArch = () => `<div style="max-width:320px">${RC.select({ id: "o7-add", label: "Add a column", icon: "plus", value: "pick", options: [{ id: "pick", label: "Choose an architecture" }, ...RC.ARCHITECTURES], act: "o7-add-arch" })}</div>`;
const caseRow = (exp, c) => {
	const rs = exp.configs.map((cfg) => exp.results[cfg.id].find((x) => x.caseId === c.id) || null);
	const done = rs.filter(Boolean); const pass = done.filter((r) => r.correct).length;
	return { c, rs, done, pass, split: done.length > 1 && pass > 0 && pass < done.length, anyFail: done.length > pass, allFail: done.length === exp.configs.length && pass === 0, allPass: done.length === exp.configs.length && pass === done.length };
};
const legend = (configs) => `<div class="row wrap" style="gap:6px 16px">${configs.map((c, i) => `<span class="row" style="gap:6px"><span class="mono subtle small">${i + 1}</span>${RC.cfgChip(c, i)}</span>`).join("")}</div>`;

// ---------------------------------------------------------------- Experiments (level 1)
const splitCount = (e) => RC.casesOf(e.datasetId).map((c) => caseRow(e, c)).filter((r) => r.split).length;
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Questions as rows, configurations as columns. Find the questions that split them.", actions: btn({ label: "New matrix", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o7-exps", columns: [...RC.expColumns(), { key: "split", label: "Split cases", icon: "split", end: true, sort: splitCount, render: (e) => `<span class="mono">${splitCount(e)}</span>` }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Split cases: questions where some configurations answer right and others wrong.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "grid-3x3", title: "No experiments yet", text: "Run several configurations on the same questions to see where they disagree.", action: btn({ label: "New matrix", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New matrix (level 2)
const expDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", caseTypes: [...TAG_ORDER], configs: ["simple", "hybrid", "hybrid_rerank", "knowledge_graph"].map((a) => RC.newConfig(a)), baselineId: null, hypothesis: "" }));
const selectedIds = (d) => RC.DATASET[d.datasetId].caseIds.filter((id) => d.caseTypes.includes(RC.CASE[id].tag));
const newScreen = () => {
	const d = expDraft(); const focus = RC.draftConfig(focusId(d)); const ids = selectedIds(d);
	const countOf = (t) => RC.DATASET[d.datasetId].caseIds.filter((id) => RC.CASE[id].tag === t).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "grid-3x3", title: "New matrix", sub: "Choose the question types for the rows and the configurations for the columns." })}
	<div class="stepbar"><span class="strong">${ids.length} rows × ${d.configs.length} columns = ${ids.length * d.configs.length} answers</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: "Run matrix", icon: "play", variant: "primary", act: "o7-launch", disabled: !ids.length || !d.configs.length })}</div></div>
	${RC.section({ title: "Rows: question types", icon: "rows-3", meta: RC.select({ id: "o7-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" }), body: `<div class="choices">${TAG_ORDER.map((t) => `<label class="choice"><input type="checkbox" ${d.caseTypes.includes(t) ? "checked" : ""} data-change="o7-type-toggle" data-arg="${t}"><span class="c-title">${esc(RC.TAGS[t])}</span><span class="c-desc">${countOf(t)} cases in this dataset</span></label>`).join("")}</div>${ids.length ? "" : RC.alert({ title: "No rows selected", body: "Pick at least one question type with cases in this dataset." })}` })}
	${RC.section({ title: "Columns: configurations", icon: "columns-3", body: `${configList(d)}${addArch()}` })}
	${focus ? RC.section({ title: `Edit column ${d.configs.indexOf(focus) + 1}`, icon: "sliders-horizontal", body: RC.configEditor(focus) }) : ""}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o7-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Where do the architectures disagree?" })}${RC.input({ id: "o7-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Only the graph answers the multi-hop questions." })}</div>` })}` };
};

// ---------------------------------------------------------------- Matrix result (level 2)
const matrixHtml = (exp) => {
	const filter = RC.val("o7-filter", "all"); const type = RC.val("o7-type", "all");
	const rows = RC.casesOf(exp.datasetId).map((c) => caseRow(exp, c)).filter((r) => (type === "all" || r.c.tag === type) && (filter === "all" || (filter === "split" ? r.split : r.anyFail)));
	if (!rows.length) return RC.empty({ icon: "filter-x", title: "No question matches these filters", text: "Choose another filter or question type.", action: btn({ label: "Show every question", icon: "x", variant: "quiet", act: "o7-clear" }) });
	const cols = `minmax(180px, 2.4fr) repeat(${exp.configs.length}, minmax(20px, 1fr)) 56px`;
	const head = `<span class="caption">Question</span>${exp.configs.map((c, i) => `<span class="o7-colhead" title="${esc(RC.cfgName(c))}"><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${i + 1}</span>`).join("")}<span class="o7-count">correct</span>`;
	const groups = TAG_ORDER.map((t) => [t, rows.filter((r) => r.c.tag === t)]).filter(([, rs]) => rs.length);
	return `<div class="cm" style="grid-template-columns:${cols}">${head}${groups.map(([t, rs]) => `<div class="o7-group"><span class="caption">${esc(RC.TAGS[t])}</span><span class="small subtle">${rs.length} questions · ${rs.filter((r) => r.split).length} split</span></div>${rs.map((r) => `<button type="button" class="o7-q" data-act="o7-case" data-arg="${r.c.id}" title="${esc(r.c.q)}"><span class="mono subtle">${r.c.id}</span> ${r.split ? `<span class="tag changed">split</span> ` : r.allFail ? `<span class="tag err">all wrong</span> ` : ""}${esc(r.c.q)}</button>${r.rs.map((x, i) => `<button type="button" class="cm-cell ${x ? (x.correct ? "pass" : "fail") : "pending"}" aria-label="${esc(`${r.c.id} on ${RC.cfgName(exp.configs[i])}: ${x ? (x.correct ? "correct" : "wrong") : "pending"}`)}" ${x ? `data-act="open-trace" data-arg="${exp.id}|${exp.configs[i].id}|${r.c.id}"` : "disabled"}></button>`).join("")}<span class="o7-count">${r.pass}/${r.done.length}</span>`).join("")}`).join("")}</div>`;
};
const typeTable = (exp) => {
	const aggs = exp.configs.map((c) => RC.expAgg(exp, c.id));
	const types = TAG_ORDER.filter((t) => aggs.some((a) => a?.byTag[t]));
	if (!types.length) return `<p class="subtle small" style="margin:0">Waiting for the first results.</p>`;
	return `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Question type</th>${exp.configs.map((c, i) => `<th class="end" title="${esc(RC.cfgName(c))}"><span class="row" style="justify-content:flex-end;gap:4px"><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${i + 1}</span></th>`).join("")}</tr></thead><tbody>${types.map((t) => { const vals = aggs.map((a) => a?.byTag[t]?.correctness ?? null); const best = Math.max(...vals.filter((v) => v != null)); return `<tr><td>${esc(RC.TAGS[t])} <span class="subtle small">${aggs.find((a) => a?.byTag[t])?.byTag[t].n ?? 0} cases</span></td>${vals.map((v) => `<td class="end">${v == null ? `<span class="subtle">-</span>` : RC.meter(v, { best: v === best && exp.configs.length > 1 })}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>`;
};
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const rows = RC.casesOf(exp.datasetId).map((c) => caseRow(exp, c));
	const filter = RC.val("o7-filter", "all"); const type = RC.val("o7-type", "all");
	const types = TAG_ORDER.filter((t) => rows.some((r) => r.c.tag === t));
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "grid-3x3", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${rows.length} questions × ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${exp.hypothesis ? `<p class="lede" style="margin:12px 0 16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}
	${RC.tiles([
		{ icon: "split", label: "Split questions", value: rows.filter((r) => r.split).length, note: "some right, some wrong: the ones to study" },
		{ icon: "circle-alert", label: "All wrong", value: rows.filter((r) => r.allFail).length, error: rows.some((r) => r.allFail), note: "no configuration answers" },
		{ icon: "check-check", label: "All correct", value: rows.filter((r) => r.allPass).length, note: "every configuration answers" },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "cells fill in live" : "select a cell for its trace" },
	])}
	<div class="grid12">
		${RC.panel({ title: "Matrix", icon: "grid-3x3", actions: RC.seg("o7-filter", [{ id: "all", label: "All" }, { id: "split", label: "Only disagreements", icon: "split" }, { id: "fail", label: "Only failures", icon: "circle-alert" }], filter, "Row filter"), body: `<div class="row wrap">${RC.seg("o7-type", [{ id: "all", label: "Every type" }, ...types.map((t) => ({ id: t, label: RC.TAGS[t] }))], type, "Question type")}</div>${legend(exp.configs)}<div class="cap" data-scroll-key="o7-matrix">${matrixHtml(exp)}</div><div class="small subtle">Select a question for every answer side by side, or a cell for one trace.</div>` })}
		${RC.panel({ cls: "span7", title: "Correctness by question type", icon: "layout-list", body: typeTable(exp) })}
		${RC.panel({ cls: "span5", title: "Failure causes, all columns", icon: "circle-alert", body: RC.causeRows(RC.aggregate(exp.configs.flatMap((c) => exp.results[c.id]))) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const agreement = (r) => { if (r.status !== "completed") return null; const p = r.configs.filter((c) => r.results[c.id].correct).length; return p === r.configs.length ? "all correct" : p === 0 ? "all wrong" : "split"; };
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One dataset question across several configurations, as one row of the matrix.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o7-runs", columns: [...RC.runColumns(), { key: "agree", label: "Agreement", icon: "split", sort: (r) => agreement(r) || "", render: (r) => { const a = agreement(r); return a ? `<span class="tag ${a === "split" ? "changed" : a === "all wrong" ? "err" : "brand"}">${a}</span>` : `<span class="subtle">-</span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Split: the configurations disagree on this question.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Pick a dataset question and run it on several configurations.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", caseId: "c09", configs: ["hybrid", "knowledge_graph", "agentic"].map((a) => RC.newConfig(a)), baselineId: null }));
const newRunScreen = () => {
	const d = runDraft(); const focus = RC.draftConfig(focusId(d)); const picked = RC.CASE[d.caseId];
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Pick one dataset question and the columns that answer it." })}
	<div class="stepbar"><span class="strong">${esc(picked.id)} × ${d.configs.length} configurations</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run question", icon: "play", variant: "primary", act: "o7-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", meta: `<span class="tag">${esc(RC.TAGS[picked.tag])}</span>`, body: `<blockquote class="quote brand">${esc(picked.q)}</blockquote><div class="small subtle">Expected: ${esc(picked.expected)}</div>
	${RC.table({ id: "o7-cases", columns: [{ key: "id", label: "Case", icon: "hash", sort: (c) => c.id, render: (c) => `<span class="mono">${c.id}</span>` }, { key: "q", label: "Question", icon: "message-square", sort: (c) => c.q, render: (c) => `<span class="${c.id === d.caseId ? "strong" : ""}">${esc(c.q)}</span>` }, { key: "tag", label: "Type", icon: "tag", sort: (c) => c.tag, render: (c) => `<span class="tag">${esc(RC.TAGS[c.tag])}</span>` }, { key: "actions", label: "", render: (c) => (c.id === d.caseId ? `<span class="tag brand">picked</span>` : btn({ label: "Pick", icon: "check", variant: "text", act: "o7-pick-case", arg: c.id })) }], rows: RC.CASES, hint: "Every question of the Rail operations QA dataset.", countLabel: `${RC.CASES.length} cases`, empty: { icon: "database", title: "No cases", text: "The dataset has no cases." } })}` })}
	${RC.section({ title: "Columns: configurations", icon: "columns-3", body: `${configList(d)}${addArch()}` })}
	${focus ? RC.section({ title: `Edit column ${d.configs.indexOf(focus) + 1}`, icon: "sliders-horizontal", body: RC.configEditor(focus) }) : ""}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const max = RC.runLatency(run);
	const done = (cfg) => run.elapsed >= run.results[cfg.id].latency;
	const answered = run.configs.filter(done); const pass = answered.filter((cfg) => run.results[cfg.id].correct).length;
	const cols = `minmax(180px, 2.4fr) repeat(${run.configs.length}, minmax(28px, 1fr)) 56px`;
	const row = `<div class="cm" style="grid-template-columns:${cols}"><span class="caption">Question</span>${run.configs.map((cfg, i) => `<span class="o7-colhead" title="${esc(RC.cfgName(cfg))}"><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${i + 1}</span>`).join("")}<span class="o7-count">correct</span>
	<span class="cm-q" title="${esc(c.q)}"><span class="mono subtle">${c.id}</span> ${esc(run.question)}</span>${run.configs.map((cfg) => { const r = run.results[cfg.id]; const ok = done(cfg); return `<button type="button" class="cm-cell ${ok ? (r.correct ? "pass" : "fail") : "pending"}" aria-label="${esc(RC.cfgName(cfg))}" ${ok ? `data-act="o7-run-trace" data-arg="${cfg.id}"` : "disabled"}></button>`; }).join("")}<span class="o7-count">${pass}/${answered.length}</span></div>`;
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: "One row of the matrix", icon: "grid-3x3", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, max))} / ${fmt.ms(max)}</span>`, body: `${legend(run.configs)}${row}<div class="small subtle">${answered.length < run.configs.length ? "Cells fill in as each configuration answers." : pass > 0 && pass < run.configs.length ? "The configurations disagree on this question. Compare the causes below." : pass ? "Every configuration answers correctly." : "No configuration answers correctly."} Select a cell for its trace.</div>` })}
		${RC.panel({ title: "Answers side by side", icon: "message-square", body: `<div class="grid12">${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const ok = done(cfg); return `<div class="stack gap4 span${run.configs.length >= 3 ? 4 : 6}"><div class="row">${RC.cfgChip(cfg, i)}</div><div class="row">${ok ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>${RC.causeBadge(r.cause)}` : RC.pill("running", "Answering")}</div>${ok ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${esc(r.cause.detail)}</div>` : ""}` : RC.waterfall(r, { elapsed: run.elapsed, max })}</div>`; }).join("")}</div>` })}
	</div>` };
};

// ---------------------------------------------------------------- Drawer: one question across every configuration (level 3)
const caseDrawer = ({ expId, caseId }) => {
	const exp = RC.experiment(expId); if (!exp) return null; const c = RC.CASE[caseId];
	return { title: `${c.id} across ${exp.configs.length} configurations`, description: esc(c.q), wide: true,
		body: `<div class="section" style="padding-top:12px"><div class="row wrap"><span class="tag">${esc(RC.TAGS[c.tag])}</span><span class="small subtle">Expected: ${esc(c.expected)}</span></div></div>
		${exp.configs.map((cfg, i) => { const r = exp.results[cfg.id].find((x) => x.caseId === c.id); return RC.section({ title: `${i + 1}. ${RC.cfgName(cfg)}`, icon: RC.ARCH[cfg.arch].icon, meta: r ? `${RC.pill(r.correct ? "pass" : "fail")} <span class="mono">${fmt.ms(r.latency)} · ${r.sentCount} passages · ${r.goldRank ? `gold rank ${r.goldRank}` : "gold not found"}</span>` : RC.pill("queued", "Not run yet"), body: r ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small"><span class="err">${esc(RC.CAUSES[r.cause.kind].label)}.</span> <span class="subtle">${esc(r.cause.detail)} Fix: ${esc(RC.CAUSES[r.cause.kind].fix)}.</span></div>` : ""}` : `<p class="subtle small" style="margin:0">This configuration has not reached this question.</p>` }); }).join("")}`,
		actions: btn({ label: "Close", variant: "quiet", act: "drawer-close" }) };
};

RC.option({
	n: N, name: "Case matrix", idea: "Questions as rows, configurations as columns; find the cases that split them.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	drawers: { "o7-case": caseDrawer },
	actions: {
		"o7-case": (el, ev, ctx) => RC.openDrawer("o7-case", { expId: ctx.params.id, caseId: el.dataset.arg }),
		"o7-clear": () => { RC.ui.vals["o7-filter"] = "all"; RC.set("o7-type", "all"); },
		"o7-launch": () => {
			const d = RC.draft; const ids = selectedIds(d); const base = RC.DATASET[d.datasetId];
			if (ids.length !== base.caseIds.length) { const ds = { id: RC.uid("ds"), name: `${base.name} · ${d.caseTypes.map((t) => RC.TAGS[t]).join(", ")}`, kb: base.kb, caseIds: ids }; RC.DATASET[ds.id] = ds; d.datasetId = ds.id; }
			if (!d.name.trim()) d.name = `Matrix of ${d.configs.length} configurations`;
			RC.launchDraft();
		},
		"o7-pick-case": (el) => { RC.draft.caseId = el.dataset.arg; RC.render(); },
		"o7-run": () => { const d = RC.draft; const run = RC.createRun({ caseId: d.caseId, question: RC.CASE[d.caseId].q, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o7-run-trace": (el, ev, ctx) => RC.openDrawer("case-trace", { runId: ctx.params.id, cfgId: el.dataset.arg }),
	},
	inputs: {
		"o7-type-toggle": (el) => { const d = RC.draft; const t = el.dataset.arg; d.caseTypes = el.checked ? [...new Set([...d.caseTypes, t])] : d.caseTypes.filter((x) => x !== t); RC.render(); },
		"o7-add-arch": (el) => { if (el.value === "pick") return; const c = RC.newConfig(el.value); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
	},
});
})();
