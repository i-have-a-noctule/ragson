/* Option 10: Threshold studio. Tune top_k and the minimum similarity on the score distribution of the baseline index, pin the points worth running, then read their curves. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 10;
const CUT_ARCHS = RC.ARCHITECTURES.filter((a) => "top_k" in a.defaults && "min_similarity" in a.defaults);
const CUT_KEYS = ["params.top_k", "params.min_similarity"];
const BINS = 20;

if (!document.getElementById("o10-style")) {
	const s = document.createElement("style");
	s.id = "o10-style";
	s.textContent = `
.o10-counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px 20px; }
.o10-count { display: grid; gap: 2px; }
.o10-count .v { font-family: var(--font-code); font-size: 22px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.o10-count .v.err { color: var(--status-error); }
.o10-count .l { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: var(--text-subtle); }
.o10-sliders { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.o10-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
.o10-cut { display: grid; gap: 8px; padding: 14px 0; }
.o10-cut + .o10-cut { border-top: 1px solid var(--border-hairline); }
.o10-points td input { width: 90px; }
`;
	document.head.appendChild(s);
}

// ---------------------------------------------------------------- score distribution of the baseline index
const probeOf = (base) => RC.cloneConfig(base, { params: { top_k: 20, min_similarity: 0 } });
const distCache = new Map();
/** Every passage the baseline retrieval returns (top 20, no threshold), per question. Comes from the simulator. */
const distribution = (base, datasetId) => {
	const probe = probeOf(base);
	const key = `${RC.signature(probe)}|${datasetId}`;
	if (!distCache.has(key)) distCache.set(key, RC.casesOf(datasetId).map((c) => ({ c, items: RC.simulateCase(probe, c).retrieved.map((x) => ({ rank: x.rank, score: x.score, gold: x.gold })) })));
	return distCache.get(key);
};
const countsAt = (dist, k, min) => {
	const out = { goldTotal: 0, goldKept: 0, otherTotal: 0, otherKept: 0, empty: 0, uncoveredFed: 0, negatives: 0, noGold: 0, questions: dist.length };
	for (const row of dist) {
		const kept = row.items.filter((x) => x.rank <= k && x.score >= min);
		if (!kept.length) out.empty += 1;
		if (row.c.tag === "negative") { out.negatives += 1; if (kept.length) out.uncoveredFed += 1; } else if (!row.items.some((x) => x.gold)) out.noGold += 1;
		for (const x of row.items) {
			if (x.gold) { out.goldTotal += 1; if (kept.includes(x)) out.goldKept += 1; } else { out.otherTotal += 1; if (kept.includes(x)) out.otherKept += 1; }
		}
	}
	return out;
};
const pointLabel = (k, min) => `k ${k} · min ${Number(min).toFixed(2)}`;

