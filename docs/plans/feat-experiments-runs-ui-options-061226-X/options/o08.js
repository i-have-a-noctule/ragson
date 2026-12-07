/* Option 08: Variant stack. A baseline plus a stack of one-change variants, like commits; each shows its own delta. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 8;
const FIELDS = {
	index: { label: "Index (chunking)", icon: "layout-grid", options: () => RC.INDEXES.map((x) => ({ id: x.id, label: x.label })) },
	answerModel: { label: "Answer model", icon: "cpu", options: () => RC.ANSWER_MODELS.map((m) => ({ id: m.id, label: m.label })) },
	embeddingModel: { label: "Embedding model", icon: "binary", options: () => RC.EMBEDDING_MODELS.map((m) => ({ id: m.id, label: m.label })) },
};
if (!document.getElementById("o8-style")) {
	const s = document.createElement("style"); s.id = "o8-style";
	s.textContent = `.o8-stack{display:grid;gap:0}
.o8-commit{display:grid;grid-template-columns:24px minmax(0,1fr);gap:12px;position:relative;padding:10px 0}
.o8-commit::before{content:"";position:absolute;left:11px;top:0;bottom:0;width:1.5px;background:var(--border-strong)}
.o8-commit:first-child::before{top:20px}.o8-commit:last-child::before{bottom:calc(100% - 20px)}
.o8-dot{width:12px;height:12px;border-radius:50%;margin:6px 0 0 6px;background:var(--surface-canvas);box-shadow:inset 0 0 0 2px var(--accent-brand);position:relative}
.o8-commit.base .o8-dot{background:var(--accent-brand)}
.o8-body{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
.o8-body .field{min-width:180px}
.o8-ladder{display:grid;grid-template-columns:minmax(200px,2fr) minmax(140px,1.3fr) minmax(140px,1.3fr) 92px minmax(160px,1.4fr) auto;gap:10px 14px;align-items:center;font-size:13px}
.o8-ladder>.o8-line{grid-column:1/-1;height:1px;background:var(--border-hairline)}
.o8-div{display:grid;grid-template-columns:1fr 1fr;align-items:center;height:16px;position:relative}
.o8-div::after{content:"";position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:var(--border-strong)}
.o8-half{display:flex;height:10px}.o8-half.left{justify-content:flex-end}
.o8-bar{height:100%;border-radius:2px;min-width:2px}.o8-bar.good{background:var(--accent-brand)}.o8-bar.bad{background:var(--status-error)}
@media (max-width:1100px){.o8-ladder{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.o8-ladder .o8-head{display:none}}`;
	document.head.appendChild(s);
}

// ---------------------------------------------------------------- the stack model
const fieldLabel = (f) => FIELDS[f]?.label ?? RC.PARAMS[f].label;
const fieldsOf = (base) => [...Object.keys(base.params), ...Object.keys(FIELDS)];
const baseValue = (base, f) => (FIELDS[f] ? base[f] : base.params[f]);
const valueText = (f, v) => (FIELDS[f] ? FIELDS[f].options().find((o) => o.id === v)?.label ?? String(v) : RC.paramFmt(f, v));
const suggest = (base, f) => {
	if (FIELDS[f]) { const opts = FIELDS[f].options(); const i = opts.findIndex((o) => o.id === base[f]); return opts[(i + 1) % opts.length].id; }
	const p = RC.PARAMS[f]; const v = base.params[f];
	if (p.bool) return !v;
	let next = RC.clamp(Math.round((v === 0 ? p.step * 4 : v * 1.6) / p.step) * p.step, p.min, p.max);
	if (p.decimals) next = Math.round(next * 100) / 100;
	return next !== v ? next : RC.clamp(v - p.step, p.min, p.max);
};
const apply = (base, v) => (FIELDS[v.field] ? RC.cloneConfig(base, { [v.field]: v.value }) : RC.cloneConfig(base, { params: { [v.field]: v.value } }));
const problems = (d) => d.variants.map((v, i) => { if (v.value === baseValue(d.base, v.field)) return "no change from the baseline"; if (d.variants.findIndex((o) => o.field === v.field && o.value === v.value) !== i) return "same change as another variant"; return null; });
const derive = (d) => { d.configs = [d.base, ...d.variants.map((v) => apply(d.base, v))]; d.baselineId = d.base.id; };
const newDraft = (extra) => {
	const pre = RC.val("o8-prefill", null);
	let base = RC.newConfig("hybrid_rerank"); let from = null;
	if (pre) { base = RC.newConfig(pre.arch, { index: pre.index, answerModel: pre.answerModel, embeddingModel: pre.embeddingModel, params: pre.params }); from = pre.from; delete RC.ui.vals["o8-prefill"]; }
	const variants = pre ? [] : [{ id: RC.uid("var"), field: "top_k", value: 8 }, { id: RC.uid("var"), field: "index", value: "concept" }, { id: RC.uid("var"), field: "answerModel", value: "claude-haiku-4-5" }];
	if (pre) { const f = fieldsOf(base)[0]; variants.push({ id: RC.uid("var"), field: f, value: suggest(base, f) }); }
	return { name: "", datasetId: "ds-rail", base, variants, configs: [], baselineId: null, hypothesis: "", extraConfigs: [base], from, ...extra };
};
const deltaCell = (d, v) => {
	const b = RC.estimate(d.base, "ds-smoke"); const e = RC.estimate(apply(d.base, v), "ds-smoke");
	const dl = RC.delta("latency_p50", b.latency_p50, e.latency_p50); const dc = RC.delta("cost", b.cost, e.cost);
	return `<span class="mono small ${dl.cls}">${dl.text}</span> <span class="mono small ${dc.cls}">${dc.text}</span>`;
};
const valueControl = (d, v) => {
	if (FIELDS[v.field]) return RC.select({ id: `o8-val-${v.id}`, label: "New value", icon: "pencil", value: v.value, options: FIELDS[v.field].options(), act: "o8-vvalue-sel", arg: v.id });
	const p = RC.PARAMS[v.field];
	if (p.bool) return RC.select({ id: `o8-val-${v.id}`, label: "New value", icon: "pencil", value: v.value ? "on" : "off", options: [{ id: "on", label: "on" }, { id: "off", label: "off" }], act: "o8-vvalue-sel", arg: v.id });
	return `<div class="field"><label class="label" for="o8-val-${v.id}">${I("pencil", 14)}New value</label><input class="input mono" id="o8-val-${v.id}" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${v.value}" data-input="o8-vvalue" data-arg="${v.id}" style="width:120px"></div>`;
};
const problemText = (p) => (p ? `<span class="small err">${I("circle-alert", 12)} ${esc(p)}</span>` : "");
/** Refresh the problem lines and the primary button in place, so a click on the button is never lost to a render. */
const refreshProblems = (d) => {
	const probs = problems(d);
	d.variants.forEach((v, i) => RC.patch(`o8-p-${v.id}`, problemText(probs[i])));
	const primary = document.querySelector('[data-act="o8-launch"], [data-act="o8-run"]');
	if (primary) primary.disabled = probs.some(Boolean) || !d.variants.length;
};
const stackHtml = (d) => {
	const probs = problems(d);
	return `<div class="o8-stack"><div class="o8-commit base"><span class="o8-dot"></span><div class="o8-body"><span class="strong">Baseline</span><span class="mono small subtle">${esc(RC.cfgName(d.base))}</span><span class="small subtle">est. ${fmt.ms(RC.estimate(d.base, "ds-smoke").latency_p50)} p50</span></div></div>
	${d.variants.map((v, i) => `<div class="o8-commit"><span class="o8-dot"></span><div class="stack gap4"><div class="o8-body"><span class="strong" style="min-width:76px">Variant ${i + 1}</span>
		${RC.select({ id: `o8-field-${v.id}`, label: "Change", icon: "git-commit-horizontal", value: v.field, options: fieldsOf(d.base).map((f) => ({ id: f, label: fieldLabel(f) })), act: "o8-vfield", arg: v.id })}
		<span class="small subtle" style="align-self:end;padding-bottom:12px">from <span class="mono">${esc(valueText(v.field, baseValue(d.base, v.field)))}</span> to</span>
		${valueControl(d, v)}
		<div class="field"><span class="label">${I("timer", 14)}Est. latency and cost</span><span id="o8-d-${v.id}" style="height:40px;display:flex;align-items:center;gap:8px">${deltaCell(d, v)}</span></div>
		<span class="grow"></span>${RC.iconBtn({ icon: "trash-2", label: "Remove variant", act: "o8-remove", arg: v.id })}</div>
		<span id="o8-p-${v.id}">${problemText(probs[i])}</span></div></div>`).join("")}</div>
	<div class="row">${btn({ label: "Add variant", icon: "plus", variant: "secondary", act: "o8-add" })}<span class="small subtle">Each variant changes exactly one setting of the baseline. Estimates use the smoke set.</span></div>`;
};
const baselineSection = (d) => RC.section({ title: "Baseline", icon: "flag", meta: d.from ? `<span class="tag brand">from ${esc(d.from)}</span>` : "", body: `<div style="max-width:320px">${RC.select({ id: "o8-arch", label: "Architecture", icon: "sliders-horizontal", value: d.base.arch, options: RC.ARCHITECTURES, act: "o8-base-arch" })}</div>${RC.configEditor(d.base, { lockArch: true })}` });

