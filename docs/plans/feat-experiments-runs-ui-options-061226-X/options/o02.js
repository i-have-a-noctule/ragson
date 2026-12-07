/* Option 02: Leaderboard. Every configuration is ranked on the metric you choose; pick two rows to compare them. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 2;
const RANK_METRICS = ["correctness", "recall", "context_precision", "groundedness", "latency_p50", "cost"];
const MEDALS = ["trophy", "medal", "award"];
const groupsOf = (r) => { const g = Object.fromEntries(RC.GROUPS.map((x) => [x.id, 0])); for (const s of r.stages) g[RC.STEPS[s.step].group] += s.ms; return g; };
const metricSeg = (key, current) => RC.seg(key, RANK_METRICS.map((m) => ({ id: m, label: RC.METRIC[m].label })), current, "Rank by");

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => {
	const metric = RC.val("o2-list-metric", "correctness");
	const m = RC.METRIC[metric];
	const columns = [
		...RC.expColumns().filter((c) => c.key !== "best"),
		{ key: "leader", label: `Leader on ${m.label}`, icon: "trophy", end: true, sort: (e) => { const b = RC.best(e, metric); return b ? (m.higher ? b.agg[metric] : -b.agg[metric]) : -Infinity; }, render: (e) => { const b = RC.best(e, metric); return b ? `<div class="stack gap4" style="justify-items:end"><span class="mono brand">${RC.metricFmt(metric, b.agg[metric])}</span><span class="small subtle">${esc(RC.cfgName(b.cfg))}</span></div>` : `<span class="subtle">-</span>`; } },
		{ key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` },
	];
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Every configuration ranked on the metric you choose.", actions: btn({ label: "New experiment", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	<div class="row wrap" style="margin-bottom:12px"><span class="small subtle">${I("trophy", 14)} Leader by</span>${metricSeg("o2-list-metric", metric)}</div>
	${RC.table({ id: "o2-exps", columns, rows: RC.store.experiments, hint: "Open an experiment for its full leaderboard.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "trophy", title: "No leaderboards yet", text: "Add configurations from the catalog and run them on a dataset.", action: btn({ label: "New experiment", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New experiment (level 2)
const draftInit = () => { const a = RC.newConfig("simple"); const b = RC.newConfig("hybrid_rerank"); return { name: "", datasetId: "ds-rail", configs: [a, b], baselineId: a.id, hypothesis: "" }; };
const estimateBlock = (d) => {
	if (!d.configs.length) return `<p class="subtle small" style="margin:0">Add a configuration from the catalog.</p>`;
	const ests = d.configs.map((c) => RC.estimate(c, d.datasetId));
	const slowest = Math.max(...ests.map((e) => e.latency_p50));
	return `<dl class="kv"><dt>${I("layers", 14)}Configurations</dt><dd class="mono">${d.configs.length}</dd><dt>${I("hash", 14)}Answers to score</dt><dd class="mono">${d.configs.length * RC.casesOf(d.datasetId).length}</dd><dt>${I("clock", 14)}Slowest p50</dt><dd class="mono">${fmt.ms(slowest)}</dd><dt>${I("coins", 14)}Estimated spend</dt><dd class="mono">${fmt.cost(ests.reduce((a, e) => a + e.costTotal, 0))}</dd></dl>`;
};
const newScreen = () => {
	const d = RC.ensureDraft(draftInit);
	const editId = RC.val("o2-edit", d.configs[0]?.id);
	const editing = d.configs.find((c) => c.id === editId) || d.configs[0];
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "trophy", title: "New experiment", sub: "Pick configurations from the catalog. The result ranks them on every metric." })}
	<div class="stepbar"><span class="strong">${d.configs.length} configurations on the board</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.configs.length} configurations`, icon: "play", variant: "primary", act: "o2-launch", disabled: d.configs.length < 2 })}</div></div>
	${RC.section({ title: "Catalog", icon: "library", meta: "select an architecture to add it", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" data-act="o2-add" data-arg="${a.id}"><span class="c-ico">${I("plus", 16)}</span><span class="c-title">${I(a.icon, 14)}${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>` })}
	${RC.section({ title: "On the board", icon: "list-ordered", meta: d.configs.length < 2 ? `<span class="err">add at least two</span>` : "", body: d.configs.length ? `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row" style="padding:8px 10px;border-radius:8px;${c.id === editing?.id ? "background:var(--surface-raised)" : ""}"><span class="mono subtle">${i + 1}</span>${RC.cfgChip(c, i, { tag: c.id === d.baselineId ? "baseline" : "" })}<span class="grow"></span>${btn({ label: c.id === editing?.id ? "Editing" : "Edit", icon: "pencil", variant: "text", act: "o2-edit", arg: c.id, disabled: c.id === editing?.id })}${c.id !== d.baselineId ? btn({ label: "Make baseline", icon: "flag", variant: "text", act: "draft-baseline", arg: c.id }) : ""}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "x", label: "Remove", act: "cfg-remove", arg: c.id })}</div>`).join("")}</div>` : RC.empty({ icon: "list-ordered", title: "The board is empty", text: "Select an architecture in the catalog to add it.", action: "" }) })}
	${editing ? RC.section({ title: `Settings of ${RC.cfgName(editing)}`, icon: "sliders-horizontal", body: RC.configEditor(editing) }) : ""}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o2-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Architecture bake-off" })}${RC.select({ id: "o2-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div><div id="o2-estimate">${estimateBlock(d)}</div><div class="small subtle">Latency and cost are estimates. Quality is only known after the run.</div>` })}` };
};

// ---------------------------------------------------------------- Leaderboard (level 2)
const picked = () => (RC.val("o2-pick", "") || "").split(",").filter(Boolean);
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const metric = RC.val("o2-metric", "correctness");
	const m = RC.METRIC[metric];
	const ranked = RC.ranking(exp, metric);
	const pending = exp.configs.filter((c) => !ranked.some((x) => x.cfg.id === c.id));
	const leader = ranked[0];
	const sel = picked().filter((id) => exp.configs.some((c) => c.id === id));
	const fastest = [...ranked].sort((a, b) => a.agg.latency_p50 - b.agg.latency_p50)[0];
	const cheapest = [...ranked].sort((a, b) => a.agg.cost - b.agg.cost)[0];
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const row = (x, i) => {
		const gap = leader && i > 0 ? RC.delta(metric, leader.agg[metric], x.agg[metric]) : null;
		const value = m.kind === "pct" && m.higher ? RC.meter(x.agg[metric], { best: i === 0 }) : `<span class="mono${i === 0 ? " best" : ""}">${RC.metricFmt(metric, x.agg[metric])}</span>`;
		return `<tr><td><input type="checkbox" aria-label="Compare ${esc(RC.cfgName(x.cfg))}" ${sel.includes(x.cfg.id) ? "checked" : ""} ${!sel.includes(x.cfg.id) && sel.length >= 2 ? "disabled" : ""} data-change="o2-pick" data-arg="${x.cfg.id}"></td><td class="mono strong">${i + 1}</td><td>${i < 3 ? I(MEDALS[i], 16, i === 0 ? "brand" : "subtle") : ""}</td><td>${RC.cfgChip(x.cfg, x.i, { tag: x.cfg.id === exp.baselineId ? "baseline" : "" })}${exp.status === "running" ? `<div class="small subtle">${exp.results[x.cfg.id].length} of ${RC.casesOf(exp.datasetId).length} cases</div>` : ""}</td><td class="end">${value}</td><td class="end"><span class="mono small ${gap ? gap.cls : "subtle"}">${gap ? gap.text : "leader"}</span></td><td class="end mono">${fmt.ms(x.agg.latency_p50)}</td><td class="end mono">${fmt.cost(x.agg.cost)}</td><td class="end mono">${x.agg.correct} / ${x.agg.n}</td></tr>`;
	};
	const board = `<div class="scroll-x" data-scroll-key="o2-board"><table class="scoreboard"><thead><tr><th>${I("git-compare", 13)}</th><th>Rank</th><th></th><th>Configuration</th><th class="end">${esc(m.label)}</th><th class="end">Gap to leader</th><th class="end">p50</th><th class="end">Cost</th><th class="end">Correct</th></tr></thead><tbody>${ranked.map(row).join("")}${pending.map((c) => `<tr><td></td><td class="mono subtle">-</td><td></td><td>${RC.cfgChip(c, exp.configs.indexOf(c))}</td><td class="end" colspan="5"><span class="small subtle">${exp.status === "running" ? "waiting for its first cases" : "no results"}</span></td></tr>`).join("")}</tbody></table></div>`;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "trophy", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${RC.tiles([
		{ icon: "trophy", label: `Leader on ${m.label}`, value: leader ? RC.metricFmt(metric, leader.agg[metric]) : "-", note: leader ? esc(RC.cfgName(leader.cfg)) : "waiting for results" },
		{ icon: "medal", label: "Gap to second", value: ranked[1] ? RC.delta(metric, leader.agg[metric], ranked[1].agg[metric]).text : "-", note: ranked[1] ? esc(RC.cfgName(ranked[1].cfg)) : "one configuration ranked" },
		{ icon: "zap", label: "Fastest p50", value: fastest ? fmt.ms(fastest.agg.latency_p50) : "-", note: fastest ? esc(RC.cfgName(fastest.cfg)) : "" },
		{ icon: "coins", label: "Cheapest per case", value: cheapest ? fmt.cost(cheapest.agg.cost) : "-", note: cheapest ? esc(RC.cfgName(cheapest.cfg)) : "" },
	])}
	<div class="grid12">
		${RC.panel({ title: "Leaderboard", icon: "list-ordered", actions: `${metricSeg("o2-metric", metric)}${btn({ label: sel.length === 2 ? "Compare 2" : `Select ${2 - sel.length} to compare`, icon: "git-compare", variant: "secondary", small: true, act: "o2-compare", disabled: sel.length !== 2 })}`, body: board })}
		${RC.panel({ cls: "span7", title: "Latency by stage, in rank order", icon: "clock", body: `${RC.latencyRows(ranked.map((x) => ({ label: RC.cfgChip(x.cfg, x.i), groupMeans: x.agg.groupMeans })))}${RC.latencyLegend()}` })}
		${RC.panel({ cls: "span5", title: leader ? `Why the leader still fails` : "Failures", icon: "circle-alert", body: RC.causeRows(leader?.agg) })}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp, { configs: [...ranked.map((x) => x.cfg), ...pending] }) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const winnerOf = (run) => [...run.configs].sort((a, b) => (run.results[b.id].correct - run.results[a.id].correct) || run.results[a.id].latency - run.results[b.id].latency)[0];
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question, every configuration, ranked by correctness and then speed.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o2-runs", columns: [...RC.runColumns(), { key: "winner", label: "Winner", icon: "trophy", render: (r) => (r.status === "completed" ? `<span class="small">${esc(RC.cfgName(winnerOf(r)))}</span>` : `<span class="subtle">-</span>`) }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its ranked answers.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and rank every configuration on it.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[4].q, configs: ["simple", "hybrid_rerank", "knowledge_graph", "agentic"].map((a) => RC.newConfig(a)) }));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question. The answers are ranked by correctness, then by latency." })}
	<div class="stepbar"><span class="strong">${d.configs.length} configurations</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Rank ${d.configs.length} answers`, icon: "play", variant: "primary", act: "o2-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o2-q", label: "Question", icon: "message-square", value: d.question, act: "o2-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 1).map((c) => `<button type="button" class="btn btn-text btn-sm" data-act="o2-pick-q" data-arg="${c.id}">${I("corner-down-right", 12)}${esc(c.q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Contenders", icon: "trophy", meta: "select to add or remove", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => { const on = d.configs.some((c) => c.arch === a.id); return `<button type="button" class="choice" aria-pressed="${on}" data-act="o2-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(on ? "check" : "plus", 16)}</span><span class="c-title">${I(a.icon, 14)}${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`; }).join("")}</div>` })}` };
};

// ---------------------------------------------------------------- Ranked answers (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const done = run.status === "completed";
	const order = done ? [...run.configs].sort((a, b) => (run.results[b.id].correct - run.results[a.id].correct) || run.results[a.id].latency - run.results[b.id].latency) : [...run.configs].sort((a, b) => run.results[a.id].latency - run.results[b.id].latency);
	const rows = order.map((cfg, i) => {
		const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; const idx = run.configs.indexOf(cfg);
		return `<tr><td class="mono strong">${done ? i + 1 : "-"}</td><td>${done && i < 3 ? I(MEDALS[i], 16, i === 0 ? "brand" : "subtle") : ""}</td><td>${RC.cfgChip(cfg, idx)}</td><td>${finished ? RC.pill(r.correct ? "pass" : "fail") : RC.pill("running", "Answering")}</td><td class="end mono">${finished ? fmt.ms(r.latency) : fmt.ms(run.elapsed)}</td><td class="end mono">${fmt.cost(r.cost)}</td><td class="end mono">${r.sentCount}</td><td>${finished ? RC.causeBadge(r.cause) : ""}</td><td class="end">${finished ? btn({ label: "Trace", icon: "activity", variant: "text", act: "o2-trace", arg: `${run.id}|${cfg.id}` }) : ""}</td></tr>`;
	}).join("");
	const winner = done ? run.results[order[0].id] : null;
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: done ? "Ranked answers" : "Answers arrive in latency order", icon: "list-ordered", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, RC.runLatency(run)))} / ${fmt.ms(RC.runLatency(run))}</span>`, body: `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Rank</th><th></th><th>Configuration</th><th>Verdict</th><th class="end">Latency</th><th class="end">Cost</th><th class="end">Passages</th><th>Cause</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` })}
		${done ? RC.panel({ cls: "span6", title: "Winning answer", icon: "trophy", body: `${RC.cfgChip(order[0], run.configs.indexOf(order[0]))}<blockquote class="quote${winner.correct ? " brand" : ""}">${esc(winner.answer)}</blockquote>${winner.cause ? `<div class="small subtle">${esc(winner.cause.detail)}</div>` : ""}` }) : ""}
		${RC.panel({ cls: done ? "span6" : "span12", title: "Latency by stage", icon: "clock", body: `${RC.latencyRows(order.map((cfg) => ({ label: RC.cfgChip(cfg, run.configs.indexOf(cfg)), groupMeans: groupsOf(run.results[cfg.id]) })))}${RC.latencyLegend()}` })}
	</div>` };
};

// ---------------------------------------------------------------- Compare two (level 3)
const compareDrawer = ({ expId, a, b }) => {
	const exp = RC.experiment(expId); if (!exp) return null;
	const ca = exp.configs.find((c) => c.id === a); const cb = exp.configs.find((c) => c.id === b);
	const ga = RC.expAgg(exp, a); const gb = RC.expAgg(exp, b);
	if (!ca || !cb || !ga || !gb) return null;
	const pair = RC.pairCases(exp, a, b);
	const diff = RC.diffConfigs(ca, cb);
	return {
		title: "Compare two", description: `${esc(RC.cfgName(ca))} against ${esc(RC.cfgName(cb))}`, wide: true,
		body: `${RC.section({ title: "Scores", icon: "target", body: `<table class="scoreboard"><thead><tr><th>Metric</th><th class="end">${RC.cfgChip(ca, exp.configs.indexOf(ca))}</th><th class="end">${RC.cfgChip(cb, exp.configs.indexOf(cb))}</th><th class="end">Change</th></tr></thead><tbody>${RC.METRICS.map((m) => { const dl = RC.delta(m.id, ga[m.id], gb[m.id]); return `<tr><td>${I(m.icon, 14, "subtle")} ${esc(m.label)}</td><td class="end mono">${RC.metricFmt(m.id, ga[m.id])}</td><td class="end mono">${RC.metricFmt(m.id, gb[m.id])}</td><td class="end mono ${dl.cls}">${dl.text}</td></tr>`; }).join("")}</tbody></table>` })}
		${RC.section({ title: "Settings that differ", icon: "git-compare", body: diff.length ? `<dl class="kv">${diff.map((x) => `<dt>${esc(x.label)}</dt><dd class="mono">${esc(x.from)} → <span class="strong">${esc(x.to)}</span></dd>`).join("")}</dl>` : `<p class="subtle small" style="margin:0">Same settings.</p>` })}
		${RC.section({ title: "Cases", icon: "grid-3x3", body: `<dl class="kv"><dt>${I("check", 14)}Fixed by the second</dt><dd class="mono delta-up">${pair.fixed.length}</dd><dt>${I("circle-alert", 14)}Broken by the second</dt><dd class="mono delta-down">${pair.broken.length}</dd><dt>${I("check-check", 14)}Both correct</dt><dd class="mono">${pair.bothPass.length}</dd><dt>${I("x", 14)}Both wrong</dt><dd class="mono">${pair.bothFail.length}</dd></dl>` })}
		${RC.section({ title: "Latency by stage", icon: "clock", body: `${RC.latencyRows([{ label: RC.cfgChip(ca, exp.configs.indexOf(ca)), groupMeans: ga.groupMeans }, { label: RC.cfgChip(cb, exp.configs.indexOf(cb)), groupMeans: gb.groupMeans }])}${RC.latencyLegend()}` })}`,
		actions: btn({ label: "Close", variant: "quiet", act: "drawer-close" }),
	};
};

RC.option({
	n: N, name: "Leaderboard", idea: "Rank every configuration on the metric you choose; tick two rows to compare them.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	drawers: { "o2-compare": compareDrawer },
	actions: {
		"o2-add": (el) => { const d = RC.draft; const c = RC.newConfig(el.dataset.arg); d.configs.push(c); if (!d.baselineId) d.baselineId = c.id; RC.set("o2-edit", c.id); },
		"o2-edit": (el) => RC.set("o2-edit", el.dataset.arg),
		"o2-launch": () => { const d = RC.draft; if (!d.name.trim()) d.name = `Leaderboard of ${d.configs.length} configurations`; RC.launchDraft(); },
		"o2-compare": (el, ev, ctx) => { const [a, b] = picked(); RC.openDrawer("o2-compare", { expId: ctx.params.id, a, b }); },
		"o2-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o2-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.configs = d.configs.some((c) => c.arch === a) ? d.configs.filter((c) => c.arch !== a) : [...d.configs, RC.newConfig(a)]; RC.render(); },
		"o2-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o2-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: {
		"o2-pick": (el) => { const id = el.dataset.arg; const cur = picked(); RC.set("o2-pick", (el.checked ? [...cur, id].slice(-2) : cur.filter((x) => x !== id)).join(",")); },
		"o2-question": (el) => { RC.draft.question = el.value; },
	},
	draftChanged: () => { if (RC.draft?.configs && document.getElementById("o2-estimate")) RC.patch("o2-estimate", estimateBlock(RC.draft)); },
});
})();