const histogram = (dist, k, min) => {
	const w = 640; const h = 210; const pad = { l: 36, r: 12, t: 22, b: 34 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b;
	const gold = Array(BINS).fill(0); const other = Array(BINS).fill(0);
	for (const row of dist) for (const x of row.items) { const b = Math.min(BINS - 1, Math.floor(x.score * BINS)); if (x.gold) gold[b] += 1; else other[b] += 1; }
	const top = Math.max(1, ...gold.map((g, i) => g + other[i]));
	const bw = iw / BINS; const Y = (v) => (v / top) * ih;
	const X = (score) => pad.l + score * iw;
	const bars = gold.map((g, i) => { const lo = i / BINS; const below = lo + 1 / BINS <= min + 1e-9; const op = below ? 0.3 : 1; const ho = Y(other[i]); const hg = Y(g); const x = pad.l + i * bw + 1; return `<g opacity="${op}"><rect x="${x}" y="${pad.t + ih - ho}" width="${bw - 2}" height="${ho}" rx="2" fill="var(--fill-data)"><title>${other[i]} other passages scored ${lo.toFixed(2)} to ${(lo + 1 / BINS).toFixed(2)}</title></rect><rect x="${x}" y="${pad.t + ih - ho - hg}" width="${bw - 2}" height="${hg}" rx="2" fill="var(--accent-brand)"><title>${g} gold passages scored ${lo.toFixed(2)} to ${(lo + 1 / BINS).toFixed(2)}</title></rect></g>`; }).join("");
	const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => `<text x="${X(t)}" y="${h - pad.b + 16}" text-anchor="middle">${t.toFixed(2)}</text>`).join("");
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Score distribution of the baseline index"><line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}"/>${bars}${ticks}<text x="${pad.l + iw / 2}" y="${h - 4}" text-anchor="middle">similarity score</text><text x="${pad.l - 6}" y="${pad.t + 4}" text-anchor="end">${top}</text>
	<line x1="${X(min)}" x2="${X(min)}" y1="${pad.t - 10}" y2="${pad.t + ih}" stroke="var(--text-strong)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${X(min) + 6}" y="${pad.t - 2}" style="fill:var(--text-strong)">min ${Number(min).toFixed(2)}</text></svg>`;
};
const rankChart = (dist, k) => {
	const w = 640; const h = 210; const pad = { l: 36, r: 12, t: 22, b: 34 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b;
	const counts = Array(20).fill(0);
	for (const row of dist) for (const x of row.items) if (x.gold && x.rank <= 20) counts[x.rank - 1] += 1;
	const top = Math.max(1, ...counts); const bw = iw / 20;
	const bars = counts.map((n, i) => { const hh = (n / top) * ih; const kept = i + 1 <= k; return `<rect x="${pad.l + i * bw + 2}" y="${pad.t + ih - hh}" width="${bw - 4}" height="${hh}" rx="2" fill="${kept ? "var(--accent-brand)" : "var(--text-disabled)"}"><title>${n} questions have their gold passage at rank ${i + 1}</title></rect><text x="${pad.l + i * bw + bw / 2}" y="${h - pad.b + 16}" text-anchor="middle">${i + 1}</text>`; }).join("");
	const cx = pad.l + Math.min(20, k) * bw;
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Rank of the gold passage"><line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}"/>${bars}<text x="${pad.l + iw / 2}" y="${h - 4}" text-anchor="middle">rank of the gold passage</text><text x="${pad.l - 6}" y="${pad.t + 4}" text-anchor="end">${top}</text>
	<line x1="${cx}" x2="${cx}" y1="${pad.t - 10}" y2="${pad.t + ih}" stroke="var(--text-strong)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${cx + (k >= 17 ? -6 : 6)}" y="${pad.t - 2}" text-anchor="${k >= 17 ? "end" : "start"}" style="fill:var(--text-strong)">top_k ${k}</text></svg>`;
};
const countsHtml = (c) => `<div class="o10-counts">
	<div class="o10-count"><span class="l">${I("target", 14)}Gold passages kept</span><span class="v">${c.goldKept} / ${c.goldTotal}</span></div>
	<div class="o10-count"><span class="l">${I("file-text", 14)}Other passages kept</span><span class="v">${c.otherKept} / ${c.otherTotal}</span></div>
	<div class="o10-count"><span class="l">${I("circle-off", 14)}Questions with no passage left</span><span class="v">${c.empty} / ${c.questions}</span></div>
	<div class="o10-count"><span class="l">${I("message-circle-warning", 14)}Uncovered questions still fed</span><span class="v${c.uncoveredFed ? " err" : ""}">${c.uncoveredFed} / ${c.negatives}</span></div>
</div>${c.noGold ? `<p class="hint" style="margin:0">${c.noGold} questions have no gold passage in the 20 candidates, so no cut can fix them. Change the architecture or the index for those.</p>` : ""}`;
const liveHtml = (d) => { const dist = distribution(d.base, d.datasetId); return `${countsHtml(countsAt(dist, d.cur.k, d.cur.min))}<div class="o10-charts"><div class="stack gap4"><div class="caption">Similarity scores, gold in violet</div>${histogram(dist, d.cur.k, d.cur.min)}</div><div class="stack gap4"><div class="caption">Where the gold passage ranks</div>${rankChart(dist, d.cur.k)}</div></div>`; };