// ---------------------------------------------------------------- Experiments (level 1)
const bestVariant = (e) => { const base = RC.expAgg(e, e.baselineId); if (!base) return null; return e.configs.filter((c) => c.id !== e.baselineId).map((c) => ({ c, a: RC.expAgg(e, c.id) })).filter((x) => x.a).map((x) => ({ ...x, d: x.a.correctness - base.correctness })).sort((a, b) => b.d - a.d)[0] || null; };
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "A baseline plus one-change variants. Each variant shows what its single change did.", actions: btn({ label: "New stack", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o8-exps", columns: [...RC.expColumns(), { key: "lift", label: "Best change", icon: "git-commit-horizontal", end: true, sort: (e) => bestVariant(e)?.d ?? -9, render: (e) => { const b = bestVariant(e); if (!b) return `<span class="subtle">-</span>`; const dl = RC.delta("correctness", 0, b.d); return `<div class="stack gap4" style="justify-items:end"><span class="mono ${dl.cls}">${dl.text}</span><span class="small subtle">${esc(RC.diffConfigs(e.configs.find((c) => c.id === e.baselineId), b.c).map((x) => `${x.label} ${x.to}`).join(", "))}</span></div>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Best change: the variant with the largest correctness gain over its baseline.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "git-commit-horizontal", title: "No stacks yet", text: "Start from a baseline and add variants that each change one setting.", action: btn({ label: "New stack", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New stack (level 2)
const newScreen = () => {
	const d = RC.ensureDraft(() => newDraft()); derive(d);
	const bad = problems(d).some(Boolean) || !d.variants.length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "git-commit-horizontal", title: "New stack", sub: "Set the baseline, then stack variants that change one setting each." })}
	<div class="stepbar"><span class="strong">Baseline + ${d.variants.length} variants × ${RC.casesOf(d.datasetId).length} cases</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run baseline and ${d.variants.length} variants`, icon: "play", variant: "primary", act: "o8-launch", disabled: bad })}</div></div>
	${d.from ? RC.alert({ tone: "notice", title: "Baseline copied from a variant", body: `The new baseline is ${esc(d.from)}. Add the next changes to try on top of it.` }) : ""}
	${baselineSection(d)}
	${RC.section({ title: "Variants", icon: "git-commit-horizontal", meta: `${d.variants.length} one-change variants`, body: `<div id="o8-stack">${stackHtml(d)}</div>` })}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o8-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `${d.variants.length} changes on ${RC.ARCH[d.base.arch].label}` })}${RC.select({ id: "o8-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>${RC.input({ id: "o8-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Concept chunks help more than a bigger top_k." })}` })}` };
};

// ---------------------------------------------------------------- Delta ladder (level 2)
const diverging = (value, scale, goodWhenPositive) => {
	const w = Math.min(50, (Math.abs(value) / scale) * 50) * 2; const good = goodWhenPositive ? value > 0 : value < 0;
	const bar = `<span class="o8-bar ${good ? "good" : "bad"}" style="width:${w}%"></span>`;
	return `<div class="o8-div"><div class="o8-half left">${value < 0 ? bar : ""}</div><div class="o8-half">${value > 0 ? bar : ""}</div></div>`;
};
const causeShift = (baseAgg, agg) => {
	const kinds = [...new Set([...Object.keys(baseAgg.causes), ...Object.keys(agg.causes)])];
	const shifts = kinds.map((k) => ({ k, d: (agg.causes[k] || 0) - (baseAgg.causes[k] || 0) })).filter((x) => x.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 2);
	return shifts.length ? shifts.map((x) => `<span class="tag ${x.d < 0 ? "brand" : "err"}" title="${esc(RC.CAUSES[x.k].label)}">${x.d > 0 ? "+" : "-"}${Math.abs(x.d)} ${esc(RC.CAUSES[x.k].label.toLowerCase())}</span>`).join(" ") : `<span class="small subtle">same causes</span>`;
};
const ladderHtml = (exp) => {
	const base = exp.configs.find((c) => c.id === exp.baselineId) || exp.configs[0]; const baseAgg = RC.expAgg(exp, base.id);
	const sortBy = RC.val("o8-sort", "order");
	let rows = exp.configs.filter((c) => c !== base).map((c) => { const agg = RC.expAgg(exp, c.id); const ok = agg && baseAgg; return { c, i: exp.configs.indexOf(c), agg, dq: ok ? agg.correctness - baseAgg.correctness : null, dl: ok ? agg.latency_p50 - baseAgg.latency_p50 : null, pair: ok ? RC.pairCases(exp, base.id, c.id) : null }; });
	if (sortBy === "quality") rows = [...rows].sort((a, b) => (b.dq ?? -9) - (a.dq ?? -9));
	if (sortBy === "latency") rows = [...rows].sort((a, b) => (a.dl ?? 9e9) - (b.dl ?? 9e9));
	const qScale = Math.max(0.05, ...rows.map((r) => Math.abs(r.dq ?? 0))); const lScale = Math.max(50, ...rows.map((r) => Math.abs(r.dl ?? 0)));
	const head = `<span class="caption o8-head">Change against the baseline</span><span class="caption o8-head">Correctness</span><span class="caption o8-head">Latency p50</span><span class="caption o8-head">Fixed / broken</span><span class="caption o8-head">Failure causes</span><span></span>`;
	const baseRow = `<div class="row" style="gap:6px">${RC.cfgChip(base, exp.configs.indexOf(base), { tag: "baseline" })}</div><span class="mono">${baseAgg ? RC.fmt.pct(baseAgg.correctness) : "-"}</span><span class="mono">${baseAgg ? fmt.ms(baseAgg.latency_p50) : "-"}</span><span></span><span></span><span></span>`;
	return `<div class="o8-ladder">${head}<div class="o8-line"></div>${baseRow}${rows.map((r) => {
		const diff = RC.diffConfigs(base, r.c);
		const label = `<div class="stack gap4"><div class="row wrap" style="gap:4px"><span class="swatch" style="background:${RC.seriesColor(r.i)}"></span>${RC.diffTags(base, r.c)}</div>${diff.length > 1 ? `<span class="small subtle">${diff.length} changes at once: the effect is not isolated</span>` : ""}</div>`;
		if (r.dq == null) return `<div class="o8-line"></div>${label}<span class="skel"></span><span class="skel"></span><span></span><span class="small subtle">${exp.results[r.c.id].length} cases done</span><span></span>`;
		const q = RC.delta("correctness", 0, r.dq); const l = RC.delta("latency_p50", 0, r.dl);
		return `<div class="o8-line"></div>${label}<div class="stack gap4">${diverging(r.dq, qScale, true)}<span class="mono small ${q.cls}">${q.text}</span></div><div class="stack gap4">${diverging(r.dl, lScale, false)}<span class="mono small ${l.cls}">${l.text}</span></div><span class="mono small"><span class="delta-up">+${r.pair.fixed.length}</span> / <span class="delta-down">-${r.pair.broken.length}</span></span><span class="row wrap" style="gap:4px">${causeShift(RC.expAgg(exp, exp.baselineId), r.agg)}</span>${btn({ label: "Use as baseline", icon: "git-branch", iconEnd: "arrow-right", variant: "text", act: "o8-rebase", arg: `${exp.id}|${r.c.id}` })}`;
	}).join("")}</div>`;
};
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const base = exp.configs.find((c) => c.id === exp.baselineId) || exp.configs[0]; const baseAgg = RC.expAgg(exp, base.id);
	const variants = exp.configs.filter((c) => c !== base).map((c) => ({ c, a: RC.expAgg(exp, c.id) })).filter((x) => x.a && baseAgg);
	const best = [...variants].sort((a, b) => b.a.correctness - a.a.correctness)[0];
	const speed = variants.filter((x) => x.a.correctness >= baseAgg.correctness).sort((a, b) => a.a.latency_p50 - b.a.latency_p50)[0];
	const short = (c) => RC.diffConfigs(base, c).map((x) => `${x.label} ${x.to}`).join(", ");
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const bq = best ? RC.delta("correctness", baseAgg.correctness, best.a.correctness) : null;
	const sl = speed ? RC.delta("latency_p50", baseAgg.latency_p50, speed.a.latency_p50) : null;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "git-commit-horizontal", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · baseline + ${exp.configs.length - 1} variants · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${exp.hypothesis ? `<p class="lede" style="margin:12px 0 16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}
	${RC.tiles([
		{ icon: "flag", label: "Baseline correctness", value: baseAgg ? RC.fmt.pct(baseAgg.correctness) : "-", note: `${esc(RC.cfgName(base))}` },
		{ icon: "trophy", label: "Best change", value: bq ? `<span class="${bq.cls}">${bq.text}</span>` : "-", note: best ? esc(short(best.c)) : "waiting for results" },
		{ icon: "zap", label: "Fastest without a loss", value: sl ? `<span class="${sl.cls}">${sl.text}</span>` : "-", note: speed ? esc(short(speed.c)) : "no variant keeps the correctness" },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "the ladder fills in live" : `${fmt.cost(exp.configs.reduce((a, c) => a + (RC.expAgg(exp, c.id)?.costTotal || 0), 0))} spent` },
	])}
	<div class="grid12">
		${RC.panel({ title: "What each change did", icon: "git-commit-horizontal", actions: RC.seg("o8-sort", [{ id: "order", label: "Stack order" }, { id: "quality", label: "Best correctness" }, { id: "latency", label: "Fastest" }], RC.val("o8-sort", "order"), "Sort variants"), body: `${ladderHtml(exp)}<div class="small subtle">Bars grow from the baseline: violet is better, coral is worse. Fixed and broken count the cases that changed verdict.</div>` })}
		${RC.panel({ cls: "span7", title: "Scoreboard against the baseline", icon: "trophy", body: RC.scoreboard(exp, { baselineDeltas: true }) })}
		${RC.panel({ cls: "span5", title: "Latency by stage", icon: "clock", body: `${RC.latencyRows(exp.configs.map((c, i) => ({ label: RC.cfgChip(c, i), groupMeans: RC.expAgg(exp, c.id)?.groupMeans || {} })))}${RC.latencyLegend()}` })}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">column 1 is the baseline · select a mark for its trace</span>`, body: RC.caseMatrix(exp, { configs: [base, ...exp.configs.filter((c) => c !== base)] }) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const fixedCount = (r) => { if (r.status !== "completed" || r.configs.length < 2) return null; const b = r.results[r.configs[0].id]; return b.correct ? 0 : r.configs.slice(1).filter((c) => r.results[c.id].correct).length; };
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question on a baseline and its one-change variants.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o8-runs", columns: [...RC.runColumns(), { key: "fixed", label: "Fixed by a variant", icon: "git-commit-horizontal", end: true, sort: (r) => fixedCount(r) ?? -1, render: (r) => { const n = fixedCount(r); return n == null ? `<span class="subtle">-</span>` : `<span class="mono">${n}</span>`; } }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "The first configuration of a run is its baseline.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question to a baseline and a few one-change variants.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => newDraft({ question: RC.CASES[12].q })); derive(d);
	const bad = problems(d).some(Boolean);
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question to the baseline and each of its variants." })}
	<div class="stepbar"><span class="strong">Baseline + ${d.variants.length} variants</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run question", icon: "play", variant: "primary", act: "o8-run", disabled: bad })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o8-q", label: "Question", icon: "message-square", value: d.question, act: "o8-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 1).map((c) => btn({ label: `${c.q.slice(0, 40)}...`, icon: "corner-down-right", variant: "text", small: true, act: "o8-pick-q", arg: c.id })).join("")}</div>` })}
	${baselineSection(d)}
	${RC.section({ title: "Variants", icon: "git-commit-horizontal", body: `<div id="o8-stack">${stackHtml(d)}</div>` })}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const max = RC.runLatency(run); const base = run.configs[0]; const br = run.results[base.id];
	const done = (cfg) => run.elapsed >= run.results[cfg.id].latency;
	const rows = run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const ok = done(cfg); const dl = i && ok && done(base) ? RC.delta("latency_p50", br.latency, r.latency) : null; const flip = i && ok && done(base) && r.correct !== br.correct ? (r.correct ? `<span class="tag brand">fixed</span>` : `<span class="tag err">broken</span>`) : ""; return `<tr><td><div class="row wrap" style="gap:4px"><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${i ? RC.diffTags(base, cfg) : `<span class="tag brand">baseline</span> <span class="mono small">${esc(RC.cfgName(cfg))}</span>`}</div></td><td>${ok ? `${RC.pill(r.correct ? "pass" : "fail")} ${flip}` : RC.pill("running", "Answering")}</td><td class="end mono">${ok ? fmt.ms(r.latency) : "-"}${dl ? `<div class="small ${dl.cls}">${dl.text}</div>` : ""}</td><td class="end mono">${ok ? r.sentCount : "-"}</td><td class="end">${ok ? RC.iconBtn({ icon: "activity", label: "Open trace", act: "o8-run-trace", arg: cfg.id }) : ""}</td></tr>`; }).join("");
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: "Baseline and variants", icon: "git-commit-horizontal", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, max))} / ${fmt.ms(max)}</span>`, body: `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Change</th><th>Verdict</th><th class="end">Latency</th><th class="end">Passages sent</th><th class="end"></th></tr></thead><tbody>${rows}</tbody></table></div>` })}
		${RC.panel({ cls: "span7", title: "Stages on one time axis", icon: "activity", body: `${run.configs.map((cfg, i) => `<div class="stack gap4" style="padding:6px 0"><div class="row">${RC.cfgChip(cfg, i, { tag: i ? "" : "baseline" })}</div>${RC.waterfall(run.results[cfg.id], { elapsed: run.elapsed, max })}</div>`).join('<div class="hr"></div>')}${RC.latencyLegend()}` })}
		${RC.panel({ cls: "span5", title: "Answers", icon: "message-square", body: run.configs.map((cfg, i) => { const r = run.results[cfg.id]; return done(cfg) ? `<div class="stack gap4"><div class="row">${RC.cfgChip(cfg, i)}${RC.causeBadge(r.cause)}</div><blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote></div>` : `<div class="row">${RC.cfgChip(cfg, i)}${RC.pill("running", "Answering")}</div>`; }).join('<div class="hr"></div>') })}
	</div>` };
};

