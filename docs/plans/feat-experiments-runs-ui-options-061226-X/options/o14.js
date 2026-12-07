/* Option 14: Metric profile. Which configuration is better at which thing: parallel axes, filters, weights and question types. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 14;
if (!document.getElementById("o14-style")) {
	const style = document.createElement("style");
	style.id = "o14-style";
	style.textContent = `
.o14-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px 20px; }
.o14-filter { display: grid; gap: 6px; }
.o14-filter .row input { height: 32px; font-size: 12px; padding: 0 8px; }
.o14-multiples { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px 28px; }
.o14-multiple { display: grid; gap: 6px; align-content: start; }
.o14-bar { display: grid; grid-template-columns: 10px minmax(0, 1fr) 40px; gap: 8px; align-items: center; font-size: 12px; }
.o14-bar .track { height: 8px; border-radius: 4px; background: var(--surface-raised); overflow: hidden; }
.o14-bar .fill { height: 100%; border-radius: 4px; background: var(--fill-data); }
.o14-bar.best .fill { background: var(--accent-brand); }
.o14-bar.best .num { color: var(--accent-brand); }
.o14-weights { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px 20px; }
.o14-weight { display: grid; gap: 4px; }
.o14-weight .row .mono { margin-left: auto; color: var(--text-strong); }
.o14-legend button { border: 0; background: none; cursor: pointer; padding: 4px 6px; border-radius: 6px; color: var(--text-muted); font-size: 12px; display: inline-flex; gap: 6px; align-items: center; }
.o14-legend button[aria-pressed="true"] { background: var(--surface-raised); color: var(--text-strong); }
.o14-legend button.out { opacity: 0.45; }
`;
	document.head.appendChild(style);
}

const AXES = ["correctness", "recall", "context_precision", "groundedness", "latency_p50", "cost"];
const DEFAULT_WEIGHTS = { correctness: 3, recall: 1, context_precision: 1, groundedness: 2, latency_p50: 2, cost: 1 };
const weightsOf = (expId) => RC.val(`o14-w-${expId}`, DEFAULT_WEIGHTS);
const list = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const toInput = (m, v) => { const k = RC.METRIC[m].kind; return k === "pct" ? Math.round(v * 1000) / 10 : k === "ms" ? Math.round(v) : Number(v.toFixed(5)); };
const fromInput = (m, v) => (RC.METRIC[m].kind === "pct" ? v / 100 : v);
const unit = (m) => ({ pct: "%", ms: "ms", cost: "$" })[RC.METRIC[m].kind] || "";

/** Domain of each axis across rows, padded so no line sits on the edge. */
const domains = (rows, axes) => Object.fromEntries(axes.map((a) => {
	const vals = rows.map((r) => r.values[a.id]); let lo = Math.min(...vals); let hi = Math.max(...vals);
	if (hi - lo < 1e-9) { lo -= Math.abs(lo) * 0.1 || 0.05; hi += Math.abs(hi) * 0.1 || 0.05; }
	const pad = (hi - lo) * 0.06; return [a.id, { lo: lo - pad, hi: hi + pad }];
}));
/** Parallel coordinates. axes: [{id, label, higher, fmt}]. rows: [{id, label, color, values, dim, focus}]. Up is better on every axis. */
const parallel = ({ axes, rows, w = 820, h = 320, act }) => {
	const pad = { l: 70, r: 70, t: 54, b: 30 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b;
	const dom = domains(rows, axes);
	const X = (i) => pad.l + (axes.length === 1 ? iw / 2 : (i / (axes.length - 1)) * iw);
	const Y = (a, v) => { const d = dom[a.id]; const t = (v - d.lo) / (d.hi - d.lo); return pad.t + ih - (a.higher ? t : 1 - t) * ih; };
	const axisSvg = axes.map((a, i) => { const d = dom[a.id]; const top = a.higher ? d.hi : d.lo; const bottom = a.higher ? d.lo : d.hi; return `<line x1="${X(i)}" x2="${X(i)}" y1="${pad.t}" y2="${pad.t + ih}" stroke="var(--border-strong)" stroke-width="1"/><text x="${X(i)}" y="16" text-anchor="middle" style="fill:var(--text-strong);font-family:var(--font-ui);font-size:12px">${esc(a.label)}</text><text x="${X(i)}" y="31" text-anchor="middle">${a.higher ? "higher is better" : "lower is better"}</text><text x="${X(i)}" y="${pad.t - 6}" text-anchor="middle">${esc(a.fmt(top))}</text><text x="${X(i)}" y="${pad.t + ih + 16}" text-anchor="middle">${esc(a.fmt(bottom))}</text>`; }).join("");
	const ordered = [...rows].sort((a, b) => Number(a.focus) - Number(b.focus) || Number(!a.dim) - Number(!b.dim));
	const lines = ordered.map((r) => { const pts = axes.map((a, i) => [X(i), Y(a, r.values[a.id])]); const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(""); return `<g opacity="${r.dim ? 0.14 : 1}"${act ? ` data-act="${act}" data-arg="${esc(r.id)}" style="cursor:pointer"` : ""}><path d="${d}" fill="none" stroke="transparent" stroke-width="12"/><path d="${d}" fill="none" stroke="${r.color}" stroke-width="${r.focus ? 3.5 : 2}"/>${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r.focus ? 4.5 : 3}" fill="${r.color}"/>`).join("")}<title>${esc(r.label)}: ${axes.map((a) => `${a.label} ${a.fmt(r.values[a.id])}`).join(", ")}</title></g>`; }).join("");
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Parallel coordinates of the configurations">${axisSvg}${lines}</svg>`;
};
const axisDefs = () => AXES.map((m) => ({ id: m, label: RC.METRIC[m].label, higher: RC.METRIC[m].higher, fmt: (v) => RC.metricFmt(m, v) }));
/** Weighted score: each metric scaled to [0, 1] across the rows, best = 1, then the weighted mean. */
const weighted = (rows, weights) => {
	const total = AXES.reduce((a, m) => a + (weights[m] || 0), 0);
	const norm = Object.fromEntries(AXES.map((m) => { const vals = rows.map((r) => r.agg[m]); const lo = Math.min(...vals); const hi = Math.max(...vals); return [m, (v) => { const t = hi - lo < 1e-12 ? 1 : (v - lo) / (hi - lo); return RC.METRIC[m].higher ? t : 1 - t; }]; }));
	return rows.map((r) => { const parts = AXES.map((m) => ({ m, v: (weights[m] || 0) * norm[m](r.agg[m]) })); return { ...r, score: total ? parts.reduce((a, p) => a + p.v, 0) / total : 0, lead: [...parts].sort((a, b) => b.v - a.v)[0].m }; }).sort((a, b) => b.score - a.score);
};
/** Rank of each row on each metric, 1 is best. */
const ranks = (rows) => Object.fromEntries(rows.map((r) => [r.cfg.id, Object.fromEntries(AXES.map((m) => [m, 1 + rows.filter((o) => (RC.METRIC[m].higher ? o.agg[m] > r.agg[m] : o.agg[m] < r.agg[m])).length]))]));
const strongWeak = (rows) => {
	if (rows.length < 2) return `<p class="subtle" style="margin:0">A profile needs two configurations with results.</p>`;
	const rk = ranks(rows); const n = rows.length;
	return `<div class="stack">${rows.map((r) => { const strong = AXES.filter((m) => rk[r.cfg.id][m] === 1).map((m) => RC.METRIC[m].label.toLowerCase()); const weak = AXES.filter((m) => rk[r.cfg.id][m] === n).map((m) => RC.METRIC[m].label.toLowerCase()); return `<div class="stack gap4">${RC.cfgChip(r.cfg, r.i)}<span class="small">${strong.length ? `Strongest at <span class="brand">${esc(list(strong))}</span>` : "First on no metric"}${weak.length ? `; weakest at <span class="err">${esc(list(weak))}</span>.` : "; last on no metric."}</span></div>`; }).join('<div class="hr"></div>')}</div>`;
};
const multiples = (exp, rows) => {
	const tags = Object.keys(RC.TAGS).filter((t) => rows.some((r) => r.agg.byTag[t]));
	return `<div class="o14-multiples">${tags.map((t) => { const vals = rows.map((r) => r.agg.byTag[t]?.correctness ?? null); const best = Math.max(...vals.filter((v) => v != null)); const n = rows.find((r) => r.agg.byTag[t])?.agg.byTag[t].n ?? 0; return `<div class="o14-multiple"><div class="section-head" style="font-size:13px">${esc(RC.TAGS[t])}<div class="sh-meta">${n} cases</div></div>${rows.map((r, j) => (vals[j] == null ? "" : `<div class="o14-bar${vals[j] === best && rows.length > 1 ? " best" : ""}" title="${esc(RC.cfgName(r.cfg))}"><span class="swatch" style="background:${RC.seriesColor(r.i)}"></span><span class="track"><span class="fill" style="display:block;width:${vals[j] * 100}%"></span></span><span class="num">${RC.fmt.pct(vals[j])}</span></div>`)).join("")}</div>`; }).join("")}</div><div class="small subtle">Correctness per question type. Bars follow the configuration colors; violet is the best in its type.</div>`;
};

// ---------------------------------------------------------------- Experiments (level 1)
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "See which configuration is strong at which metric, then rank them by what matters to you.", actions: btn({ label: "New experiment", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o14-exps", columns: [...RC.expColumns({ withSweep: false }), { key: "leaders", label: "Who leads", icon: "medal", render: (e) => { const q = RC.best(e, "correctness"); const f = RC.best(e, "latency_p50"); return q ? `<div class="stack gap4 small" style="max-width:260px"><span class="row" style="gap:6px">${I("check-check", 12)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(q.cfg.name || RC.ARCH[q.cfg.arch].short)}</span></span><span class="row subtle" style="gap:6px">${I("clock", 12)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.cfg.name || RC.ARCH[f.cfg.arch].short)} fastest</span></span></div>` : `<span class="subtle">-</span>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Open an experiment for its metric profile.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "flask-conical", title: "No experiments yet", text: "Run two or more configurations to see where each one is strong.", action: btn({ label: "New experiment", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New experiment (level 2)
const draftOf = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", configs: ["hybrid", "hybrid_rerank", "knowledge_graph", "agentic"].map((a) => RC.newConfig(a)), baselineId: null, hypothesis: "", weights: { ...DEFAULT_WEIGHTS } }));
const formula = (w) => { const parts = AXES.filter((m) => w[m] > 0).map((m) => `${w[m]} × ${RC.METRIC[m].label.toLowerCase()}`); return parts.length ? `Score = ${parts.join(" + ")}, each scaled best = 1.` : "Every weight is 0, so the score ranks nothing. Give one metric a weight."; };
const newScreen = () => {
	const d = draftOf();
	const focus = d.configs.find((c) => c.id === RC.val("focusCfg")) || d.configs[0];
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "flask-conical", title: "New experiment", sub: "Pick the configurations to profile and say which metrics matter most." })}
	<div class="stepbar"><span class="mono small">${d.configs.length} configurations · ${RC.casesOf(d.datasetId).length} cases</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: "Run profile", icon: "play", variant: "primary", act: "o14-launch", disabled: d.configs.length < 2 })}</div></div>
	${RC.section({ title: "Configurations", icon: "layers", meta: "a profile needs at least two", body: `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row" style="padding:6px 8px;border-radius:8px;${c.id === focus.id ? "background:var(--surface-raised)" : ""}">${RC.cfgChip(c, i)}<span class="grow"></span>${c.id === focus.id ? `<span class="small subtle">editing</span>` : btn({ label: "Edit", icon: "pencil", variant: "text", act: "ui-set", arg: "focusCfg", extra: { "data-value": c.id } })}${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${d.configs.length > 1 ? RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, tone: "danger" }) : ""}</div>`).join("")}</div><div class="row wrap"><span class="small subtle">Add:</span>${RC.ARCHITECTURES.map((a) => btn({ label: a.short, icon: "plus", variant: "text", act: "o14-add", arg: a.id })).join("")}</div>${d.configs.length < 2 ? RC.alert({ title: "Add one more configuration", body: "A profile compares configurations, so it needs at least two." }) : ""}` })}
	${RC.section({ title: `Settings of ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) })}
	${RC.section({ title: "What matters", icon: "scale", meta: "0 ignores a metric, 5 makes it count most", body: `<div class="o14-weights">${AXES.map((m) => `<div class="o14-weight"><div class="row"><label class="label" for="o14-w-${m}">${I(RC.METRIC[m].icon, 14)}${esc(RC.METRIC[m].label)}</label><span class="mono" id="o14-wv-${m}">${d.weights[m]}</span></div><input type="range" id="o14-w-${m}" min="0" max="5" step="1" value="${d.weights[m]}" data-input="o14-weight" data-arg="${m}"></div>`).join("")}</div><p class="small subtle" id="o14-formula" style="margin:0">${esc(formula(d.weights))}</p>` })}
	${RC.section({ title: "Name and dataset", icon: "database", body: `<div class="form-grid">${RC.input({ id: "o14-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: "Profile of four architectures" })}${RC.select({ id: "o14-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>` })}` };
};

// ---------------------------------------------------------------- Profile (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "radar", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const rows = exp.configs.map((cfg, i) => ({ cfg, i, agg: RC.expAgg(exp, cfg.id) })).filter((r) => r.agg);
	if (!rows.length) return { title: exp.name, html: `${head}${error}<div class="grid12">${RC.panel({ title: "Waiting for the first cases", icon: "activity", body: `<p class="subtle" style="margin:0">The profile draws as soon as each configuration has a finished case.</p>${RC.liveLanes(exp)}` })}</div>` };
	const weights = weightsOf(exp.id);
	const axes = axisDefs();
	const filters = Object.fromEntries(AXES.map((m) => [m, { min: RC.val(`o14-f-${exp.id}-${m}-min`, null), max: RC.val(`o14-f-${exp.id}-${m}-max`, null) }]));
	const inside = (r) => AXES.every((m) => { const f = filters[m]; const v = r.agg[m]; return (f.min == null || v >= f.min - 1e-9) && (f.max == null || v <= f.max + 1e-9); });
	const anyFilter = AXES.some((m) => filters[m].min != null || filters[m].max != null);
	const focus = RC.val(`o14-focus-${exp.id}`, null);
	const lines = rows.map((r) => ({ id: r.cfg.id, label: RC.cfgName(r.cfg), color: RC.seriesColor(r.i), values: r.agg, dim: !inside(r), focus: focus === r.cfg.id }));
	const kept = rows.filter(inside);
	const scored = weighted(rows, weights);
	const top = scored[0];
	const bestQ = RC.best(exp, "correctness"); const fastest = RC.best(exp, "latency_p50");
	const filterUi = `<div class="o14-filters">${AXES.map((m) => { const vals = rows.map((r) => r.agg[m]); return `<div class="o14-filter"><span class="label">${I(RC.METRIC[m].icon, 14)}${esc(RC.METRIC[m].label)} <span class="subtle mono" style="font-weight:400">${unit(m)}</span></span><div class="row"><input class="input mono" type="number" step="any" aria-label="${esc(RC.METRIC[m].label)} minimum" placeholder="min ${toInput(m, Math.min(...vals))}" value="${filters[m].min == null ? "" : toInput(m, filters[m].min)}" data-change="o14-filter" data-arg="${exp.id}|${m}|min"><input class="input mono" type="number" step="any" aria-label="${esc(RC.METRIC[m].label)} maximum" placeholder="max ${toInput(m, Math.max(...vals))}" value="${filters[m].max == null ? "" : toInput(m, filters[m].max)}" data-change="o14-filter" data-arg="${exp.id}|${m}|max"></div></div>`; }).join("")}</div>`;
	const legend = `<div class="row wrap o14-legend">${rows.map((r) => `<button type="button" class="${inside(r) ? "" : "out"}" aria-pressed="${focus === r.cfg.id}" data-act="o14-focus" data-arg="${r.cfg.id}"><span class="swatch" style="background:${RC.seriesColor(r.i)}"></span><span class="mono">${esc(RC.cfgName(r.cfg))}</span></button>`).join("")}</div>`;
	const weightUi = `<div class="o14-weights">${AXES.map((m) => `<div class="o14-weight"><div class="row"><label class="label" for="o14-dw-${m}">${I(RC.METRIC[m].icon, 14)}${esc(RC.METRIC[m].label)}</label><span class="mono">${weights[m]}</span></div><input type="range" id="o14-dw-${m}" min="0" max="5" step="1" value="${weights[m]}" data-change="o14-dweight" data-arg="${exp.id}|${m}"></div>`).join("")}</div>`;
	return { title: exp.name, html: `${head}${error}
	${RC.tiles([
		{ icon: "scale", label: "Best for your weights", value: rows.length > 1 ? esc(RC.ARCH[top.cfg.arch].short) : "-", note: rows.length > 1 ? `${esc(RC.cfgName(top.cfg))} · score ${top.score.toFixed(2)}` : "needs two configurations" },
		{ icon: "check-check", label: "Most correct", value: RC.fmt.pct(bestQ.agg.correctness), note: esc(RC.cfgName(bestQ.cfg)) },
		{ icon: "clock", label: "Fastest p50", value: fmt.ms(fastest.agg.latency_p50), note: esc(RC.cfgName(fastest.cfg)) },
		{ icon: "filter", label: "Inside the filters", value: `${kept.length} / ${rows.length}`, note: anyFilter ? "configurations kept" : "no filter set" },
	])}
	<div class="grid12">
		${RC.panel({ title: "Profile across metrics", icon: "radar", actions: anyFilter ? btn({ label: "Clear filters", icon: "x", variant: "quiet", small: true, act: "o14-clear", arg: exp.id }) : `<span class="small subtle">select a line to highlight it</span>`, body: `${parallel({ axes, rows: lines, act: "o14-focus" })}${legend}<div class="hr"></div><div class="section-head" style="font-size:13px">${I("filter", 14)}Keep configurations inside these limits<div class="sh-meta">empty means no limit</div></div>${filterUi}` })}
		${RC.panel({ cls: "span7", title: "Ranked by what matters", icon: "scale", body: `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>#</th><th>Configuration</th><th class="end">Weighted score</th><th>Carried by</th></tr></thead><tbody>${scored.map((r, k) => `<tr style="${inside(r) ? "" : "opacity:0.45"}"><td class="mono">${k + 1}</td><td>${RC.cfgChip(r.cfg, r.i, { tag: r.cfg.id === exp.baselineId ? "baseline" : "" })}</td><td class="end">${RC.meter(r.score, { best: k === 0 && rows.length > 1, text: r.score.toFixed(2) })}</td><td class="small">${esc(RC.METRIC[r.lead].label)} <span class="subtle mono">${RC.metricFmt(r.lead, r.agg[r.lead])}</span></td></tr>`).join("")}</tbody></table></div><div class="hr"></div>${weightUi}<p class="small subtle" style="margin:0">${esc(formula(weights))}</p>` })}
		${RC.panel({ cls: "span5", title: "Strong at, weak at", icon: "medal", body: strongWeak(rows) })}
		${RC.panel({ title: "Correctness by question type", icon: "layout-grid", body: multiples(exp, rows) })}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "The profile of one question: speed, context, grounding and verdict per configuration.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o14-runs", columns: [...RC.runColumns(), { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for the profile of its question.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question to profile each configuration on it.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[13].q, configs: ["hybrid_rerank", "knowledge_graph", "agentic"].map((a) => RC.newConfig(a)), baselineId: null }));