// ---------------------------------------------------------------- Experiments (level 1)
const cutPoints = (e) => { const d = RC.analyzeDesign(e.configs); if (!d.varying.length || !d.varying.every((v) => CUT_KEYS.includes(v.key))) return null; return e.configs.map((c) => pointLabel(c.params.top_k, c.params.min_similarity)); };
const experimentsScreen = () => {
	const tab = RC.val("o10-tab", "all");
	const tuning = RC.store.experiments.filter((e) => cutPoints(e));
	const rows = tab === "cuts" ? tuning : RC.store.experiments;
	return `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Tune passages per answer and the minimum similarity on the score distribution, then run only the points worth running.", actions: btn({ label: "New tuning", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.tabs("o10-tab", [{ id: "all", label: "All", count: RC.store.experiments.length }, { id: "cuts", label: "Cut tuning", icon: "filter", count: tuning.length }], tab)}
	${RC.table({ id: "o10-exps", columns: [...RC.expColumns(), { key: "points", label: "Cut points", icon: "filter", render: (e) => { const p = cutPoints(e); return p ? `<span class="row wrap" style="gap:4px">${p.slice(0, 3).map((x) => `<span class="tag">${esc(x)}</span>`).join("")}${p.length > 3 ? `<span class="small subtle">+${p.length - 3}</span>` : ""}</span>` : `<span class="subtle">-</span>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows, hint: "Cut tuning changes only top_k and the minimum similarity.", countLabel: `${rows.length} experiments`, selection: RC.expSelection(), empty: { icon: "filter", title: "No cut tuning yet", text: "Tune top_k and the minimum similarity on the score distribution, then pin the points to run.", action: btn({ label: "New tuning", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;
};

// ---------------------------------------------------------------- New tuning (level 2)
const tuningDraft = () => RC.ensureDraft(() => { const base = RC.newConfig("hybrid_rerank"); return { name: "", datasetId: "ds-rail", base, cur: { k: base.params.top_k, min: 0.3 }, points: [{ k: base.params.top_k, min: 0 }], configs: [], extraConfigs: [base], baselineId: null, hypothesis: "" }; });
const pointConfigs = (d) => d.points.map((p) => (p.k === d.base.params.top_k && p.min === d.base.params.min_similarity ? d.base : RC.cloneConfig(d.base, { params: { top_k: p.k, min_similarity: p.min } })));
const pointsTable = (d) => {
	if (!d.points.length) return RC.empty({ icon: "pin", title: "No points pinned", text: "Move the sliders, then pin the point. Each pinned point becomes one configuration of the experiment." });
	const dist = distribution(d.base, d.datasetId);
	const rows = d.points.map((p, i) => ({ p, i, c: countsAt(dist, p.k, p.min), e: RC.estimate(RC.cloneConfig(d.base, { params: { top_k: p.k, min_similarity: p.min } }), d.datasetId) }));
	return `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Point</th><th class="end">Gold kept</th><th class="end">Other kept</th><th class="end">No passage left</th><th class="end">Uncovered fed</th><th class="end">Est. latency p50</th><th class="end">Est. cost</th><th></th></tr></thead><tbody>${rows.map(({ p, i, c, e }) => `<tr><td><span class="mono strong">${esc(pointLabel(p.k, p.min))}</span>${i === 0 ? ' <span class="tag brand">baseline</span>' : ""}</td><td class="end mono">${c.goldKept} / ${c.goldTotal}</td><td class="end mono">${c.otherKept}</td><td class="end mono">${c.empty}</td><td class="end mono${c.uncoveredFed ? " err" : ""}">${c.uncoveredFed}</td><td class="end mono">${fmt.ms(e.latency_p50)}</td><td class="end mono">${fmt.cost(e.costTotal)}</td><td class="end">${RC.iconBtn({ icon: "crosshair", label: "Load on the sliders", act: "o10-load", arg: String(i) })}${RC.iconBtn({ icon: "x", label: "Remove point", act: "o10-unpin", arg: String(i) })}</td></tr>`).join("")}</tbody></table></div><p class="hint" style="margin:0">Counts come from the baseline retrieval. Correctness is only known after the run.</p>`;
};
const slider = (id, label, icon, value, min, max, step, act, rec) => `<div class="setting"><div class="setting-head"><label class="label" for="${id}-v">${I(icon, 14)}${esc(label)}</label><input class="setting-value" id="${id}-v" type="number" min="${min}" max="${max}" step="${step}" value="${value}" data-input="${act}"></div><input type="range" id="${id}-r" aria-label="${esc(label)}" min="${min}" max="${max}" step="${step}" value="${value}" data-input="${act}"><div class="setting-foot"><span class="grow">${min} · recommended ${esc(rec)} · ${max}</span></div></div>`;
const newScreen = () => {
	const d = tuningDraft();
	const arch = RC.ARCH[d.base.arch];
	const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "filter", title: "New tuning", sub: "See which passages each cut lets through before you spend a run." })}
	<div class="stepbar"><div class="sb-steps">${["Baseline", "Distribution", "Pinned points", "Review"].map((s, i) => `<button type="button" class="sb-step" data-act="scroll-to" data-arg="o10-step-${i}"><span class="n">${i + 1}</span>${s}</button>`).join("")}</div><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: `Run ${d.points.length} point${d.points.length === 1 ? "" : "s"}`, icon: "play", variant: "primary", act: "o10-launch", disabled: !d.points.length })}</div></div>
	<div class="section" id="o10-step-0"><div class="section-head">${I("flag", 16)}<span>1. Baseline</span><div class="sh-meta">${esc(arch.desc)}</div></div>
		<div class="choices">${CUT_ARCHS.map((a) => `<button type="button" class="choice" aria-pressed="${a.id === d.base.arch}" data-act="o10-arch" data-arg="${a.id}"><span class="c-ico">${I(a.icon, 16)}</span><span class="c-title">${esc(a.label)}</span><span class="c-desc">${esc(a.desc)}</span></button>`).join("")}</div>
		<div class="form-grid">${RC.select({ id: "o10-index", label: "Index (chunking)", icon: "layout-grid", value: d.base.index, options: RC.INDEXES.map((x) => ({ id: x.id, label: `${x.label} · ${fmt.int(x.chunks)} chunks` })), act: "o10-field", arg: "index" })}${RC.select({ id: "o10-model", label: "Answer model", icon: "cpu", value: d.base.answerModel, options: RC.ANSWER_MODELS, act: "o10-field", arg: "answerModel" })}${RC.select({ id: "o10-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>
	</div>
	<div class="section" id="o10-step-1"><div class="section-head">${I("chart-column", 16)}<span>2. Score distribution of the baseline index</span><div class="sh-meta">top 20 passages per question from ${esc(arch.label)} on ${esc(RC.INDEX[d.base.index].label)}, no threshold</div></div>
		<div class="panel">
			<div class="o10-sliders">${slider("o10-k", "Passages per answer (top_k)", "list-ordered", d.cur.k, 1, 20, 1, "o10-k", RC.PARAMS.top_k.rec)}${slider("o10-min", "Minimum similarity", "filter", d.cur.min.toFixed(2), 0, 0.8, 0.05, "o10-min", RC.PARAMS.min_similarity.rec)}</div>
			<div id="o10-live" class="stack gap16">${liveHtml(d)}</div>
			<div class="row wrap">${btn({ label: "Pin this point", icon: "pin", variant: "secondary", act: "o10-pin" })}${btn({ label: "Pin a top_k sweep at this threshold", icon: "list-ordered", variant: "text", act: "o10-sweep-k" })}${btn({ label: "Pin a threshold sweep at this top_k", icon: "filter", variant: "text", act: "o10-sweep-min" })}</div>
		</div>
	</div>
	<div class="section" id="o10-step-2"><div class="section-head">${I("pin", 16)}<span>3. Pinned points</span><div class="sh-meta">${d.points.length} configurations × ${cases} cases = ${d.points.length * cases} answers</div></div>${pointsTable(d)}</div>
	<div class="section" id="o10-step-3"><div class="section-head">${I("list-checks", 16)}<span>4. Review</span></div>
		<div class="form-grid">${RC.input({ id: "o10-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `Cut tuning on ${arch.label}` })}${RC.input({ id: "o10-hyp", label: "What do you expect?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "A threshold near 0.3 stops answers to uncovered questions." })}</div>
	</div>` };
};

// ---------------------------------------------------------------- Tuning result (level 2)
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const design = RC.analyzeDesign(exp.configs);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	const head = `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "filter", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} configurations · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}`;
	const error = exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : "";
	const hypothesis = exp.hypothesis ? `<p class="lede" style="margin:12px 0 16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : "";
	const live = exp.status === "running" ? RC.panel({ title: "Live progress", icon: "activity", body: RC.liveLanes(exp) }) : "";
	const cutOnly = design.varying.length > 0 && design.varying.every((v) => CUT_KEYS.includes(v.key));
	if (!cutOnly) {
		const changed = design.varying.map((v) => v.label.toLowerCase()).join(", ") || "nothing";
		return { title: exp.name, html: `${head}${error}${hypothesis}${RC.alert({ tone: "notice", title: "No cut curve for this experiment", body: `It changes ${esc(changed)}. Threshold studio draws curves when only top_k or the minimum similarity changes, so the scoreboard compares the configurations instead.` })}<div class="grid12" style="margin-top:12px">${live}${RC.panel({ title: "Scoreboard", icon: "trophy", body: RC.scoreboard(exp, { baselineDeltas: true }) })}${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp) })}</div>` };
	}
	const single = design.varying.length === 1 ? design.varying[0] : null;
	const points = exp.configs.map((c) => ({ c, k: c.params.top_k, min: c.params.min_similarity, agg: RC.expAgg(exp, c.id), res: exp.results[c.id] }))
		.sort((a, b) => (single?.key === "params.top_k" ? a.k - b.k : a.min - b.min || a.k - b.k));
	const xs = points.map((p) => (single ? single.valueOf(p.c) : `${p.k} · ${p.min.toFixed(2)}`));
	const xLabel = single ? single.label : "top_k · minimum similarity";
	for (const p of points) { p.falseAnswers = p.res.filter((r) => r.cause?.kind === "false_answer").length; p.empty = p.res.filter((r) => r.sentCount === 0 && RC.CASE[r.caseId].tag !== "negative").length; p.sent = RC.mean(p.res.map((r) => r.sentCount)); }
	const done = points.filter((p) => p.agg);
	const best = done.length ? [...done].sort((a, b) => b.agg.correctness - a.agg.correctness || a.agg.latency_p50 - b.agg.latency_p50)[0] : null;
	const safest = done.length ? [...done].sort((a, b) => a.falseAnswers - b.falseAnswers || b.agg.recall - a.agg.recall)[0] : null;
	const bestRecall = done.length ? [...done].sort((a, b) => b.agg.recall - a.agg.recall)[0] : null;
	const focus = RC.val("o10-focus", best ? best.c.id : points[0].c.id);
	const fp = points.find((p) => p.c.id === focus) || points[0];
	const lines = [
		{ name: "Evidence recall", color: "var(--series-2)", values: points.map((p) => p.agg?.recall ?? null) },
		{ name: "Context precision", color: "var(--series-3)", values: points.map((p) => p.agg?.context_precision ?? null), dash: true },
		{ name: "Correctness", color: "var(--series-1)", values: points.map((p) => p.agg?.correctness ?? null) },
	];
	const maxCount = Math.max(2, ...done.map((p) => Math.max(p.falseAnswers, p.empty)));
	const safety = [
		{ name: "False answers to uncovered questions", color: "var(--series-5)", values: points.map((p) => (p.agg ? p.falseAnswers : null)) },
		{ name: "Covered questions with no passage", color: "var(--series-4)", values: points.map((p) => (p.agg ? p.empty : null)), dash: true },
	];
	const bestIdx = best ? points.indexOf(best) : undefined;
	const legend = (series) => `<div class="legend">${series.map((s) => `<span><span class="swatch" style="background:${s.color}"></span>${esc(s.name)}</span>`).join("")}</div>`;
	const table = `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Point</th><th class="end">Passages sent</th><th class="end">Recall</th><th class="end">Precision</th><th class="end">Correctness</th><th class="end">False answers</th><th class="end">Latency p50</th></tr></thead><tbody>${points.map((p) => `<tr><td><button type="button" class="rowlink" data-act="ui-set" data-arg="o10-focus" data-value="${p.c.id}">${esc(pointLabel(p.k, p.min))}${I("chevron-right", 14)}</button>${p.c.id === exp.baselineId ? ' <span class="tag brand">baseline</span>' : ""}</td>${p.agg ? `<td class="end mono">${p.sent.toFixed(1)}</td><td class="end">${RC.meter(p.agg.recall, { best: p === bestRecall })}</td><td class="end">${RC.meter(p.agg.context_precision)}</td><td class="end">${RC.meter(p.agg.correctness, { best: p === best })}</td><td class="end mono${p.falseAnswers ? " err" : ""}">${p.falseAnswers}</td><td class="end mono">${fmt.ms(p.agg.latency_p50)}</td>` : `<td class="end" colspan="6"><span class="small subtle">${p.res.length} / ${RC.casesOf(exp.datasetId).length} cases</span></td>`}</tr>`).join("")}</tbody></table></div>`;
	return { title: exp.name, html: `${head}${error}${hypothesis}
	${RC.tiles([
		{ icon: "trophy", label: "Best correctness", value: best ? esc(pointLabel(best.k, best.min)) : "-", note: best ? `${fmt.pct(best.agg.correctness)} correct · ${fmt.ms(best.agg.latency_p50)} p50` : "waiting for results" },
		{ icon: "target", label: "Best recall", value: bestRecall ? esc(pointLabel(bestRecall.k, bestRecall.min)) : "-", note: bestRecall ? `${fmt.pct(bestRecall.agg.recall)} of the gold evidence sent` : "" },
		{ icon: "shield-check", label: "Fewest false answers", value: safest ? String(safest.falseAnswers) : "-", note: safest ? `at ${esc(pointLabel(safest.k, safest.min))}` : "" },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "the curves fill in live" : `${fmt.cost(done.reduce((a, p) => a + p.agg.costTotal, 0))} spent` },
	])}
	<div class="grid12">${live}
		${RC.panel({ cls: "span7", title: `Quality by ${xLabel}`, icon: "chart-line", body: `${RC.chart.line({ xs, series: lines, highlight: bestIdx, xLabel, act: "o10-point" })}${legend(lines)}` })}
		${RC.panel({ cls: "span5", title: "What the cut lets through", icon: "message-circle-warning", body: `${RC.chart.line({ xs, series: safety, yFmt: (v) => String(Math.round(v)), yMax: maxCount, xLabel, act: "o10-point" })}${legend(safety)}` })}
		${RC.panel({ cls: "span7", title: "Point by point", icon: "table-2", body: table })}
		${RC.panel({ cls: "span5", title: `Why cases fail at ${pointLabel(fp.k, fp.min)}`, icon: "circle-alert", body: RC.causeRows(fp.agg) })}
		${RC.panel({ title: "Every case at every point", icon: "grid-3x3", actions: `<span class="small subtle">columns follow the curve order · select a mark for its trace</span>`, body: RC.caseMatrix(exp, { configs: points.map((p) => p.c) }) })}
	</div>` };
};

