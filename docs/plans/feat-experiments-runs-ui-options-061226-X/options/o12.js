/* Option 12: Lab notebook. Each experiment is an entry that reads like a document: hypothesis, setup, results, observations, verdict, next experiments. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 12;
const KINDS = [
	{ id: "arch", label: "Architecture", icon: "sliders-horizontal", desc: "Several architectures, same index and models." },
	{ id: "index", label: "Chunking", icon: "layout-grid", desc: "Several indexes, same pipeline." },
	{ id: "model", label: "Answer model", icon: "cpu", desc: "Several answer models, same retrieval." },
	{ id: "param", label: "One setting", icon: "list-ordered", desc: "One parameter at several values." },
];
const PRESETS = { top_k: [3, 5, 8, 12], min_similarity: [0, 0.2, 0.3, 0.4], candidate_count: [10, 20, 40], rerank_candidate_count: [10, 20, 40], judge_candidate_count: [10, 20, 40], rank_fusion_k: [20, 60, 120], variant_count: [2, 4, 6], seed_chunk_count: [3, 5, 10], max_hops: [0, 1, 2], max_iterations: [2, 4, 6], search_result_count: [3, 5, 8] };
const VERDICTS = [{ id: "confirmed", label: "Confirmed", icon: "check", desc: "The data supports the hypothesis." }, { id: "rejected", label: "Rejected", icon: "x", desc: "The data contradicts it." }, { id: "unclear", label: "Unclear", icon: "circle-help", desc: "Too close to call; run more cases." }];
const verdictOf = (id) => RC.ui.vals[`o12-verdict-${id}`];
const verdictTag = (v) => (v === "confirmed" ? `<span class="tag brand">${I("check", 12)} confirmed</span>` : v === "rejected" ? `<span class="tag err">${I("x", 12)} rejected</span>` : v === "unclear" ? `<span class="tag">${I("circle-help", 12)} unclear</span>` : `<span class="subtle small">not marked</span>`);
const presetValues = (p, current) => [...new Set([...(PRESETS[p] || []), current])].sort((a, b) => a - b);
const pts = (v) => fmt.pct(v);

if (!document.getElementById("o12-style")) {
	const s = document.createElement("style");
	s.id = "o12-style";
	s.textContent = `
.o12-doc { max-width: 980px; }
.o12-obs { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.o12-obs li { display: grid; grid-template-columns: 18px 1fr; gap: 10px; line-height: 1.6; color: var(--text-body); }
.o12-obs li .lucide { margin-top: 3px; color: var(--accent-brand); }
.o12-next { display: grid; gap: 8px; }
.o12-next .why { font-size: 12px; color: var(--text-subtle); padding-left: 24px; }
.o12-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--text-subtle); }
.o12-verdicts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; }
`;
	document.head.appendChild(s);
}

// ---------------------------------------------------------------- generated observations and next steps
const observations = (exp) => {
	const base = exp.configs.find((c) => c.id === exp.baselineId); const ba = RC.expAgg(exp, base.id);
	const ranked = RC.ranking(exp, "correctness");
	if (!ba || ranked.length < 2) return [];
	const out = []; const name = (c) => `<strong class="strong">${esc(RC.cfgName(c))}</strong>`;
	const others = ranked.filter((x) => x.cfg.id !== base.id);
	const big = [...others].sort((a, b) => Math.abs(b.agg.correctness - ba.correctness) - Math.abs(a.agg.correctness - ba.correctness))[0];
	const dBig = RC.delta("correctness", ba.correctness, big.agg.correctness);
	out.push(dBig.cls === "delta-flat" ? { icon: "equal", html: `No configuration moved correctness against the baseline: every one stays at ${pts(ba.correctness)}.` } : { icon: "trending-up", html: `The biggest effect is ${name(big.cfg)}: correctness goes from ${pts(ba.correctness)} on the baseline to ${pts(big.agg.correctness)} (<span class="mono ${dBig.cls}">${dBig.text}</span>).` });
	const win = ranked[0]; const other = win.cfg.id === base.id ? big : win;
	const tag = Object.keys(ba.byTag).filter((t) => other.agg.byTag[t]).map((t) => ({ t, d: other.agg.byTag[t].correctness - ba.byTag[t].correctness })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
	if (tag && Math.abs(tag.d) >= 0.005) out.push({ icon: "tags", html: `${esc(RC.TAGS[tag.t])} questions moved the most: ${pts(ba.byTag[tag.t].correctness)} on the baseline, ${pts(other.agg.byTag[tag.t].correctness)} on ${name(other.cfg)}.` });
	const kinds = [...new Set([...Object.keys(ba.causes), ...Object.keys(other.agg.causes)])].map((k) => ({ k, a: ba.causes[k] || 0, b: other.agg.causes[k] || 0 })).sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a))[0];
	if (kinds && kinds.a !== kinds.b) out.push({ icon: "circle-alert", html: `"${esc(RC.CAUSES[kinds.k].label)}" goes from ${kinds.a} case${kinds.a === 1 ? "" : "s"} on the baseline to ${kinds.b} on ${name(other.cfg)}.` });
	if (win.cfg.id !== base.id) { const dl = RC.delta("latency_p50", ba.latency_p50, win.agg.latency_p50); const dc = RC.delta("cost", ba.cost, win.agg.cost); out.push({ icon: "clock", html: `The winner, ${name(win.cfg)}, changes p50 latency by <span class="mono ${dl.cls}">${dl.text}</span> and cost per question by <span class="mono ${dc.cls}">${dc.text}</span>.` }); }
	else out.push({ icon: "flag", html: `The baseline stays the most correct at ${pts(ba.correctness)}; no change beat it.` });
	return out;
};
const CAUSE_PARAM = { not_retrieved: ["rerank_candidate_count", "judge_candidate_count", "candidate_count", "seed_chunk_count", "search_result_count"], top_k: ["top_k"], threshold: ["min_similarity"], false_answer: ["min_similarity"], judge: ["judge_candidate_count"], ignored: ["top_k"], turn_budget: ["max_iterations"] };
const nextSteps = (exp) => {
	const win = RC.best(exp, "correctness"); if (!win) return [];
	const design = RC.analyzeDesign(exp.configs); const w = win.cfg; const wn = RC.cfgName(w); const out = [];
	const cause = Object.entries(win.agg.causes).sort((a, b) => b[1] - a[1])[0];
	const p = cause && (CAUSE_PARAM[cause[0]] || []).find((k) => k in w.params);
	if (p) out.push({ label: `Sweep ${RC.PARAMS[p].label.toLowerCase()} on ${wn}`, why: `${cause[1]} of the winner's failures are "${RC.CAUSES[cause[0]].label}".`, prefill: { kind: "param", base: w, param: p, values: presetValues(p, w.params[p]), hypothesis: `Changing ${RC.PARAMS[p].label.toLowerCase()} fixes the "${RC.CAUSES[cause[0]].label}" cases of ${wn}.` } });
	if (!design.varying.some((v) => v.key === "index")) out.push({ label: `Compare chunking on ${wn}`, why: "The index stayed fixed in this entry.", prefill: { kind: "index", base: w, hypothesis: `Concept chunks help ${wn} on table questions.` } });
	if (!design.varying.some((v) => v.key === "answerModel")) out.push({ label: `Compare answer models on ${wn}`, why: "The answer model stayed fixed in this entry.", prefill: { kind: "model", base: w, hypothesis: `A stronger answer model is worth its cost on ${wn}.` } });
	if (!design.varying.some((v) => v.key === "arch")) out.push({ label: "Compare architectures with these settings", why: "Only one architecture was tested.", prefill: { kind: "arch", base: w, archs: ["simple", "hybrid", "hybrid_rerank", "multi_query"], hypothesis: `${RC.ARCH[w.arch].label} is the best architecture for this dataset.` } });
	return out.slice(0, 4);
};

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => {
	const e = RC.store.experiments; const count = (v) => e.filter((x) => verdictOf(x.id) === v).length;
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Every experiment is a notebook entry: what you expected, what changed, what happened, what you decided.", actions: btn({ label: "New entry", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.tiles([
		{ icon: "book-open", label: "Entries", value: e.length, note: `${e.filter((x) => x.status === "completed").length} with results` },
		{ icon: "check", label: "Confirmed", value: count("confirmed"), note: "hypotheses the data supports" },
		{ icon: "x", label: "Rejected", value: count("rejected"), note: "hypotheses the data contradicts" },
		{ icon: "circle-help", label: "Waiting for a verdict", value: e.filter((x) => x.status === "completed" && !verdictOf(x.id)).length, note: "completed, not marked yet" },
	])}
	${RC.table({ id: "o12-exps", columns: [
		{ key: "name", label: "Entry", icon: "book-open", sort: (x) => x.name.toLowerCase(), render: (x) => `<div class="stack gap4">${RC.rowLink(x.name, "experiments/detail", { id: x.id })}<span class="small subtle">${x.hypothesis ? esc(x.hypothesis.length > 90 ? `${x.hypothesis.slice(0, 88)}...` : x.hypothesis) : "No hypothesis written"}</span></div>` },
		{ key: "status", label: "Status", icon: "activity", sort: (x) => x.status, render: (x) => (x.status === "running" ? `<div class="stack gap4" style="min-width:110px">${RC.pill("running", `Running ${Math.round(RC.expProgress(x) * 100)}%`)}${RC.progress(RC.expProgress(x))}</div>` : RC.pill(x.status)) },
		{ key: "verdict", label: "Verdict", icon: "gavel", sort: (x) => verdictOf(x.id) || "z", render: (x) => verdictTag(verdictOf(x.id)) },
		...RC.expColumns().filter((c) => ["design", "best", "created"].includes(c.key)),
		{ key: "actions", label: "", render: (x) => `${x.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: x.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: x.id })}${RC.confirmBtn({ key: `del-${x.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: x.id })}` },
	], rows: e, hint: "Open an entry to read its observations and mark the verdict.", countLabel: `${e.length} entries`, selection: RC.expSelection(), empty: { icon: "book-open", title: "The notebook is empty", text: "Write a hypothesis, choose what changes, and the entry fills in as the run finishes.", action: btn({ label: "New entry", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New entry (level 2)
const entryDraft = () => RC.ensureDraft(() => {
	const pre = RC.ui.vals["o12-prefill"]; delete RC.ui.vals["o12-prefill"];
	const base = pre?.base ? RC.cloneConfig(pre.base) : RC.newConfig("hybrid");
	const param = pre?.param && pre.param in base.params ? pre.param : "top_k" in base.params ? "top_k" : Object.keys(base.params)[0];
	return { name: pre?.name || "", hypothesis: pre?.hypothesis || "", datasetId: pre?.datasetId || "ds-rail", kind: pre?.kind || "arch", base, archs: pre?.archs || ["simple", "hybrid", "hybrid_rerank"], indexes: pre?.indexes || RC.INDEXES.map((x) => x.id), models: pre?.models || RC.ANSWER_MODELS.map((m) => m.id), param, values: pre?.values || presetValues(param, base.params[param]), configs: [], extraConfigs: [base], baselineId: null };
});
const derive = (d) => {
	const b = d.base;
	if (d.kind === "param" && !(d.param in b.params)) { d.param = Object.keys(b.params).find((k) => !RC.PARAMS[k].bool); d.values = presetValues(d.param, b.params[d.param]); }
	if (d.kind === "arch") d.configs = d.archs.map((a) => (a === b.arch ? b : RC.newConfig(a, { index: b.index, answerModel: b.answerModel, embeddingModel: b.embeddingModel })));
	else if (d.kind === "index") d.configs = d.indexes.map((x) => (x === b.index ? b : RC.cloneConfig(b, { index: x })));
	else if (d.kind === "model") d.configs = d.models.map((x) => (x === b.answerModel ? b : RC.cloneConfig(b, { answerModel: x })));
	else d.configs = d.values.map((v) => (v === b.params[d.param] ? b : RC.cloneConfig(b, { params: { [d.param]: v } })));
	d.baselineId = d.configs.includes(b) ? b.id : d.configs[0]?.id;
};
const toggles = (items, chosen, act) => `<div class="choices">${items.map((x) => `<button type="button" class="choice" aria-pressed="${chosen.includes(x.id)}" data-act="${act}" data-arg="${esc(x.id)}"><span class="c-ico">${I(x.icon || "check", 16)}</span><span class="c-title">${esc(x.label)}</span>${x.desc ? `<span class="c-desc">${esc(x.desc)}</span>` : ""}</button>`).join("")}</div>`;
const changesBlock = (d) => {
	const b = d.base;
	if (d.kind === "arch") return toggles(RC.ARCHITECTURES, d.archs, "o12-toggle-arch");
	if (d.kind === "index") return toggles(RC.INDEXES.map((x) => ({ id: x.id, label: x.label, icon: "layout-grid", desc: `${fmt.int(x.chunks)} chunks · ${x.chunker} chunker` })), d.indexes, "o12-toggle-index");
	if (d.kind === "model") return toggles(RC.ANSWER_MODELS.map((m) => ({ id: m.id, label: m.label, icon: "cpu", desc: m.vendor })), d.models, "o12-toggle-model");
	const keys = Object.keys(b.params).filter((k) => !RC.PARAMS[k].bool);
	const pool = presetValues(d.param, b.params[d.param]).concat(d.values).filter((v, i, a) => a.indexOf(v) === i).sort((x, y) => x - y);
	return `<div class="form-grid">${RC.select({ id: "o12-param", label: "Setting", icon: RC.PARAMS[d.param].icon, value: d.param, options: keys.map((k) => ({ id: k, label: RC.PARAMS[k].label })), act: "o12-param", hint: esc(RC.PARAMS[d.param].desc) })}</div><div class="row wrap">${pool.map((v) => `<button type="button" class="chip" style="cursor:pointer;border:0;${d.values.includes(v) ? "box-shadow:var(--elevation-selected);color:var(--text-strong)" : ""}" aria-pressed="${d.values.includes(v)}" data-act="o12-toggle-value" data-arg="${v}">${I(d.values.includes(v) ? "check" : "plus", 12)}<span class="mono">${esc(RC.paramFmt(d.param, v))}</span></button>`).join("")}</div>`;
};
const fixedBlock = (d) => {
	const b = d.base; const sel = [];
	if (d.kind !== "arch") sel.push(RC.select({ id: "o12-arch", label: "Architecture", icon: "sliders-horizontal", value: b.arch, options: RC.ARCHITECTURES, act: "cfg-field", arg: `${b.id}|arch` }));
	if (d.kind !== "index") sel.push(RC.select({ id: "o12-index", label: "Index (chunking)", icon: "layout-grid", value: b.index, options: RC.INDEXES, act: "cfg-field", arg: `${b.id}|index` }));
	if (d.kind !== "model") sel.push(RC.select({ id: "o12-model", label: "Answer model", icon: "cpu", value: b.answerModel, options: RC.ANSWER_MODELS, act: "cfg-field", arg: `${b.id}|answerModel` }));
	sel.push(RC.select({ id: "o12-emb", label: "Embedding model", icon: "binary", value: b.embeddingModel, options: RC.EMBEDDING_MODELS, act: "cfg-field", arg: `${b.id}|embeddingModel` }));
	const params = d.kind === "arch" ? "" : Object.keys(b.params).filter((k) => !(d.kind === "param" && k === d.param)).map((k) => RC.setting(b, k)).join("");
	return `<div class="form-grid">${sel.join("")}</div>${params ? `<div class="form-grid">${params}</div>` : `<p class="hint" style="margin:0">Each architecture keeps its own default parameters.</p>`}`;
};
const newScreen = () => {
	const d = entryDraft(); derive(d);
	const base = d.configs.find((c) => c.id === d.baselineId);
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "book-open", title: "New entry", sub: "Start with what you expect. Then say what changes and what stays fixed." })}
	<div class="stepbar"><div class="sb-steps">${["Hypothesis", "What changes", "What stays fixed", "Review"].map((s, i) => `<button type="button" class="sb-step" data-act="scroll-to" data-arg="o12-step-${i}"><span class="n">${i + 1}</span>${s}</button>`).join("")}</div><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: "Start entry", icon: "play", variant: "primary", act: "o12-launch", disabled: d.configs.length < 2 })}</div></div>
	<div class="o12-doc">
	<div class="section" id="o12-step-0"><div class="section-head">${I("lightbulb", 16)}<span>1. Hypothesis</span><div class="sh-meta">the result is read against this sentence</div></div>
		${RC.input({ id: "o12-hyp", label: "What do you expect to happen?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", textarea: true, placeholder: "A reranker fixes procedure questions without doubling latency." })}
		${RC.input({ id: "o12-name", label: "Entry title", icon: "tag", value: d.name, act: "draft-name", placeholder: `${KINDS.find((k) => k.id === d.kind).label} comparison` })}
	</div>
	<div class="section" id="o12-step-1"><div class="section-head">${I("git-compare", 16)}<span>2. What changes</span><div class="sh-meta">one kind of change per entry</div></div>
		${toggles(KINDS, [d.kind], "o12-kind")}
		${changesBlock(d)}
		${d.configs.length < 2 ? RC.alert({ title: "Pick at least two values", body: "An entry compares two or more configurations." }) : ""}
	</div>
	<div class="section" id="o12-step-2"><div class="section-head">${I("lock", 16)}<span>3. What stays fixed</span></div>${fixedBlock(d)}</div>
	<div class="section" id="o12-step-3"><div class="section-head">${I("list-checks", 16)}<span>4. Review</span><div class="sh-meta">${d.configs.length} configurations × ${cases} cases = ${d.configs.length * cases} answers</div></div>
		<div class="form-grid">${RC.select({ id: "o12-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>
		<div class="stack gap4">${d.configs.map((c, i) => `<div class="row wrap" style="padding:6px 0;border-bottom:1px solid var(--border-hairline)">${RC.cfgChip(c, i)}<span class="grow"></span>${base ? RC.diffTags(base, c) : ""}</div>`).join("")}</div>
	</div></div>` };
};

// ---------------------------------------------------------------- Entry (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const design = RC.analyzeDesign(exp.configs);
	const verdict = verdictOf(exp.id);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this entry?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const fixed = RC.configFields(exp.configs[0]).filter((f) => !design.varying.some((v) => v.key === f.key) && (!f.param || exp.configs.every((c) => f.param in c.params)));
	const obs = observations(exp);
	const next = exp.status === "completed" ? nextSteps(exp) : [];
	const results = RC.expDone(exp) ? `${RC.scoreboard(exp, { baselineDeltas: true, metrics: ["correctness", "recall", "groundedness", "latency_p50", "cost"] })}` : `<p class="subtle" style="margin:0">No case has finished yet.</p>`;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "book-open", title: exp.name, sub: `${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)} ${verdictTag(verdict)}`, actions })}
	<div class="o12-doc">
	<div class="o12-meta">${I("calendar", 12)} Started ${esc(fmt.date(exp.createdAt))} · ${esc(RC.DATASET[exp.datasetId].name)}, ${RC.casesOf(exp.datasetId).length} cases · ${exp.configs.length} configurations · ${RC.expDone(exp)} of ${RC.expTotal(exp)} answers scored</div>
	${RC.section({ title: "Hypothesis", icon: "lightbulb", body: exp.hypothesis ? `<blockquote class="quote brand">${esc(exp.hypothesis)}</blockquote>` : `<p class="subtle" style="margin:0">No hypothesis was written for this entry.</p>` })}
	${RC.section({ title: "Setup", icon: "git-compare", body: `<dl class="kv"><dt>${I("git-compare", 14)}What changes</dt><dd>${design.varying.length ? design.varying.map((v) => `<div><span class="strong">${esc(v.label)}</span>: <span class="mono">${v.values.map(esc).join(", ")}</span></div>`).join("") : "Nothing, a single configuration"}</dd>${fixed.map((f) => `<dt>${I("lock", 14)}${esc(f.label)}</dt><dd class="mono">${esc(f.value)}</dd>`).join("")}<dt>${I("flag", 14)}Baseline</dt><dd>${esc(RC.cfgName(exp.configs.find((c) => c.id === exp.baselineId)))}</dd></dl>` })}
	${RC.section({ title: "Results", icon: "trophy", meta: exp.status === "running" ? "fills in as cases finish" : "", body: `${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}${exp.status === "running" ? RC.liveLanes(exp) : ""}${results}` })}
	${RC.section({ title: "Observations", icon: "eye", meta: "written from the results", body: obs.length ? `<ul class="o12-obs">${obs.map((o) => `<li>${I(o.icon, 16)}<span>${o.html}</span></li>`).join("")}</ul>` : `<p class="subtle" style="margin:0">Observations appear when the baseline and one other configuration have results.</p>` })}
	${RC.section({ title: "Verdict", icon: "gavel", meta: exp.hypothesis ? "does the data support the hypothesis?" : "", body: `<div class="o12-verdicts">${VERDICTS.map((v) => `<button type="button" class="choice" aria-pressed="${verdict === v.id}" data-act="o12-verdict" data-arg="${exp.id}|${v.id}"><span class="c-ico">${I(v.icon, 16)}</span><span class="c-title">${esc(v.label)}</span><span class="c-desc">${esc(v.desc)}</span></button>`).join("")}</div>${RC.input({ id: `o12-note-${exp.id}`, label: "Note", icon: "pencil", value: RC.ui.vals[`o12-note-${exp.id}`] || "", act: "o12-note", arg: exp.id, textarea: true, placeholder: "Why you decided this, and what to watch next time." })}` })}
	${RC.section({ title: "Next experiments", icon: "flask-conical", meta: next.length ? "each opens a new entry with this one's winner prefilled" : "", body: next.length ? `<div class="o12-next">${next.map((s, i) => `<div>${btn({ label: s.label, icon: "flask-conical", iconEnd: "arrow-right", variant: "text", act: "o12-next", arg: String(i) })}<div class="why">${esc(s.why)}</div></div>`).join("")}</div>` : `<p class="subtle" style="margin:0">Suggestions appear when the entry completes.</p>` })}
	${RC.section({ title: "Every case", icon: "grid-3x3", meta: "select a mark for its trace", body: RC.caseMatrix(exp) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runObservation = (run) => {
	if (run.status !== "completed") return "Waiting for the answers.";
	const rs = run.configs.map((c) => ({ c, r: run.results[c.id] }));
	const ok = rs.filter((x) => x.r.correct);
	const fastest = [...ok].sort((a, b) => a.r.latency - b.r.latency)[0];
	if (ok.length === rs.length) return rs.length === 1 ? `Correct in ${fmt.ms(rs[0].r.latency)}.` : `All ${rs.length} answered correctly; ${RC.cfgName(fastest.c)} was fastest at ${fmt.ms(fastest.r.latency)}.`;
	if (!ok.length) { const counts = {}; for (const x of rs) if (x.r.cause) counts[x.r.cause.kind] = (counts[x.r.cause.kind] || 0) + 1; const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]; return `None answered correctly${top ? `; most common cause: ${RC.CAUSES[top[0]].label.toLowerCase()}` : ""}.`; }
	const bad = rs.find((x) => !x.r.correct);
	return `${ok.length} of ${rs.length} correct; ${RC.cfgName(fastest.c)} was the fastest correct at ${fmt.ms(fastest.r.latency)}. ${RC.cfgName(bad.c)} failed: ${RC.CAUSES[bad.r.cause.kind].label.toLowerCase()}.`;
};
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "Short entries: one question, the answers, and what they tell you.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o12-runs", columns: [...RC.runColumns().filter((c) => c.key !== "fastest"), { key: "obs", label: "Observation", icon: "eye", render: (r) => `<span class="small">${esc(runObservation(r))}</span>` }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Each run reads as a short entry. Open it to write a note.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question, write what you expect, and compare the answers.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const newRunScreen = () => {
	const d = RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASE.c18.q, expectation: "", archs: ["multi_query", "knowledge_graph", "agentic"], configs: [] }));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "One question, what you expect, and the pipelines that answer it." })}
	<div class="stepbar"><span class="strong">Question, expectation, pipelines</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Run on ${d.archs.length} pipelines`, icon: "play", variant: "primary", act: "o12-run", disabled: !d.archs.length })}</div></div>
	<div class="o12-doc">
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o12-q", label: "Question", icon: "message-square", value: d.question, act: "o12-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${["c18", "c05", "c12", "c22"].map((id) => `<button type="button" class="btn btn-text btn-sm" data-act="o12-pick-q" data-arg="${id}">${I("corner-down-right", 12)}${esc(RC.CASE[id].q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Expectation", icon: "lightbulb", body: RC.input({ id: "o12-expect", label: "What do you expect to see?", icon: "lightbulb", value: d.expectation, act: "o12-expectation", textarea: true, placeholder: "The graph finds the depot in one hop; multi-query does not." }) })}
	${RC.section({ title: "Pipelines", icon: "layers", meta: "select one or more", body: toggles(RC.ARCHITECTURES, d.archs, "o12-run-arch") })}
	</div>` };
};

// ---------------------------------------------------------------- Run entry (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const expect = RC.ui.vals[`o12-run-expect-${run.id}`];
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · asked ${esc(fmt.ago(run.createdAt))}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="o12-doc">
	${RC.section({ title: "Question", icon: "message-square", body: `<blockquote class="quote">${esc(run.question)}</blockquote><div class="small subtle">Expected answer from the dataset (${c.id}): ${esc(c.expected)}</div>` })}
	${expect ? RC.section({ title: "Expectation", icon: "lightbulb", body: `<blockquote class="quote brand">${esc(expect)}</blockquote>` }) : ""}
	${RC.section({ title: "Answers", icon: "messages-square", body: `<div class="stack gap16">${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; return `<div class="stack gap4"><div class="row wrap">${RC.cfgChip(cfg, i)}<span class="grow"></span>${finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span><span class="mono small subtle">${fmt.cost(r.cost)}</span>${btn({ label: "Trace", icon: "activity", variant: "text", act: "o12-trace", arg: `${run.id}|${cfg.id}` })}` : RC.pill("running", "Answering")}</div>${finished ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${I(RC.CAUSES[r.cause.kind].icon, 12)} ${esc(RC.CAUSES[r.cause.kind].label)}: ${esc(r.cause.detail)}</div>` : ""}` : RC.progress(Math.min(1, run.elapsed / r.latency))}</div>`; }).join('<div class="hr"></div>')}</div>` })}
	${RC.section({ title: "Observation", icon: "eye", meta: "written from the answers", body: `<p style="margin:0;line-height:1.6">${esc(runObservation(run))}</p>` })}
	${RC.section({ title: "Note", icon: "pencil", body: RC.input({ id: `o12-run-note-${run.id}`, label: "Your note", icon: "pencil", value: RC.ui.vals[`o12-run-note-${run.id}`] || "", act: "o12-run-note", arg: run.id, textarea: true, placeholder: "What this answer tells you about the pipelines." }) })}
	</div>` };
};

RC.option({
	n: N, name: "Lab notebook", idea: "Each experiment is a notebook entry: hypothesis, change, result, verdict, next step.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o12-kind": (el) => { RC.draft.kind = el.dataset.arg; RC.render(); },
		"o12-toggle-arch": (el) => { const d = RC.draft; const v = el.dataset.arg; d.archs = d.archs.includes(v) ? d.archs.filter((x) => x !== v) : [...d.archs, v]; RC.render(); },
		"o12-toggle-index": (el) => { const d = RC.draft; const v = el.dataset.arg; d.indexes = d.indexes.includes(v) ? d.indexes.filter((x) => x !== v) : [...d.indexes, v]; RC.render(); },
		"o12-toggle-model": (el) => { const d = RC.draft; const v = el.dataset.arg; d.models = d.models.includes(v) ? d.models.filter((x) => x !== v) : [...d.models, v]; RC.render(); },
		"o12-toggle-value": (el) => { const d = RC.draft; const v = Number(el.dataset.arg); d.values = d.values.includes(v) ? d.values.filter((x) => x !== v) : [...d.values, v].sort((a, b) => a - b); RC.render(); },
		"o12-launch": () => { const d = RC.draft; derive(d); if (!d.hypothesis.trim()) { RC.toast("Write the hypothesis first: the entry is read against it."); document.getElementById("o12-hyp")?.focus(); return; } if (d.configs.length < 2) return RC.toast("Pick at least two values."); if (!d.name.trim()) d.name = d.hypothesis.trim().length > 60 ? `${d.hypothesis.trim().slice(0, 58)}...` : d.hypothesis.trim(); RC.launchDraft(); },
		"o12-verdict": (el) => { const [id, v] = el.dataset.arg.split("|"); RC.ui.vals[`o12-verdict-${id}`] = RC.ui.vals[`o12-verdict-${id}`] === v ? undefined : v; if (!RC.ui.vals[`o12-verdict-${id}`]) delete RC.ui.vals[`o12-verdict-${id}`]; RC.render(); },
		"o12-next": (el, ev, ctx) => { const exp = RC.experiment(ctx.params.id); const s = nextSteps(exp)[Number(el.dataset.arg)]; if (!s) return; RC.ui.vals["o12-prefill"] = { ...s.prefill, datasetId: exp.datasetId, name: s.label }; RC.go("experiments/new"); },
		"o12-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o12-run-arch": (el) => { const d = RC.draft; const v = el.dataset.arg; d.archs = d.archs.includes(v) ? d.archs.filter((x) => x !== v) : [...d.archs, v]; RC.render(); },
		"o12-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); if (!d.archs.length) return RC.toast("Select a pipeline first."); const run = RC.createRun({ question: d.question, configs: d.archs.map((a) => RC.newConfig(a)) }); if (d.expectation.trim()) RC.ui.vals[`o12-run-expect-${run.id}`] = d.expectation.trim(); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o12-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId, caseId: RC.run(runId).caseId }); },
	},
	inputs: {
		"o12-param": (el) => { const d = RC.draft; d.param = el.value; d.values = presetValues(d.param, d.base.params[d.param]); RC.render(); },
		"o12-note": (el) => { RC.ui.vals[`o12-note-${el.dataset.arg}`] = el.value; },
		"o12-question": (el) => { RC.draft.question = el.value; },
		"o12-expectation": (el) => { RC.draft.expectation = el.value; },
		"o12-run-note": (el) => { RC.ui.vals[`o12-run-note-${el.dataset.arg}`] = el.value; },
	},
});
})();