// ---------------------------------------------------------------- registration
const findVar = (id) => RC.draft.variants.find((v) => v.id === id);
RC.option({
	n: N, name: "Variant stack", idea: "Start from a baseline and stack one-change variants, like commits; each shows its delta.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o8-add": () => { const d = RC.draft; const used = new Set(d.variants.map((v) => v.field)); const f = fieldsOf(d.base).find((x) => !used.has(x)) || fieldsOf(d.base)[0]; d.variants.push({ id: RC.uid("var"), field: f, value: suggest(d.base, f) }); RC.render(); },
		"o8-remove": (el) => { RC.draft.variants = RC.draft.variants.filter((v) => v.id !== el.dataset.arg); RC.render(); },
		"o8-launch": () => { const d = RC.draft; derive(d); if (!d.name.trim()) d.name = `${d.variants.length} changes on ${RC.ARCH[d.base.arch].label}`; RC.launchDraft(); },
		"o8-rebase": (el) => { const [expId, cfgId] = el.dataset.arg.split("|"); const exp = RC.experiment(expId); const c = exp.configs.find((x) => x.id === cfgId); RC.ui.vals["o8-prefill"] = { arch: c.arch, index: c.index, answerModel: c.answerModel, embeddingModel: c.embeddingModel, params: { ...c.params }, from: `${RC.cfgName(c)} of ${exp.name}` }; RC.go("experiments/new"); },
		"o8-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o8-run": () => { const d = RC.draft; derive(d); if (!d.question.trim()) return RC.toast("Type a question first."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o8-run-trace": (el, ev, ctx) => RC.openDrawer("case-trace", { runId: ctx.params.id, cfgId: el.dataset.arg }),
	},
	inputs: {
		"o8-question": (el) => { RC.draft.question = el.value; },
		"o8-base-arch": (el) => { const d = RC.draft; d.base.arch = el.value; d.base.params = { ...RC.ARCH[el.value].defaults }; const ok = fieldsOf(d.base); d.variants = d.variants.filter((v) => ok.includes(v.field)); if (!d.variants.length) d.variants.push({ id: RC.uid("var"), field: ok[0], value: suggest(d.base, ok[0]) }); RC.render(); },
		"o8-vfield": (el) => { const v = findVar(el.dataset.arg); v.field = el.value; v.value = suggest(RC.draft.base, v.field); RC.render(); },
		"o8-vvalue-sel": (el) => { const v = findVar(el.dataset.arg); v.value = RC.PARAMS[v.field]?.bool ? el.value === "on" : el.value; RC.render(); },
		"o8-vvalue": (el) => { const v = findVar(el.dataset.arg); const p = RC.PARAMS[v.field]; const n = Number(el.value); if (el.value === "" || Number.isNaN(n)) return; v.value = p.decimals ? Math.round(RC.clamp(n, p.min, p.max) * 100) / 100 : RC.clamp(n, p.min, p.max); RC.patch(`o8-d-${v.id}`, deltaCell(RC.draft, v)); refreshProblems(RC.draft); },
	},
	draftChanged: () => { const d = RC.draft; if (d?.variants && document.getElementById("o8-stack")) RC.patch("o8-stack", stackHtml(d)); },
});
})();