// ---------------------------------------------------------------- Runs (level 1)
const runCuts = (r) => r.configs.map((c) => ("top_k" in c.params ? pointLabel(c.params.top_k, c.params.min_similarity ?? 0) : RC.ARCH[c.arch].short));
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "One question, several cuts: see which passages each cut lets through.", actions: btn({ label: "New run", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o10-runs", columns: [...RC.runColumns(), { key: "cuts", label: "Cuts", icon: "filter", render: (r) => `<span class="row wrap" style="gap:4px">${runCuts(r).slice(0, 3).map((x) => `<span class="tag">${esc(x)}</span>`).join("")}</span>` }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "Open a run for its passage scores and cut lines.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "history", title: "No runs yet", text: "Ask one question and compare where each cut drops its passages.", action: btn({ label: "New run", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New run (level 2)
const runDraft = () => RC.ensureDraft(() => { const base = RC.newConfig("hybrid"); return { name: "", datasetId: "ds-rail", question: RC.CASE.c06.q, base, points: [{ k: 5, min: 0 }, { k: 5, min: 0.3 }, { k: 8, min: 0.3 }], configs: [], extraConfigs: [base] }; });
/** Score bars of one result: violet gold, dashed lines at the configuration's minimum similarity and top_k. */
const scoreBars = (result, { k = result.k, min = result.minSim } = {}) => {
	const items = result.retrieved; const n = items.length; const w = 640; const h = 160; const pad = { l: 32, r: 12, t: 18, b: 24 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b; const bw = iw / Math.max(1, n);
	const Y = (v) => pad.t + ih - v * ih;
	const bars = items.map((x, i) => { const kept = x.rank <= k && x.score >= min; const fill = x.gold ? "var(--accent-brand)" : kept ? "var(--fill-data)" : "var(--text-disabled)"; return `<rect x="${pad.l + i * bw + 2}" y="${Y(x.score)}" width="${Math.max(2, bw - 4)}" height="${x.score * ih}" rx="2" fill="${fill}" opacity="${kept ? 1 : 0.45}"><title>Rank ${x.rank}: ${esc(x.chunk || "")} scored ${x.score.toFixed(2)}${kept ? ", sent" : ", dropped"}</title></rect><text x="${pad.l + i * bw + bw / 2}" y="${h - 8}" text-anchor="middle">${x.rank}</text>`; }).join("");
	const kx = pad.l + Math.min(n, k) * bw;
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Passage scores and cut lines">${[0, 0.5, 1].map((t) => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${pad.l - 6}" y="${Y(t) + 4}" text-anchor="end">${t.toFixed(1)}</text>`).join("")}${bars}
	${min > 0 ? `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(min)}" y2="${Y(min)}" stroke="var(--text-strong)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${w - pad.r}" y="${Y(min) - 5}" text-anchor="end" style="fill:var(--text-strong)">min ${min.toFixed(2)}</text>` : ""}
	${k < n ? `<line x1="${kx}" x2="${kx}" y1="${pad.t - 8}" y2="${pad.t + ih}" stroke="var(--text-strong)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${kx + 5}" y="${pad.t - 2}" style="fill:var(--text-strong)">top_k ${k}</text>` : ""}</svg>`;
};
const runPreview = (d) => {
	const c = RC.matchCase(d.question);
	const probe = RC.simulateCase(probeOf(d.base), c);
	const rows = d.points.map((p) => { const kept = probe.retrieved.filter((x) => x.rank <= p.k && x.score >= p.min); const gold = probe.retrieved.find((x) => x.gold); return { p, kept: kept.length, gold: gold ? kept.includes(gold) : null }; });
	return `<div class="small subtle">Closest dataset question: <span class="mono">${c.id}</span> ${esc(c.q)} · ${esc(RC.TAGS[c.tag])}</div>${scoreBars(probe, { k: 20, min: 0 })}
	<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Cut</th><th class="end">Passages sent</th><th class="end">Gold passage</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono strong">${esc(pointLabel(r.p.k, r.p.min))}</td><td class="end mono">${r.kept}</td><td class="end">${r.gold === null ? '<span class="subtle">not in the candidates</span>' : r.gold ? '<span class="tag brand">kept</span>' : '<span class="tag err">dropped</span>'}</td></tr>`).join("")}</tbody></table></div>`;
};
const newRunScreen = () => {
	const d = runDraft();
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "history", title: "New run", sub: "Ask one question and compare the passages each cut sends to the model." })}
	<div class="stepbar"><span class="strong">Question, baseline, cuts</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: `Run ${d.points.length} cut${d.points.length === 1 ? "" : "s"}`, icon: "play", variant: "primary", act: "o10-run", disabled: !d.points.length })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o10-q", label: "Question", icon: "message-square", value: d.question, act: "o10-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${["c06", "c04", "c13", "c20", "c09"].map((id) => `<button type="button" class="btn btn-text btn-sm" data-act="o10-pick-q" data-arg="${id}">${I("corner-down-right", 12)}${esc(RC.CASE[id].q.slice(0, 44))}...</button>`).join("")}</div>` })}
	${RC.section({ title: "Baseline", icon: "flag", body: `<div class="form-grid">${RC.select({ id: "o10-run-arch", label: "Architecture", icon: "sliders-horizontal", value: d.base.arch, options: CUT_ARCHS, act: "o10-run-arch" })}${RC.select({ id: "o10-run-index", label: "Index (chunking)", icon: "layout-grid", value: d.base.index, options: RC.INDEXES, act: "o10-field", arg: "index" })}</div>` })}
	${RC.section({ title: "Cuts to compare", icon: "filter", meta: btn({ label: "Add cut", icon: "plus", variant: "text", act: "o10-rp-add" }), body: `<div class="scroll-x"><table class="scoreboard o10-points"><thead><tr><th>top_k</th><th>Minimum similarity</th><th></th></tr></thead><tbody>${d.points.map((p, i) => `<tr><td><input class="input mono" type="number" min="1" max="20" step="1" value="${p.k}" aria-label="top_k of cut ${i + 1}" data-input="o10-rp" data-i="${i}" data-f="k"></td><td><input class="input mono" type="number" min="0" max="0.8" step="0.05" value="${p.min.toFixed(2)}" aria-label="Minimum similarity of cut ${i + 1}" data-input="o10-rp" data-i="${i}" data-f="min"></td><td class="end">${d.points.length > 1 ? RC.iconBtn({ icon: "x", label: "Remove cut", act: "o10-rp-remove", arg: String(i) }) : ""}</td></tr>`).join("")}</tbody></table></div>` })}
	${RC.section({ title: "Passage scores for this question", icon: "chart-column", meta: "from the baseline retrieval, before any cut", body: `<div id="o10-run-preview" class="stack">${runPreview(d)}</div>` })}` };
};

