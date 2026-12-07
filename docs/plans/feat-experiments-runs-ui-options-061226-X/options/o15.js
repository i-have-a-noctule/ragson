/* Option 15: Decision brief. Every experiment ends in a written decision: the goal, the winner, the evidence and the risks. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 15;
if (!document.getElementById("o15-style")) {
	const style = document.createElement("style");
	style.id = "o15-style";
	style.textContent = `
.o15-verdict { margin: 0 0 20px; padding: 6px 0 6px 18px; border-left: 3px solid var(--accent-brand); font-size: 20px; line-height: 1.45; letter-spacing: -0.01em; color: var(--text-strong); max-width: 90ch; }
.o15-verdict.none { border-left-color: var(--status-error); }
.o15-goalbar { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: flex-end; margin-bottom: 20px; }
.o15-goalbar .field { width: 150px; }
.o15-goalbar .field:first-child { width: auto; }
.o15-goalbar .input { height: 32px; font-size: 13px; }
.o15-why { display: grid; gap: 4px; padding: 10px 0; }
.o15-why + .o15-why { border-top: 1px solid var(--border-hairline); }
.o15-risk { display: grid; grid-template-columns: 18px 1fr; gap: 10px; padding: 8px 0; font-size: 13px; }
.o15-risk + .o15-risk { border-top: 1px solid var(--border-hairline); }
.o15-risk .lucide { margin-top: 2px; }
`;
	document.head.appendChild(style);
}

const DEFAULT_GOAL = { type: "quality", latencyLimit: 2000, floor: 0.6 };
const GOALS = [
	{ id: "quality", label: "Best quality", icon: "trophy", desc: "The most correct configuration, whatever it costs." },
	{ id: "latency", label: "Best under a latency limit", icon: "timer", desc: "The most correct configuration whose p50 stays under the limit." },
	{ id: "cost", label: "Cheapest above a correctness floor", icon: "coins", desc: "The cheapest configuration that stays above the floor." },
];
const goalOf = (expId) => RC.val(`o15-goal-${expId}`, DEFAULT_GOAL);
const rowsOf = (exp) => exp.configs.map((cfg, i) => ({ cfg, i, agg: RC.expAgg(exp, cfg.id) })).filter((r) => r.agg);
const nameOf = (cfg) => RC.cfgName(cfg);
/** Winner and runner-up of one goal over rows. Returns eligible rows sorted best first. */
const decide = (rows, goal) => {
	let eligible = rows; let sort;
	if (goal.type === "latency") { eligible = rows.filter((r) => r.agg.latency_p50 <= goal.latencyLimit); sort = (a, b) => b.agg.correctness - a.agg.correctness || a.agg.latency_p50 - b.agg.latency_p50; }
	else if (goal.type === "cost") { eligible = rows.filter((r) => r.agg.correctness >= goal.floor - 1e-9); sort = (a, b) => a.agg.cost - b.agg.cost || b.agg.correctness - a.agg.correctness; }
	else sort = (a, b) => b.agg.correctness - a.agg.correctness || b.agg.groundedness - a.agg.groundedness || a.agg.latency_p50 - b.agg.latency_p50;
	const sorted = [...eligible].sort(sort);
	return { sorted, winner: sorted[0] || null, runnerUp: sorted[1] || null, metric: goal.type === "cost" ? "cost" : "correctness" };
};
const goalText = (goal) => (goal.type === "latency" ? `the most correct under ${fmt.ms(goal.latencyLimit)} p50` : goal.type === "cost" ? `the cheapest above ${RC.fmt.pct(goal.floor)} correct` : "the most correct");
/** The recommendation as one sentence. html=false gives plain text for the copied brief. */
const verdict = (exp, rows, goal, html = true) => {
	const d = decide(rows, goal); const strong = (t) => (html ? `<span class="brand">${esc(t)}</span>` : t); const e = html ? esc : (t) => t;
	if (!d.winner) {
		const closest = goal.type === "latency" ? [...rows].sort((a, b) => a.agg.latency_p50 - b.agg.latency_p50)[0] : [...rows].sort((a, b) => b.agg.correctness - a.agg.correctness)[0];
		return { none: true, text: `No configuration meets the goal (${e(goalText(goal))}). Closest: ${strong(nameOf(closest.cfg))}, ${RC.fmt.pct(closest.agg.correctness)} correct at ${fmt.ms(closest.agg.latency_p50)} p50.` };
	}
	const w = d.winner; const r = d.runnerUp;
	const margin = r ? RC.delta(d.metric, r.agg[d.metric], w.agg[d.metric]) : null;
	const tail = r ? ` It beats ${e(nameOf(r.cfg))} by ${margin.text} on ${d.metric === "cost" ? "cost per case" : "correctness"}.` : rows.length > 1 ? " It is the only configuration that meets the goal." : "";
	if (goal.type === "latency") return { text: `Use ${strong(nameOf(w.cfg))}: ${e(goalText(goal))}, with ${RC.fmt.pct(w.agg.correctness)} correct at ${fmt.ms(w.agg.latency_p50)} p50.${tail}` };
	if (goal.type === "cost") return { text: `Use ${strong(nameOf(w.cfg))}: ${e(goalText(goal))}, at ${fmt.cost(w.agg.cost)} per case with ${RC.fmt.pct(w.agg.correctness)} correct.${tail}` };
	return { text: `Use ${strong(nameOf(w.cfg))} for ${e(RC.DATASET[exp.datasetId].name)}: ${RC.fmt.pct(w.agg.correctness)} correct at ${fmt.ms(w.agg.latency_p50)} p50 and ${fmt.cost(w.agg.cost)} per case.${tail}` };
};
const goalRows = (rows, goal) => [
	{ label: "Best quality", icon: "trophy", d: decide(rows, { type: "quality" }), metric: "correctness" },
	{ label: "Most grounded", icon: "anchor", d: { sorted: [...rows].sort((a, b) => b.agg.groundedness - a.agg.groundedness) }, metric: "groundedness" },
	{ label: "Fastest", icon: "clock", d: { sorted: [...rows].sort((a, b) => a.agg.latency_p50 - b.agg.latency_p50) }, metric: "latency_p50" },
	{ label: "Cheapest", icon: "coins", d: { sorted: [...rows].sort((a, b) => a.agg.cost - b.agg.cost) }, metric: "cost" },
	{ label: `Best under ${fmt.ms(goal.latencyLimit)}`, icon: "timer", d: decide(rows, { ...goal, type: "latency" }), metric: "correctness" },
	{ label: `Cheapest above ${RC.fmt.pct(goal.floor)}`, icon: "coins", d: decide(rows, { ...goal, type: "cost" }), metric: "cost" },
];
const mainCause = (agg) => { const e = Object.entries(agg.causes).sort((a, b) => b[1] - a[1])[0]; return e ? { kind: e[0], n: e[1] } : null; };
const slowStep = (agg) => Object.entries(agg.stepMeans).sort((a, b) => b[1] - a[1])[0];
const negatives = (exp) => RC.casesOf(exp.datasetId).filter((c) => c.tag === "negative").length;
const risksOf = (exp, rows, goal) => {
	const d = decide(rows, goal); const w = d.winner || [...rows].sort((a, b) => b.agg.correctness - a.agg.correctness)[0];
	const out = []; const n = RC.casesOf(exp.datasetId).length;
	if (exp.status !== "completed") out.push({ icon: "activity", err: exp.status !== "running", text: `Based on ${RC.expDone(exp)} of ${RC.expTotal(exp)} answers: the experiment is ${exp.status}. The decision can change when every case finishes.` });
	if (w.agg.outliers) out.push({ icon: "snail", err: true, text: `${nameOf(w.cfg)} had ${w.agg.outliers} slow provider response${w.agg.outliers > 1 ? "s" : ""}: p95 is ${fmt.ms(w.agg.latency_p95)} against ${fmt.ms(w.agg.latency_p50)} p50.` });
	const falseAnswers = w.agg.causes.false_answer || 0;
	if (negatives(exp)) out.push({ icon: "message-circle-warning", err: falseAnswers > 0, text: falseAnswers ? `${nameOf(w.cfg)} answered ${falseAnswers} of ${negatives(exp)} questions the manual does not cover. Raise the minimum similarity or add an evidence judge.` : `${nameOf(w.cfg)} declined all ${negatives(exp)} questions the manual does not cover.` });
	if (d.runnerUp && Math.abs(d.winner.agg[d.metric] - d.runnerUp.agg[d.metric]) <= (d.metric === "cost" ? 0 : 1 / w.agg.n + 1e-9)) out.push({ icon: "scale", err: true, text: `The runner-up is within one case of the winner. ${n} cases cannot separate them; rerun on a larger dataset.` });
	out.push({ icon: "hash", err: false, text: `${n} cases per configuration: one case moves correctness by ${(100 / n).toFixed(1)} pts.` });
	return out;
};
const briefText = (exp, rows, goal) => {
	const v = verdict(exp, rows, goal, false); const lines = [`Decision brief: ${exp.name}`, `Dataset: ${RC.DATASET[exp.datasetId].name}, ${RC.casesOf(exp.datasetId).length} cases. Goal: ${goalText(goal)}.`, "", v.text, "", "Goals:"];
	for (const g of goalRows(rows, goal)) { const w = g.d.sorted[0]; lines.push(`- ${g.label}: ${w ? `${nameOf(w.cfg)} (${RC.metricFmt(g.metric, w.agg[g.metric])})` : "no configuration qualifies"}`); }
	lines.push("", "Why the others lose:");
	for (const r of rows) { const c = mainCause(r.agg); const s = slowStep(r.agg); lines.push(`- ${nameOf(r.cfg)}: ${RC.fmt.pct(r.agg.correctness)} correct, ${fmt.ms(r.agg.latency_p50)} p50. ${c ? `Main failure: ${RC.CAUSES[c.kind].label.toLowerCase()} (${c.n} cases).` : "No failures."} Most time in ${s[0]} (${fmt.ms(s[1])}).`); }
	lines.push("", "Risks:"); for (const k of risksOf(exp, rows, goal)) lines.push(`- ${k.text}`);
	return lines.join("\n");
};
const copy = async (text) => { try { await navigator.clipboard.writeText(text); RC.toast("Brief copied as plain text."); } catch { RC.toast("The browser blocked the clipboard. Select the brief text and copy it by hand."); } };

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Each experiment ends in a written decision: what to use, for which goal, and why.", actions: btn({ label: "New decision", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o15-exps", columns: [...RC.expColumns({ withSweep: false }).filter((c) => c.key !== "best"), { key: "decision", label: "Decision", icon: "gavel", render: (e) => { const rows = rowsOf(e); if (!rows.length) return `<span class="subtle small">waiting for results</span>`; const g = goalOf(e.id); const d = decide(rows, g); return `<div class="stack gap4 small" style="max-width:300px"><span class="${d.winner ? "strong" : "err"}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${d.winner ? `Use ${esc(nameOf(d.winner.cfg))}` : "No configuration meets the goal"}</span><span class="subtle">${esc(goalText(g))}</span></div>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Open an experiment for its decision brief.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "gavel", title: "No decisions yet", text: "State a goal, pick the candidates, and the brief writes itself from the results.", action: btn({ label: "New decision", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New decision wizard (level 2)
const STEPS = ["Goal", "Candidates", "Dataset", "Review"];
const draftOf = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", configs: ["hybrid", "hybrid_rerank", "multi_query"].map((a) => RC.newConfig(a)), baselineId: null, hypothesis: "", goal: { ...DEFAULT_GOAL }, step: 0 }));
const stepGoal = (d) => `${RC.section({ title: "What decides the winner", icon: "gavel", body: `<div class="choices">${GOALS.map((g) => `<button type="button" class="choice" aria-pressed="${d.goal.type === g.id}" data-act="o15-dgoal-type" data-arg="${g.id}"><span class="c-ico">${I(g.icon, 16)}</span><span class="c-title">${esc(g.label)}</span><span class="c-desc">${esc(g.desc)}</span></button>`).join("")}</div>` })}
	${RC.section({ title: "Limits", icon: "ruler", meta: "used by the goals table even when they are not the main goal", body: `<div class="form-grid"><div class="field"><label class="label" for="o15-limit">${I("timer", 14)}Latency limit (ms, p50)</label><input class="input mono" id="o15-limit" type="number" min="200" step="100" value="${d.goal.latencyLimit}" data-input="o15-dgoal" data-arg="latencyLimit"></div><div class="field"><label class="label" for="o15-floor">${I("check-check", 14)}Correctness floor (%)</label><input class="input mono" id="o15-floor" type="number" min="0" max="100" step="5" value="${Math.round(d.goal.floor * 100)}" data-input="o15-dgoal" data-arg="floor"></div></div>` })}`;
const stepCandidates = (d) => {
	const focus = d.configs.find((c) => c.id === RC.val("focusCfg")) || d.configs[0];
	return `${RC.section({ title: "Candidates", icon: "layers", meta: `${d.configs.length} configurations`, body: `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row" style="padding:6px 8px;border-radius:8px;${c.id === focus.id ? "background:var(--surface-raised)" : ""}">${RC.cfgChip(c, i, { tag: c.id === d.baselineId ? "baseline" : "" })}<span class="grow"></span>${c.id === focus.id ? `<span class="small subtle">editing</span>` : btn({ label: "Edit", icon: "pencil", variant: "text", act: "ui-set", arg: "focusCfg", extra: { "data-value": c.id } })}${c.id === d.baselineId ? "" : RC.iconBtn({ icon: "flag", label: "Make baseline", act: "draft-baseline", arg: c.id })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${d.configs.length > 1 ? RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, tone: "danger" }) : ""}</div>`).join("")}</div>
	<div class="row wrap"><span class="small subtle">Add:</span>${RC.ARCHITECTURES.map((a) => btn({ label: a.short, icon: "plus", variant: "text", act: "o15-add", arg: a.id })).join("")}</div>
	<div class="row wrap"><span class="small subtle">Or start from:</span>${btn({ label: "All seven architectures", icon: "layers", variant: "text", act: "o15-preset", arg: "archs" })}${btn({ label: "top_k 3, 5, 8 of the first", icon: "list-ordered", variant: "text", act: "o15-preset", arg: "topk" })}</div>` })}
	${RC.section({ title: `Settings of ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) })}`;
};
const stepDataset = (d) => `${RC.section({ title: "Dataset", icon: "database", body: `<div class="choices">${RC.DATASETS.map((ds) => { const tags = {}; for (const c of RC.casesOf(ds.id)) tags[c.tag] = (tags[c.tag] || 0) + 1; return `<button type="button" class="choice" aria-pressed="${d.datasetId === ds.id}" data-act="o15-dataset" data-arg="${ds.id}"><span class="c-ico">${I("database", 16)}</span><span class="c-title">${esc(ds.name)} <span class="mono subtle">${ds.caseIds.length}</span></span><span class="c-desc">${Object.entries(tags).map(([t, n]) => `${n} ${esc(RC.TAGS[t].toLowerCase())}`).join(" · ")}</span></button>`; }).join("")}</div>` })}
	${RC.section({ title: "Name", icon: "tag", body: `${RC.input({ id: "o15-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Which pipeline ships for rail operations" })}${RC.input({ id: "o15-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Hybrid + rerank wins under 2 seconds." })}` })}`;
const stepReview = (d) => {
	const ests = d.configs.map((c, i) => ({ c, i, e: RC.estimate(c, d.datasetId) }));
	const over = d.goal.type === "latency" ? ests.filter((x) => x.e.latency_p50 > d.goal.latencyLimit) : [];
	return `${RC.section({ title: "Review", icon: "list-checks", body: `<dl class="kv"><dt>${I("gavel", 14)}Goal</dt><dd>${esc(GOALS.find((g) => g.id === d.goal.type).label)}: ${esc(goalText(d.goal))}</dd><dt>${I("layers", 14)}Candidates</dt><dd>${d.configs.length}</dd><dt>${I("database", 14)}Dataset</dt><dd>${esc(RC.DATASET[d.datasetId].name)} · ${RC.casesOf(d.datasetId).length} cases</dd><dt>${I("coins", 14)}Estimated spend</dt><dd class="mono">${fmt.cost(ests.reduce((a, x) => a + x.e.costTotal, 0))}</dd></dl>` })}
	${RC.section({ title: "Estimated latency per candidate", icon: "timer", meta: "quality is only known after the run", body: `${ests.map(({ c, i, e }) => `<div class="lat-row"><div>${RC.cfgChip(c, i)}</div>${RC.latencyBar(e.groupMeans, Math.max(...ests.map((x) => x.e.latency_p50), d.goal.latencyLimit))}<div class="num${d.goal.type === "latency" && e.latency_p50 > d.goal.latencyLimit ? " err" : ""}">${fmt.ms(e.latency_p50)}</div></div>`).join("")}${RC.latencyLegend()}${over.length ? RC.alert({ tone: "notice", title: `${over.length} candidate${over.length > 1 ? "s are" : " is"} likely over the ${fmt.ms(d.goal.latencyLimit)} limit`, body: "They still run, so the brief can show what the limit costs in quality." }) : ""}` })}`;
};
const newScreen = () => {
	const d = draftOf(); const step = d.step;
	const body = [stepGoal, stepCandidates, stepDataset, stepReview][step](d);
	const primary = step < 3 ? btn({ label: "Continue", iconEnd: "arrow-right", variant: "primary", act: "o15-step", arg: String(step + 1) }) : btn({ label: "Start", icon: "play", variant: "primary", act: "o15-launch", disabled: !d.configs.length });
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "gavel", title: "New decision", sub: "Say what decides the winner, pick the candidates, and run them on one dataset." })}
	<div class="stepbar"><div class="sb-steps">${STEPS.map((s, i) => `<button type="button" class="sb-step${i < step ? " done" : ""}"${i === step ? ' aria-current="step"' : ""} data-act="o15-step" data-arg="${i}"><span class="n">${i < step ? I("check", 12) : i + 1}</span>${s}</button>`).join("")}</div><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${step > 0 ? btn({ label: "Back", icon: "arrow-left", variant: "quiet", act: "o15-step", arg: String(step - 1) }) : ""}${primary}</div></div>
	${body}` };
};

