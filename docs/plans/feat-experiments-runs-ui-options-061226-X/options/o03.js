/* Option 03: Baseline diff. Every result is a delta against the baseline: what changed, what it fixed, what it broke. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 3;
const DELTA_METRICS = ["correctness", "recall", "groundedness", "latency_p50", "cost"];
const QUICK = [
	{ id: "k8", label: "top_k 8", apply: (c) => ("top_k" in c.params ? { params: { top_k: 8 } } : null) },
	{ id: "k3", label: "top_k 3", apply: (c) => ("top_k" in c.params ? { params: { top_k: 3 } } : null) },
	{ id: "min30", label: "min similarity 0.30", apply: (c) => ("min_similarity" in c.params ? { params: { min_similarity: 0.3 } } : null) },
	{ id: "concept", label: "OKF concepts index", apply: () => ({ index: "concept" }) },
	{ id: "haiku", label: "claude-haiku-4-5", apply: () => ({ answerModel: "claude-haiku-4-5" }) },
	{ id: "rerank", label: "Hybrid + rerank", apply: () => ({ arch: "hybrid_rerank" }) },
];
const groupsOf = (r) => { const g = Object.fromEntries(RC.GROUPS.map((x) => [x.id, 0])); for (const s of r.stages) g[RC.STEPS[s.step].group] += s.ms; return g; };
const deltaCell = (metric, a, b) => { const dl = RC.delta(metric, a, b); return `<span class="mono ${dl.cls}">${dl.text}</span>`; };
/** The challenger with the best correctness that is not the baseline. */
const bestChallenger = (exp, baseId) => RC.ranking(exp, "correctness").find((x) => x.cfg.id !== baseId)?.cfg || exp.configs.find((c) => c.id !== baseId);

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => {
	const columns = [
		...RC.expColumns().filter((c) => c.key !== "best"),
		{ key: "baseline", label: "Baseline", icon: "flag", render: (e) => { const b = e.configs.find((c) => c.id === e.baselineId); const a = RC.expAgg(e, e.baselineId); return `<div class="stack gap4"><span class="small">${esc(RC.cfgName(b))}</span><span class="mono small subtle">${a ? `${RC.fmt.pct(a.correctness)} correct` : "running"}</span></div>`; } },
		{ key: "lift", label: "Best change", icon: "trending-up", end: true, sort: (e) => { const base = RC.expAgg(e, e.baselineId); const ch = bestChallenger(e, e.baselineId); const a = ch && RC.expAgg(e, ch.id); return base && a ? a.correctness - base.correctness : -9; }, render: (e) => { const base = RC.expAgg(e, e.baselineId); const ch = bestChallenger(e, e.baselineId); const a = ch && RC.expAgg(e, ch.id); return base && a ? `<div class="stack gap4" style="justify-items:end">${deltaCell("correctness", base.correctness, a.correctness)}<span class="small subtle">${esc(RC.cfgName(ch))}</span></div>` : `<span class="subtle">-</span>`; } },
		{ key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` },
	];
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Every result is a change against a baseline you trust.", actions: btn({ label: "New comparison", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o3-exps", columns, rows: RC.store.experiments, hint: "Best change is the challenger with the largest correctness lift.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "git-compare", title: "No comparisons yet", text: "Pick a baseline and the challengers that change it.", action: btn({ label: "New comparison", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New comparison (level 2)
const draftInit = () => { const base = RC.newConfig("hybrid"); const ch = RC.cloneConfig(base, { params: { top_k: 8 } }); return { name: "", datasetId: "ds-rail", configs: [base, ch], baselineId: base.id, hypothesis: "" }; };
const diffStrip = (base, cfg) => RC.diffTags(base, cfg);
const newScreen = () => {
	const d = RC.ensureDraft(draftInit);
	const base = d.configs.find((c) => c.id === d.baselineId) || d.configs[0];
	const challengers = d.configs.filter((c) => c !== base);
	const editId = RC.val("o3-edit", challengers[0]?.id);
	const editing = challengers.find((c) => c.id === editId);
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "git-compare", title: "New comparison", sub: "One baseline and the challengers that change it. Keep each change small to read its effect." })}
	<div class="stepbar"><span class="strong">Baseline and ${challengers.length} challengers</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run baseline and ${challengers.length} challengers`, icon: "play", variant: "primary", act: "o3-launch", disabled: !challengers.length })}</div></div>
	${RC.section({ title: "Baseline", icon: "flag", meta: "every challenger is measured against it", body: RC.configEditor(base) })}
	${RC.section({ title: "Challengers", icon: "git-branch", meta: `${btn({ label: "Add challenger", icon: "plus", variant: "secondary", small: true, act: "o3-add" })}`, body: `<div class="row wrap"><span class="small subtle">One change from the baseline:</span>${QUICK.map((q) => `<button type="button" class="btn btn-text btn-sm" data-act="o3-quick" data-arg="${q.id}">${I("plus", 12)}${esc(q.label)}</button>`).join("")}</div>
		${challengers.length ? `<div class="stack gap4">${challengers.map((c) => `<div class="stack gap4" style="padding:10px 12px;border-radius:8px;${c.id === editing?.id ? "background:var(--surface-raised)" : ""}"><div class="row">${RC.cfgChip(c, d.configs.indexOf(c))}<span class="grow"></span>${btn({ label: c.id === editing?.id ? "Editing" : "Edit", icon: "pencil", variant: "text", act: "o3-edit", arg: c.id, disabled: c.id === editing?.id })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "x", label: "Remove", act: "cfg-remove", arg: c.id })}</div><div class="row wrap" id="o3-diff-${c.id}">${diffStrip(base, c)}</div></div>`).join("")}</div>` : RC.empty({ icon: "git-branch", title: "No challengers", text: "Add a challenger: a copy of the baseline with one setting changed.", action: "" })}
		${editing ? `<div class="hr"></div><div class="section-head">${I("sliders-horizontal", 16)}<span>Settings of ${esc(RC.cfgName(editing))}</span></div>${RC.configEditor(editing)}` : ""}` })}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o3-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "top_k 8 against top_k 5" })}${RC.select({ id: "o3-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>${RC.input({ id: "o3-hyp", label: "What do you expect to change?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "More passages fix procedures but cost 300 ms." })}` })}` };
};