// ---------------------------------------------------------------- Run result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId];
	const max = RC.runLatency(run);
	return { title: "Run", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "message-square", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">${RC.panel({ title: "Passage scores per cut", icon: "chart-column", actions: `<span class="mono small subtle">${fmt.ms(Math.min(run.elapsed, max))} / ${fmt.ms(max)}</span>`, body: `${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const finished = run.elapsed >= r.latency; return `<div class="o10-cut"><div class="row wrap">${RC.cfgChip(cfg, i)}<span class="tag">${esc("top_k" in cfg.params ? pointLabel(r.k, r.minSim) : `${r.k} passages`)}</span><span class="small subtle">${r.sentCount} sent of ${r.pool} candidates</span><span class="grow"></span>${finished ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="mono small">${fmt.ms(r.latency)}</span>${btn({ label: "Trace", icon: "activity", variant: "text", act: "o10-trace", arg: `${run.id}|${cfg.id}` })}` : RC.pill("running", "Answering")}</div>${scoreBars(r)}${finished ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${I(RC.CAUSES[r.cause.kind].icon, 12)} ${esc(RC.CAUSES[r.cause.kind].label)}: ${esc(r.cause.detail)}</div>` : ""}` : RC.progress(Math.min(1, run.elapsed / r.latency))}</div>`; }).join("")}<div class="legend"><span><span class="swatch" style="background:var(--accent-brand)"></span>gold passage</span><span><span class="swatch" style="background:var(--fill-data)"></span>sent</span><span><span class="swatch" style="background:var(--text-disabled)"></span>dropped by the cut</span></div>` })}</div>` };
};