const newRunScreen = () => {
	const d = runDraft(); const archs = new Set(d.configs.map((c) => c.arch));
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and profile each configuration on it." })}
	<div class="stepbar"><span class="mono small">${d.configs.length} configurations</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Run question", icon: "play", variant: "primary", act: "o14-run", disabled: !d.configs.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o14-q", label: "Question", icon: "message-square", value: d.question, act: "o14-question", textarea: true })}<div class="row wrap"><span class="small subtle">One per question type:</span>${Object.keys(RC.TAGS).map((t) => { const c = RC.CASES.find((x) => x.tag === t); return btn({ label: RC.TAGS[t], icon: "corner-down-right", variant: "text", small: true, act: "o14-pick-q", arg: c.id }); }).join("")}</div>` })}
	${RC.section({ title: "Configurations", icon: "layers", meta: "each with its defaults", body: `<div class="choices">${RC.ARCHITECTURES.map((a) => `<button type="button" class="choice" aria-pressed="${archs.has(a.id)}" data-act="o14-toggle-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>${d.configs.length ? "" : RC.alert({ title: "Pick at least one configuration", body: "A run needs one configuration to answer the question." })}` })}` };
};

// ---------------------------------------------------------------- Run profile (level 2)
const RUN_AXES = [
	{ id: "correct", label: "Verdict", higher: true, fmt: (v) => (v >= 0.5 ? "correct" : "wrong") },
	{ id: "groundedness", label: "Groundedness", higher: true, fmt: (v) => RC.fmt.pct(v) },
	{ id: "sentCount", label: "Passages sent", higher: false, fmt: (v) => String(Math.round(v)) },
	{ id: "latency", label: "Latency", higher: false, fmt: (v) => fmt.ms(v) },
	{ id: "cost", label: "Cost", higher: false, fmt: (v) => fmt.cost(v) },
];
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const done = run.configs.map((cfg, i) => ({ cfg, i, r: run.results[cfg.id] })).filter((x) => run.elapsed >= x.r.latency);
	const lines = done.map((x) => ({ id: x.cfg.id, label: RC.cfgName(x.cfg), color: RC.seriesColor(x.i), values: { correct: x.r.correct ? 1 : 0, groundedness: x.r.groundedness, sentCount: x.r.sentCount, latency: x.r.latency, cost: x.r.cost }, focus: false, dim: false }));
	const maxLat = Math.max(...run.configs.map((cfg) => run.results[cfg.id].latency));
	const maxSent = Math.max(1, ...run.configs.map((cfg) => run.results[cfg.id].sentCount));
	const table = `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Configuration</th><th>Verdict</th><th class="end">Latency</th><th class="end">Passages sent</th><th class="end">Groundedness</th><th class="end">Cost</th><th></th></tr></thead><tbody>${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const fin = run.elapsed >= r.latency; return `<tr><td>${RC.cfgChip(cfg, i)}</td><td>${fin ? RC.pill(r.correct ? "pass" : "fail") : RC.pill("running", "Answering")}</td><td class="end">${fin ? RC.meter(r.latency / maxLat, { text: fmt.ms(r.latency) }) : `<span class="mono subtle">${fmt.ms(run.elapsed)}</span>`}</td><td class="end">${fin ? RC.meter(r.sentCount / maxSent, { text: String(r.sentCount) }) : "-"}</td><td class="end">${fin ? RC.meter(r.groundedness) : "-"}</td><td class="end mono">${fin ? fmt.cost(r.cost) : "-"}</td><td class="end">${fin ? RC.iconBtn({ icon: "activity", label: "Open the trace", act: "o14-run-trace", arg: `${run.id}|${cfg.id}` }) : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "radar", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: "Profile of this question", icon: "radar", actions: `<span class="small subtle">${done.length} of ${run.configs.length} answered</span>`, body: done.length >= 1 ? `${parallel({ axes: RUN_AXES, rows: lines, h: 280 })}<div class="legend">${done.map((x) => `<span><span class="swatch" style="background:${RC.seriesColor(x.i)}"></span>${esc(RC.cfgName(x.cfg))}</span>`).join("")}</div>` : `<p class="subtle" style="margin:0">Each configuration joins the profile when it answers.</p>` })}
		${RC.panel({ title: "Values", icon: "table-2", body: table })}
		${done.length ? RC.panel({ title: "Answers", icon: "message-square", body: done.map((x) => `<div class="stack gap4"><div class="row">${RC.cfgChip(x.cfg, x.i)}${RC.causeBadge(x.r.cause)}</div><blockquote class="quote${x.r.correct ? " brand" : ""}">${esc(x.r.answer)}</blockquote>${x.r.cause ? `<div class="small subtle">${esc(x.r.cause.detail)}</div>` : ""}</div>`).join('<div class="hr"></div>') }) : ""}
	</div>` };
};