// ---------------------------------------------------------------- Diff result (level 2)
const caseList = (exp, items, cfgId, empty) => (items.length ? `<div class="stack gap4">${items.map((x) => { const c = RC.CASE[x.caseId]; return `<div class="row" style="padding:4px 0"><span class="mono subtle">${c.id}</span><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(c.q)}">${esc(c.q)}</span>${x.b.cause ? `<span class="tag err">${esc(RC.CAUSES[x.b.cause.kind].label)}</span>` : x.a.cause ? `<span class="tag">was: ${esc(RC.CAUSES[x.a.cause.kind].label)}</span>` : ""}${btn({ label: "Trace", icon: "activity", variant: "text", act: "open-trace", arg: `${exp.id}|${cfgId}|${c.id}` })}</div>`; }).join("")}</div>` : `<p class="subtle small" style="margin:0">${empty}</p>`);
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const baseId = exp.configs.some((c) => c.id === RC.val("o3-base")) ? RC.val("o3-base") : exp.baselineId;
	const chId = exp.configs.some((c) => c.id === RC.val("o3-chal") && c.id !== baseId) ? RC.val("o3-chal") : bestChallenger(exp, baseId)?.id;
	const base = exp.configs.find((c) => c.id === baseId); const ch = exp.configs.find((c) => c.id === chId);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "git-compare", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}`;
	if (!ch) return { title: exp.name, html: `${head}${RC.alert({ tone: "notice", title: "This experiment has one configuration", body: "A diff needs a challenger. Rerun it with a second configuration." })}<div class="grid12" style="margin-top:12px">${RC.panel({ title: "Scores", icon: "trophy", body: RC.scoreboard(exp) })}</div>` };
	const ga = RC.expAgg(exp, base.id); const gb = RC.expAgg(exp, ch.id);
	const pair = RC.pairCases(exp, base.id, ch.id);
	const opts = exp.configs.map((c) => ({ id: c.id, label: RC.cfgName(c) }));
	const pickers = `<div class="form-grid" style="margin-bottom:16px">${RC.select({ id: "o3-base-pick", label: "Baseline", icon: "flag", value: base.id, options: opts, act: "o3-pick", arg: "o3-base" })}${RC.select({ id: "o3-chal-pick", label: "Challenger", icon: "git-branch", value: ch.id, options: opts.filter((o) => o.id !== base.id), act: "o3-pick", arg: "o3-chal" })}</div>`;
	const strip = `<div class="row wrap" style="margin-bottom:16px"><span class="small subtle">${I("git-compare", 14)} Changed settings:</span>${RC.diffTags(base, ch)}</div>`;
	const tiles = RC.tiles(DELTA_METRICS.map((m) => { const M = RC.METRIC[m]; if (!ga || !gb) return { icon: M.icon, label: M.label, value: "-", note: "waiting for results" }; const dl = RC.delta(m, ga[m], gb[m]); return { icon: M.icon, label: M.label, value: `<span class="${dl.cls}">${dl.text}</span>`, note: `${RC.metricFmt(m, ga[m])} → ${RC.metricFmt(m, gb[m])}` }; }));
	const latencyDelta = ga && gb ? `<table class="scoreboard"><thead><tr><th>Stage group</th><th class="end">Baseline</th><th class="end">Challenger</th><th class="end">Change</th></tr></thead><tbody>${RC.GROUPS.filter((g) => ga.groupMeans[g.id] || gb.groupMeans[g.id]).map((g) => `<tr><td><span class="row" data-group="${g.id}"><span class="lat-swatch"></span>${esc(g.label)}</span></td><td class="end mono">${fmt.ms(ga.groupMeans[g.id])}</td><td class="end mono">${fmt.ms(gb.groupMeans[g.id])}</td><td class="end">${deltaCell("latency_p50", ga.groupMeans[g.id], gb.groupMeans[g.id])}</td></tr>`).join("")}</tbody></table>${RC.latencyRows([{ label: RC.cfgChip(base, exp.configs.indexOf(base), { tag: "baseline" }), groupMeans: ga.groupMeans }, { label: RC.cfgChip(ch, exp.configs.indexOf(ch)), groupMeans: gb.groupMeans }])}` : `<p class="subtle small" style="margin:0">Latency appears when both have results.</p>`;
	return { title: exp.name, html: `${head}${exp.hypothesis ? `<p class="lede" style="margin-bottom:16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}${pickers}${strip}${tiles}
	<div class="grid12">
		${RC.panel({ cls: "span6", title: `Fixed by the challenger (${pair.fixed.length})`, icon: "check", body: caseList(exp, pair.fixed, ch.id, "No case went from wrong to correct.") })}
		${RC.panel({ cls: "span6", title: `Broken by the challenger (${pair.broken.length})`, icon: "circle-alert", body: caseList(exp, pair.broken, ch.id, "No case went from correct to wrong.") })}
		${RC.panel({ cls: "span7", title: "Latency change by stage", icon: "clock", body: `${latencyDelta}${RC.latencyLegend()}` })}
		${RC.panel({ cls: "span5", title: "Unchanged cases", icon: "equal", body: `<dl class="kv"><dt>${I("check-check", 14)}Correct on both</dt><dd class="mono">${pair.bothPass.length}</dd><dt>${I("x", 14)}Wrong on both</dt><dd class="mono">${pair.bothFail.length}</dd><dt>${I("clock", 14)}Not scored yet</dt><dd class="mono">${pair.pending.length + Math.max(0, exp.results[base.id].length - exp.results[ch.id].length)}</dd></dl><div class="hr"></div><div class="small subtle">Why the challenger still fails</div>${RC.causeRows(gb)}` })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question on a baseline and a challenger, side by side.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o3-runs", columns: [...RC.runColumns(), { key: "diff", label: "Change", icon: "git-compare", render: (r) => (r.configs.length > 1 ? `<span class="small">${RC.diffConfigs(r.configs[0], r.configs[1]).slice(0, 2).map((x) => `<span class="tag changed">${esc(x.label)}</span>`).join(" ") || "-"}</span>` : `<span class="subtle">-</span>`) }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Change shows what the second configuration changes from the first.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question on a baseline and a challenger.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => { const base = RC.newConfig("simple", { params: { top_k: 8 } }); return { name: "", datasetId: "ds-rail", question: RC.CASES[5].q, configs: [base, RC.cloneConfig(base, { params: { min_similarity: 0.35 } })], baselineId: base.id }; });
	const [base, ch] = d.configs;
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "One question, a baseline and one challenger. The diff shows on top of the result." })}
	<div class="stepbar"><span class="strong">Baseline against challenger</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run both", icon: "play", variant: "primary", act: "o3-run" })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o3-q", label: "Question", icon: "message-square", value: d.question, act: "o3-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 2).map((c) => `<button type="button" class="btn btn-text btn-sm" data-act="o3-pick-q" data-arg="${c.id}">${I("corner-down-right", 12)}${esc(c.q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Change", icon: "git-compare", body: `<div class="row wrap" id="o3-diff-${ch.id}">${RC.diffTags(base, ch)}</div>` })}
	<div class="grid12">
		<div class="span6">${RC.section({ title: "Baseline", icon: "flag", body: RC.configEditor(base) })}</div>
		<div class="span6">${RC.section({ title: "Challenger", icon: "git-branch", body: RC.configEditor(ch) })}</div>
	</div>` };
};

// ---------------------------------------------------------------- Side by side (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const base = run.configs[0];
	const chId = run.configs.some((x) => x.id === RC.val("o3-run-chal") && x !== base) ? RC.val("o3-run-chal") : run.configs[1]?.id;
	const ch = run.configs.find((x) => x.id === chId);
	const max = RC.runLatency(run);
	const column = (cfg, label) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; return RC.panel({ cls: ch ? "span6" : "span12", title: label, icon: cfg === base ? "flag" : "git-branch", actions: finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>` : RC.pill("running", "Answering"), body: `${RC.cfgChip(cfg, run.configs.indexOf(cfg))}${finished ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${I(RC.CAUSES[r.cause.kind].icon, 12, "err")} ${esc(r.cause.detail)}</div>` : ""}` : `<div class="skel" style="width:70%"></div>`}<div class="hr"></div>${RC.waterfall(r, { elapsed: run.elapsed, max })}${finished ? `<div class="hr"></div><div class="small subtle">${r.pool} candidates · top_k ${r.k}${r.minSim ? ` · min ${r.minSim.toFixed(2)}` : ""}</div>${RC.passages(r, { limit: 10 })}` : ""}` }); };
	const done = run.status === "completed";
	const rb = run.results[base.id]; const rc = ch && run.results[ch.id];
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	${ch ? `<div class="row wrap" style="margin-bottom:12px"><span class="small subtle">${I("git-compare", 14)} Challenger changes:</span>${RC.diffTags(base, ch)}${run.configs.length > 2 ? `<span class="grow"></span>${RC.seg("o3-run-chal", run.configs.slice(1).map((x, i) => ({ id: x.id, label: `Challenger ${i + 1}` })), ch.id, "Challenger")}` : ""}</div>` : RC.alert({ tone: "notice", title: "This run has one configuration", body: "There is nothing to diff. Start a new run with a challenger." })}
	${done && ch ? RC.tiles([{ icon: "check-check", label: "Verdict", value: rb.correct === rc.correct ? "Same" : rc.correct ? "Fixed" : "Broken", note: `${rb.correct ? "correct" : "wrong"} → ${rc.correct ? "correct" : "wrong"}`, error: !rc.correct && rb.correct }, { icon: "clock", label: "Latency", value: deltaCell("latency_p50", rb.latency, rc.latency), note: `${fmt.ms(rb.latency)} → ${fmt.ms(rc.latency)}` }, { icon: "file-text", label: "Passages sent", value: `${rb.sentCount} → ${rc.sentCount}`, note: "reached the answer model" }, { icon: "coins", label: "Cost", value: deltaCell("cost", rb.cost, rc.cost), note: `${fmt.cost(rb.cost)} → ${fmt.cost(rc.cost)}` }]) : ""}
	<div class="grid12">${column(base, "Baseline")}${ch ? column(ch, "Challenger") : ""}</div>${RC.latencyLegend()}` };
};

RC.option({
	n: N, name: "Baseline diff", idea: "Every result is a delta against the baseline: what changed, what it fixed, what it broke.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o3-add": () => { const d = RC.draft; const base = d.configs.find((c) => c.id === d.baselineId); const c = RC.cloneConfig(base); d.configs.push(c); RC.set("o3-edit", c.id); },
		"o3-quick": (el) => { const d = RC.draft; const base = d.configs.find((c) => c.id === d.baselineId); const q = QUICK.find((x) => x.id === el.dataset.arg); const patch = q.apply(base); if (!patch) return RC.toast(`${RC.ARCH[base.arch].label} has no such setting.`); const c = patch.arch ? RC.newConfig(patch.arch, { index: base.index, answerModel: base.answerModel, embeddingModel: base.embeddingModel }) : RC.cloneConfig(base, patch); d.configs.push(c); RC.set("o3-edit", c.id); },
		"o3-edit": (el) => RC.set("o3-edit", el.dataset.arg),
		"o3-launch": () => { const d = RC.draft; if (!d.name.trim()) { const base = d.configs.find((c) => c.id === d.baselineId); d.name = `${d.configs.length - 1} challengers against ${RC.cfgName(base)}`; } RC.launchDraft(); },
		"o3-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o3-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
	},
	inputs: {
		"o3-pick": (el) => { RC.ui.vals[el.dataset.arg] = el.value; if (el.dataset.arg === "o3-base" && RC.ui.vals["o3-chal"] === el.value) delete RC.ui.vals["o3-chal"]; RC.render(); },
		"o3-question": (el) => { RC.draft.question = el.value; },
	},
	draftChanged: () => { const d = RC.draft; if (!d?.configs) return; const base = d.configs.find((c) => c.id === d.baselineId) || d.configs[0]; for (const c of d.configs) if (c !== base && document.getElementById(`o3-diff-${c.id}`)) RC.patch(`o3-diff-${c.id}`, RC.diffTags(base, c)); },
});
})();