const syncSlider = (prefix, v, el) => { document.querySelectorAll(`#${prefix}-v, #${prefix}-r`).forEach((x) => { if (x !== el) x.value = v; }); };
const dedupe = (points) => points.filter((p, i) => points.findIndex((q) => q.k === p.k && q.min === p.min) === i);
RC.option({
	n: N, name: "Threshold studio", idea: "Tune top_k and the minimum similarity on the score distribution before you spend a run.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	actions: {
		"o10-arch": (el) => { const d = RC.draft; d.base.arch = el.dataset.arg; d.base.params = { ...RC.ARCH[el.dataset.arg].defaults }; d.points = dedupe(d.points.map((p) => ({ ...p }))); RC.render(); },
		"o10-pin": () => { const d = RC.draft; d.points = dedupe([...d.points, { ...d.cur }]); RC.render(); },
		"o10-sweep-k": () => { const d = RC.draft; d.points = dedupe([...d.points, ...[3, 5, 8, 12].map((k) => ({ k, min: d.cur.min }))]); RC.render(); },
		"o10-sweep-min": () => { const d = RC.draft; d.points = dedupe([...d.points, ...[0, 0.2, 0.3, 0.4, 0.5].map((min) => ({ k: d.cur.k, min }))]); RC.render(); },
		"o10-load": (el) => { const d = RC.draft; d.cur = { ...d.points[Number(el.dataset.arg)] }; RC.render(); },
		"o10-unpin": (el) => { const d = RC.draft; d.points = d.points.filter((_, i) => i !== Number(el.dataset.arg)); RC.render(); },
		"o10-launch": () => { const d = RC.draft; if (!d.points.length) return RC.toast("Pin at least one point first."); d.configs = pointConfigs(d); d.baselineId = d.configs[0].id; if (!d.name.trim()) d.name = `Cut tuning on ${RC.ARCH[d.base.arch].label}`; RC.launchDraft(); },
		"o10-point": (el, ev, ctx) => { const exp = RC.experiment(ctx.params.id); const design = RC.analyzeDesign(exp.configs); const single = design.varying.length === 1 ? design.varying[0] : null; const sorted = [...exp.configs].sort((a, b) => (single?.key === "params.top_k" ? a.params.top_k - b.params.top_k : a.params.min_similarity - b.params.min_similarity || a.params.top_k - b.params.top_k)); RC.set("o10-focus", sorted[Number(el.dataset.arg)].id); },
		"o10-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o10-rp-add": () => { const d = RC.draft; const last = d.points[d.points.length - 1] || { k: 5, min: 0 }; d.points.push({ k: Math.min(20, last.k + 2), min: last.min }); RC.render(); },
		"o10-rp-remove": (el) => { const d = RC.draft; d.points = d.points.filter((_, i) => i !== Number(el.dataset.arg)); RC.render(); },
		"o10-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const configs = dedupe(d.points).map((p) => RC.cloneConfig(d.base, { params: { top_k: p.k, min_similarity: p.min } })); const run = RC.createRun({ question: d.question, configs }); RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o10-trace": (el) => { const [runId, cfgId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { runId, cfgId, caseId: RC.run(runId).caseId }); },
	},
	inputs: {
		"o10-k": (el) => { const v = RC.clamp(Math.round(Number(el.value)), 1, 20); if (Number.isNaN(v)) return; RC.draft.cur.k = v; syncSlider("o10-k", v, el); RC.patch("o10-live", liveHtml(RC.draft)); },
		"o10-min": (el) => { let v = Number(el.value); if (Number.isNaN(v)) return; v = Math.round(RC.clamp(v, 0, 0.8) * 100) / 100; RC.draft.cur.min = v; syncSlider("o10-min", v, el); RC.patch("o10-live", liveHtml(RC.draft)); },
		"o10-field": (el) => { RC.draft.base[el.dataset.arg] = el.value; RC.render(); },
		"o10-question": (el) => { RC.draft.question = el.value; RC.patch("o10-run-preview", runPreview(RC.draft)); },
		"o10-run-arch": (el) => { const d = RC.draft; d.base.arch = el.value; d.base.params = { ...RC.ARCH[el.value].defaults }; RC.render(); },
		"o10-rp": (el) => { const d = RC.draft; const p = d.points[Number(el.dataset.i)]; const v = Number(el.value); if (Number.isNaN(v) || el.value === "") return; if (el.dataset.f === "k") p.k = RC.clamp(Math.round(v), 1, 20); else p.min = Math.round(RC.clamp(v, 0, 0.8) * 100) / 100; RC.patch("o10-run-preview", runPreview(d)); },
	},
});
})();