RC.option({
	n: N, name: "Metric profile", idea: "Parallel axes over every metric, latency and cost; filter the axes and weight what matters.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o14-add": (el) => { const c = RC.newConfig(el.dataset.arg); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
		"o14-launch": () => { const d = RC.draft; if (d.configs.length < 2) return RC.toast("Add at least two configurations."); const exp = RC.createExperiment({ name: d.name.trim() || `Profile of ${d.configs.length} configurations`, datasetId: d.datasetId, configs: d.configs, baselineId: d.baselineId, hypothesis: d.hypothesis }); RC.ui.vals[`o14-w-${exp.id}`] = { ...d.weights }; RC.draft = null; RC.go("experiments/detail", { id: exp.id }); },
		"o14-focus": (el, ev, ctx) => { const key = `o14-focus-${ctx.params.id}`; RC.set(key, RC.val(key, null) === el.dataset.arg ? null : el.dataset.arg); },
		"o14-clear": (el) => { for (const m of AXES) { delete RC.ui.vals[`o14-f-${el.dataset.arg}-${m}-min`]; delete RC.ui.vals[`o14-f-${el.dataset.arg}-${m}-max`]; } RC.render(); },
		"o14-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o14-toggle-arch": (el) => { const d = RC.draft; const a = el.dataset.arg; d.configs = d.configs.some((c) => c.arch === a) ? d.configs.filter((c) => c.arch !== a) : [...d.configs, RC.newConfig(a)]; RC.render(); },
		"o14-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); if (!d.configs.length) return RC.toast("Pick at least one configuration."); const run = RC.createRun({ question: d.question, configs: d.configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o14-run-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId }); },
	},
	inputs: {
		"o14-weight": (el) => { const m = el.dataset.arg; RC.draft.weights[m] = Number(el.value); const v = document.getElementById(`o14-wv-${m}`); if (v) v.textContent = el.value; const f = document.getElementById("o14-formula"); if (f) f.textContent = formula(RC.draft.weights); },
		"o14-dweight": (el) => { const [expId, m] = el.dataset.arg.split("|"); RC.set(`o14-w-${expId}`, { ...weightsOf(expId), [m]: Number(el.value) }); },
		"o14-filter": (el) => { const [expId, m, side] = el.dataset.arg.split("|"); const raw = el.value.trim(); RC.set(`o14-f-${expId}-${m}-${side}`, raw === "" || Number.isNaN(Number(raw)) ? null : fromInput(m, Number(raw))); },
		"o14-question": (el) => { RC.draft.question = el.value; },
	},
});
})();