// ---------------------------------------------------------------- Brief (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const rows = rowsOf(exp); const goal = goalOf(exp.id);
	const actions = `${rows.length ? btn({ label: "Copy brief", icon: "copy", variant: "secondary", act: "o15-copy", arg: exp.id }) : ""}${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "quiet", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "gavel", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} candidates · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const goalBar = `<div class="o15-goalbar"><div class="field"><span class="label">${I("gavel", 14)}Goal</span><div class="seg" role="group" aria-label="Goal">${GOALS.map((g) => `<button type="button" aria-pressed="${goal.type === g.id}" data-act="o15-goal-type" data-arg="${exp.id}|${g.id}">${I(g.icon, 13)}${esc(g.label)}</button>`).join("")}</div></div><div class="field"><label class="label" for="o15-dl">${I("timer", 14)}Latency limit (ms)</label><input class="input mono" id="o15-dl" type="number" min="200" step="100" value="${goal.latencyLimit}" data-change="o15-goal-field" data-arg="${exp.id}|latencyLimit"></div><div class="field"><label class="label" for="o15-df">${I("check-check", 14)}Floor (%)</label><input class="input mono" id="o15-df" type="number" min="0" max="100" step="5" value="${Math.round(goal.floor * 100)}" data-change="o15-goal-field" data-arg="${exp.id}|floor"></div></div>`;
	if (!rows.length) return { title: exp.name, html: `${head}${error}${goalBar}<p class="o15-verdict none">The brief is written when the first results arrive.</p><div class="grid12">${RC.panel({ title: "Progress", icon: "activity", body: RC.liveLanes(exp) })}</div>` };
	const v = verdict(exp, rows, goal);
	const d = decide(rows, goal); const winnerId = d.winner?.cfg.id;
	const goalsTable = `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Goal</th><th>Winner</th><th class="end">Value</th><th>Runner-up</th><th class="end">Margin</th></tr></thead><tbody>${goalRows(rows, goal).map((g) => { const w = g.d.sorted[0]; const r = g.d.sorted[1]; const dl = w && r ? RC.delta(g.metric, r.agg[g.metric], w.agg[g.metric]) : null; return `<tr><td><span class="row" style="gap:6px">${I(g.icon, 14, "subtle")}${esc(g.label)}</span></td><td>${w ? RC.cfgChip(w.cfg, w.i) : `<span class="err small">no configuration qualifies</span>`}</td><td class="end mono best">${w ? RC.metricFmt(g.metric, w.agg[g.metric]) : "-"}</td><td class="small">${r ? `${esc(nameOf(r.cfg))} <span class="mono subtle">${RC.metricFmt(g.metric, r.agg[g.metric])}</span>` : `<span class="subtle">-</span>`}</td><td class="end mono ${dl ? dl.cls : ""}">${dl ? dl.text : "-"}</td></tr>`; }).join("")}</tbody></table></div>`;
	const why = rows.filter((r) => r.cfg.id !== winnerId).map((r) => {
		const c = mainCause(r.agg); const s = slowStep(r.agg);
		const gap = d.winner ? RC.delta(d.metric, d.winner.agg[d.metric], r.agg[d.metric]) : null;
		const excluded = goal.type === "latency" && r.agg.latency_p50 > goal.latencyLimit ? `over the ${fmt.ms(goal.latencyLimit)} limit at ${fmt.ms(r.agg.latency_p50)}` : goal.type === "cost" && r.agg.correctness < goal.floor ? `under the ${RC.fmt.pct(goal.floor)} floor at ${RC.fmt.pct(r.agg.correctness)}` : null;
		return `<div class="o15-why"><div class="row">${RC.cfgChip(r.cfg, r.i)}<span class="grow"></span>${excluded ? `<span class="tag err">${esc(excluded)}</span>` : gap ? `<span class="mono small ${gap.cls}">${gap.text} vs winner</span>` : ""}</div><div class="small">${c ? `<span class="err">${I(RC.CAUSES[c.kind].icon, 12)} ${esc(RC.CAUSES[c.kind].label)}</span> in ${c.n} of ${r.agg.n} cases. <span class="subtle">Fix: ${esc(RC.CAUSES[c.kind].fix)}.</span>` : "No failed case."}</div><div class="small subtle">${I("clock", 12)} Most time in <span class="mono">${esc(s[0])}</span>: ${fmt.ms(s[1])} of ${fmt.ms(r.agg.latency_mean)} mean per case.</div></div>`;
	}).join("");
	const tags = Object.keys(RC.TAGS).filter((t) => rows.some((r) => r.agg.byTag[t]));
	const perTag = `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Question type</th><th>Winner</th><th class="end">Correct</th><th>Runner-up</th></tr></thead><tbody>${tags.map((t) => { const s = rows.filter((r) => r.agg.byTag[t]).sort((a, b) => b.agg.byTag[t].correctness - a.agg.byTag[t].correctness || a.agg.byTag[t].latency_p50 - b.agg.byTag[t].latency_p50); return `<tr><td>${esc(RC.TAGS[t])} <span class="mono subtle">${s[0].agg.byTag[t].n}</span></td><td>${RC.cfgChip(s[0].cfg, s[0].i)}</td><td class="end mono best">${RC.fmt.pct(s[0].agg.byTag[t].correctness)}</td><td class="small">${s[1] ? `${esc(nameOf(s[1].cfg))} <span class="mono subtle">${RC.fmt.pct(s[1].agg.byTag[t].correctness)}</span>` : `<span class="subtle">-</span>`}</td></tr>`; }).join("")}</tbody></table></div>`;
	const risks = risksOf(exp, rows, goal).map((k) => `<div class="o15-risk">${I(k.icon, 16, k.err ? "err" : "subtle")}<span>${esc(k.text)}</span></div>`).join("");
	return { title: exp.name, html: `${head}${error}${goalBar}
	<p class="o15-verdict${v.none ? " none" : ""}" aria-live="polite">${v.text}</p>
	${exp.hypothesis ? `<p class="lede" style="margin:-8px 0 20px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}
	<div class="grid12">
		${RC.panel({ cls: "span7", title: "Goals", icon: "gavel", body: goalsTable })}
		${RC.panel({ cls: "span5", title: "Risks", icon: "triangle-alert", body: risks })}
		${RC.panel({ cls: "span7", title: "Why the others lose", icon: "circle-alert", body: why || `<p class="subtle" style="margin:0">Only one candidate has results.</p>` })}
		${RC.panel({ cls: "span5", title: "Winners per question type", icon: "layout-grid", body: perTag })}
		${RC.panel({ title: "Evidence", icon: "trophy", actions: `<span class="small subtle">deltas against the baseline</span>`, body: RC.scoreboard(exp, { baselineDeltas: true }) })}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runDecision = (run) => { const fin = run.configs.filter((c) => run.elapsed >= run.results[c.id].latency); const ok = fin.filter((c) => run.results[c.id].correct).sort((a, b) => run.results[a.id].latency - run.results[b.id].latency); return { fin, ok, best: ok[0] || null }; };
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question, several configurations, and a short brief on which one to trust.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o15-runs", columns: [...RC.runColumns(), { key: "use", label: "Use", icon: "gavel", render: (r) => { const d = runDecision(r); return r.status !== "completed" ? `<span class="subtle small">waiting</span>` : d.best ? `<span class="small strong">${esc(nameOf(d.best))}</span>` : `<span class="small err">none correct</span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its brief.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and get a short brief on which configuration answers it best.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[5].q, configs: [RC.newConfig("simple"), RC.newConfig("evidence_judge")], baselineId: null }));
const newRunScreen = () => {
	const d = runDraft(); const archs = new Set(d.configs.map((c) => c.arch));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question; the brief says which configuration to trust with it." })}
	<div class="stepbar"><span class="mono small">${d.configs.length} candidates</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run question", icon: "play", variant: "primary", act: "o15-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o15-q", label: "Question", icon: "message-square", value: d.question, act: "o15-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 5 === 0).map((c) => btn({ label: `${c.q.slice(0, 40)}...`, icon: "corner-down-right", variant: "text", small: true, act: "o15-pick-q", arg: c.id })).join("")}</div>` })}
	${RC.section({ title: "Candidates", icon: "layers", meta: "each with its defaults", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${archs.has(a.id)}" data-act="o15-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>${d.configs.length ? "" : RC.alert({ title: "Pick at least one candidate", body: "A run needs one configuration to answer the question." })}` })}` };
};

// ---------------------------------------------------------------- Run brief (level 2)
const runBrief = (run, html = true) => {
	const { fin, ok, best } = runDecision(run); const s = (t) => (html ? `<span class="brand">${esc(t)}</span>` : t);
	if (fin.length < run.configs.length) return { pending: true, text: `The brief is written when every candidate answers (${fin.length} of ${run.configs.length} so far).` };
	if (!best) { const causes = {}; for (const c of fin) { const k = run.results[c.id].cause?.kind; if (k) causes[k] = (causes[k] || 0) + 1; } const top = Object.entries(causes).sort((a, b) => b[1] - a[1])[0]; return { none: true, text: `No candidate answered correctly.${top ? ` Most common cause: ${RC.CAUSES[top[0]].label.toLowerCase()}. Fix: ${RC.CAUSES[top[0]].fix.toLowerCase()}.` : ""}` }; }
	const others = fin.filter((c) => c.id !== best.id);
	const slower = ok.filter((c) => c.id !== best.id);
	const wrong = others.filter((c) => !run.results[c.id].correct);
	const parts = [`Use ${s(nameOf(best))} for this question: correct in ${fmt.ms(run.results[best.id].latency)} for ${fmt.cost(run.results[best.id].cost)}.`];
	if (slower.length) parts.push(`${slower.length} other candidate${slower.length > 1 ? "s were" : " was"} also correct but slower, the next by ${fmt.ms(run.results[slower[0].id].latency - run.results[best.id].latency)}.`);
	for (const c of wrong) parts.push(`${html ? esc(nameOf(c)) : nameOf(c)} was wrong: ${RC.CAUSES[run.results[c.id].cause.kind].label.toLowerCase()}.`);
	return { text: parts.join(" ") };
};
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const b = runBrief(run);
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "gavel", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: `${b.pending ? "" : btn({ label: "Copy brief", icon: "copy", variant: "secondary", act: "o15-copy-run", arg: run.id })}${RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" })}` })}
	<p class="o15-verdict${b.none || b.pending ? " none" : ""}" aria-live="polite">${b.text}</p>
	<div class="grid12">
		${RC.panel({ title: "Candidates", icon: "layers", body: run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const fin = run.elapsed >= r.latency; return `<div class="o15-why"><div class="row">${RC.cfgChip(cfg, i)}<span class="grow"></span>${fin ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)} · ${fmt.cost(r.cost)} · ${r.sentCount} passages</span>${btn({ label: "Trace", icon: "activity", variant: "text", act: "o15-run-trace", arg: `${run.id}|${cfg.id}` })}` : RC.pill("running", "Answering")}</div>${fin ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small"><span class="err">${esc(RC.CAUSES[r.cause.kind].label)}.</span> <span class="subtle">${esc(r.cause.detail)}</span></div>` : ""}` : RC.progress(Math.min(1, run.elapsed / r.latency))}</div>`; }).join("") })}
	</div>` };
};

RC.option({
	n: N, name: "Decision brief", idea: "The result is written as a decision: the winner per goal, the evidence, and why the others lose.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o15-step": (el) => { RC.draft.step = Number(el.dataset.arg); RC.render(); document.getElementById("workspace")?.scrollTo?.(0, 0); },
		"o15-dgoal-type": (el) => { RC.draft.goal.type = el.dataset.arg; RC.render(); },
		"o15-add": (el) => { const c = RC.newConfig(el.dataset.arg); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
		"o15-preset": (el) => { const d = RC.draft; if (el.dataset.arg === "archs") d.configs = RC.ARCHITECTURES.map((a) => RC.newConfig(a.id)); else { const base = d.configs[0]; if (!("top_k" in base.params)) return RC.toast("The first candidate has no top_k. Pick another architecture first."); d.configs = [3, 5, 8].map((k) => RC.cloneConfig(base, { params: { top_k: k } })); } d.baselineId = d.configs[0].id; RC.render(); },
		"o15-dataset": (el) => { RC.draft.datasetId = el.dataset.arg; RC.render(); },
		"o15-launch": () => { const d = RC.draft; if (!d.configs.length) return RC.toast("Add a candidate first."); const exp = RC.createExperiment({ name: d.name.trim() || `Decision: ${GOALS.find((g) => g.id === d.goal.type).label.toLowerCase()}`, datasetId: d.datasetId, configs: d.configs, baselineId: d.baselineId, hypothesis: d.hypothesis }); RC.ui.vals[`o15-goal-${exp.id}`] = { ...d.goal }; RC.draft = null; RC.go("experiments/detail", { id: exp.id }); },
		"o15-goal-type": (el) => { const [expId, type] = el.dataset.arg.split("|"); RC.set(`o15-goal-${expId}`, { ...goalOf(expId), type }); },
		"o15-copy": (el) => { const exp = RC.experiment(el.dataset.arg); copy(briefText(exp, rowsOf(exp), goalOf(exp.id))); },
		"o15-copy-run": (el) => { const run = RC.run(el.dataset.arg); const lines = [`Run brief: ${run.question}`, `Expected: ${RC.CASE[run.caseId].expected}`, "", runBrief(run, false).text, "", ...run.configs.map((cfg) => { const r = run.results[cfg.id]; return `- ${nameOf(cfg)}: ${r.correct ? "correct" : "wrong"}, ${fmt.ms(r.latency)}, ${fmt.cost(r.cost)}. ${r.cause ? r.cause.detail : ""}`.trim(); })]; copy(lines.join("\n")); },
		"o15-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o15-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.configs = d.configs.some((c) => c.arch === a) ? d.configs.filter((c) => c.arch !== a) : [...d.configs, RC.newConfig(a)]; RC.render(); },
		"o15-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); if (!d.configs.length) return RC.toast("Pick at least one candidate."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o15-run-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: {
		"o15-dgoal": (el) => { const v = Number(el.value); if (Number.isNaN(v) || el.value === "") return; RC.draft.goal[el.dataset.arg] = el.dataset.arg === "floor" ? RC.clamp(v, 0, 100) / 100 : Math.max(1, v); },
		"o15-goal-field": (el) => { const [expId, field] = el.dataset.arg.split("|"); const v = Number(el.value); if (Number.isNaN(v) || el.value === "") return; RC.set(`o15-goal-${expId}`, { ...goalOf(expId), [field]: field === "floor" ? RC.clamp(v, 0, 100) / 100 : Math.max(1, v) }); },
		"o15-question": (el) => { RC.draft.question = el.value; },
	},
});
})();
