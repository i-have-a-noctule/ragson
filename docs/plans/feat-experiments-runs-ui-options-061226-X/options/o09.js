/* Option 09: Tournament. Every configuration plays every other one, case by case; a win-rate table ranks them. */
(() => {
const { esc, icon: I, btn, fmt } = RC;
const N = 9;
const TIES = [{ id: "latency", label: "Faster wins ties", icon: "clock" }, { id: "cost", label: "Cheaper wins ties", icon: "coins" }];
if (!document.getElementById("o9-style")) {
	const s = document.createElement("style"); s.id = "o9-style";
	s.textContent = `.o9-rank{display:grid;grid-template-columns:28px minmax(0,1fr) auto 120px;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-hairline);font-size:13px}
.o9-rank:last-child{border-bottom:0}.o9-pos{font-family:var(--font-code);color:var(--text-subtle);text-align:right}.o9-rank.first .o9-pos{color:var(--accent-brand)}
.o9-rowlabel{display:flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:8px}
.o9-diag{display:grid;place-items:center;min-height:40px;border-radius:4px;background:var(--surface-nested);color:var(--text-disabled);font-family:var(--font-code)}
.o9-side{display:grid;gap:8px;align-content:start}`;
	document.head.appendChild(s);
}

// ---------------------------------------------------------------- duel model
const tieKey = (r, tie) => (tie === "cost" ? r.cost : r.latency);
/** Who wins one case: the correct answer; if both are right or both wrong, the faster (or cheaper) one. */
const caseWinner = (ra, rb, tie) => {
	if (ra.correct !== rb.correct) return { w: ra.correct ? "a" : "b", reason: "correct" };
	const ka = tieKey(ra, tie); const kb = tieKey(rb, tie);
	if (Math.abs(ka - kb) < (tie === "cost" ? 1e-7 : 1)) return { w: "tie", reason: "even" };
	return { w: ka < kb ? "a" : "b", reason: tie };
};
const duel = (exp, aId, bId, tie) => {
	const bm = Object.fromEntries(exp.results[bId].map((x) => [x.caseId, x]));
	const out = { a: [], b: [], tie: [] };
	for (const ra of exp.results[aId]) { const rb = bm[ra.caseId]; if (!rb) continue; const r = caseWinner(ra, rb, tie); out[r.w].push({ caseId: ra.caseId, ra, rb, reason: r.reason }); }
	out.n = out.a.length + out.b.length + out.tie.length;
	out.rate = out.n ? (out.a.length + out.tie.length / 2) / out.n : null;
	return out;
};
const standings = (exp, tie) => {
	const rows = exp.configs.map((c, i) => {
		const games = exp.configs.filter((o) => o !== c).map((o) => duel(exp, c.id, o.id, tie)).filter((d) => d.n);
		const beaten = games.filter((d) => d.rate > 0.5).length; const lost = games.filter((d) => d.rate < 0.5).length;
		return { c, i, beaten, lost, played: games.length, avg: games.length ? RC.mean(games.map((d) => d.rate)) : null, agg: RC.expAgg(exp, c.id) };
	});
	return rows.sort((a, b) => b.beaten - a.beaten || (b.avg ?? -1) - (a.avg ?? -1));
};
const cellColor = (rate) => (rate == null ? "var(--surface-raised)" : rate >= 0.5 ? `rgb(182 171 255 / ${(0.1 + (rate - 0.5) * 1.3).toFixed(2)})` : `rgb(255 138 122 / ${(0.1 + (0.5 - rate) * 1.3).toFixed(2)})`);
const tieOf = (id) => RC.val(`o9-tie-${id}`, "latency");

// ---------------------------------------------------------------- shared config list
const focusId = (d) => (d.configs.some((c) => c.id === RC.val("focusCfg")) ? RC.val("focusCfg") : d.configs[0]?.id);
const configList = (d) => `<div class="stack gap4">${d.configs.map((c, i) => `<div class="row"><button type="button" class="choice grow" style="grid-template-columns:auto 1fr" aria-pressed="${c.id === focusId(d)}" data-act="ui-set" data-arg="focusCfg" data-value="${c.id}"><span class="swatch" style="background:${RC.seriesColor(i)};margin-top:4px"></span><span class="c-title">${i + 1}. ${esc(RC.cfgName(c))}</span></button>${RC.iconBtn({ icon: "copy", label: "Duplicate", act: "cfg-duplicate", arg: c.id })}${RC.iconBtn({ icon: "trash-2", label: "Remove", act: "cfg-remove", arg: c.id, disabled: d.configs.length < 2 })}</div>`).join("")}</div>`;
const addArch = () => `<div style="max-width:320px">${RC.select({ id: "o9-add", label: "Add a contender", icon: "plus", value: "pick", options: [{ id: "pick", label: "Choose an architecture" }, ...RC.ARCHITECTURES], act: "o9-add-arch" })}</div>`;
const tieChoices = (current) => `<div class="choices">${TIES.map((t) => `<button type="button" class="choice" aria-pressed="${t.id === current}" data-act="o9-draft-tie" data-arg="${t.id}"><span class="c-ico">${I(t.icon, 16)}</span><span class="c-title">${esc(t.label)}</span><span class="c-desc">${t.id === "latency" ? "When both answers are right or both wrong, the lower latency takes the case." : "When both answers are right or both wrong, the lower cost takes the case."}</span></button>`).join("")}</div>`;

// ---------------------------------------------------------------- Experiments (level 1)
const champion = (e) => { const s = standings(e, tieOf(e.id)); return s[0]?.played ? s[0] : null; };
const experimentsScreen = () => `${RC.pageHeader({ icon: "flask-conical", title: "Experiments", sub: "Every configuration plays every other one on each case. The record ranks them.", actions: btn({ label: "New tournament", icon: "plus", variant: "primary", act: "nav", arg: "experiments/new" }) })}
	${RC.expTiles()}
	${RC.table({ id: "o9-exps", columns: [...RC.expColumns({ withSweep: false }), { key: "champ", label: "Champion", icon: "trophy", render: (e) => { const c = champion(e); return c ? `<div class="stack gap4"><span class="small strong">${esc(RC.cfgName(c.c))}</span><span class="small subtle mono">beats ${c.beaten} of ${c.played}</span></div>` : `<span class="subtle">-</span>`; } }, { key: "actions", label: "", render: (e) => `${e.status === "running" ? RC.iconBtn({ icon: "square", label: "Cancel", act: "exp-cancel", arg: e.id }) : RC.iconBtn({ icon: "rotate-ccw", label: "Rerun", act: "exp-rerun", arg: e.id })}${RC.confirmBtn({ key: `del-${e.id}`, label: "Delete", confirmLabel: "Delete?", act: "exp-delete", arg: e.id })}` }], rows: RC.store.experiments, hint: "Champion: the configuration that beats the most opponents case by case.", countLabel: `${RC.store.experiments.length} experiments`, selection: RC.expSelection(), empty: { icon: "swords", title: "No tournaments yet", text: "Pick three or more contenders and let them play every case.", action: btn({ label: "New tournament", icon: "plus", variant: "secondary", act: "nav", arg: "experiments/new" }) } })}`;

// ---------------------------------------------------------------- New tournament (level 2)
const expDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", configs: ["hybrid", "hybrid_rerank", "multi_query", "knowledge_graph"].map((a) => RC.newConfig(a)), baselineId: null, hypothesis: "", tie: "latency" }));
const newScreen = () => {
	const d = expDraft(); const focus = RC.draftConfig(focusId(d)); const m = d.configs.length; const cases = RC.casesOf(d.datasetId).length;
	return { live: false, html: `${RC.backLink("Experiments", "experiments")}
	${RC.pageHeader({ icon: "swords", title: "New tournament", sub: "Three or more contenders. Each pair plays every case of the dataset." })}
	<div class="stepbar"><span class="strong">${m} contenders · ${(m * (m - 1)) / 2} pairings × ${cases} cases</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "experiments" })}${btn({ label: "Start tournament", icon: "play", variant: "primary", act: "o9-launch", disabled: m < 3 })}</div></div>
	${RC.section({ title: "Contenders", icon: "users", meta: `${m} of at least 3`, body: `${configList(d)}${addArch()}${m < 3 ? RC.alert({ title: "Add more contenders", body: "A tournament needs at least three configurations to rank them." }) : ""}` })}
	${focus ? RC.section({ title: `Edit ${RC.cfgName(focus)}`, icon: "sliders-horizontal", body: RC.configEditor(focus) }) : ""}
	${RC.section({ title: "Tie-break", icon: "scale", body: tieChoices(d.tie) })}
	${RC.section({ title: "Review", icon: "list-checks", body: `<div class="form-grid">${RC.input({ id: "o9-name", label: "Name", icon: "tag", value: d.name, act: "draft-name", placeholder: `Tournament of ${m}` })}${RC.select({ id: "o9-dataset", label: "Dataset", icon: "database", value: d.datasetId, options: RC.DATASETS.map((x) => ({ id: x.id, label: `${x.name} · ${x.caseIds.length} cases` })), act: "draft-dataset" })}</div>${RC.input({ id: "o9-hyp", label: "Who do you expect to win?", icon: "lightbulb", value: d.hypothesis, act: "draft-hypothesis", placeholder: "Multi-query beats the reranker on most cases." })}` })}` };
};

// ---------------------------------------------------------------- Tournament result (level 2)
const matrixHtml = (exp, tie) => {
	const M = exp.configs.length;
	return `<div class="heat" style="grid-template-columns:minmax(140px,1.6fr) repeat(${M}, minmax(40px,1fr))"><span class="h-head" style="place-items:center start">row beats column</span>${exp.configs.map((c, i) => `<span class="h-head" title="${esc(RC.cfgName(c))}"><span class="row" style="gap:4px"><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${i + 1}</span></span>`).join("")}
	${exp.configs.map((a, i) => `<span class="o9-rowlabel" title="${esc(RC.cfgName(a))}"><span class="mono subtle">${i + 1}</span><span class="swatch" style="background:${RC.seriesColor(i)}"></span>${esc(RC.cfgName(a))}</span>${exp.configs.map((b) => { if (a === b) return `<span class="o9-diag" aria-hidden="true">·</span>`; const d = duel(exp, a.id, b.id, tie); return d.n ? `<button type="button" class="h-cell" style="background:${cellColor(d.rate)}" data-act="o9-duel" data-arg="${a.id}|${b.id}" aria-label="${esc(`${RC.cfgName(a)} against ${RC.cfgName(b)}: ${Math.round(d.rate * 100)}%`)}">${Math.round(d.rate * 100)}%</button>` : `<span class="o9-diag">-</span>`; }).join("")}`).join("")}</div>`;
};
const rankingHtml = (exp, tie) => standings(exp, tie).map((s, k) => `<div class="o9-rank${k === 0 && s.played ? " first" : ""}"><span class="o9-pos">${k === 0 && s.played ? I("trophy", 14) : k + 1}</span><span class="stack gap4">${RC.cfgChip(s.c, s.i)}<span class="small subtle">${s.agg ? `${RC.fmt.pct(s.agg.correctness)} correct · ${fmt.ms(s.agg.latency_p50)} p50` : "no cases yet"}</span></span><span class="mono small">${s.played ? `${s.beaten} W · ${s.lost} L` : "-"}</span>${s.avg != null ? RC.meter(s.avg, { best: k === 0 }) : `<span class="subtle">-</span>`}</div>`).join("");
const detailScreen = ({ params }) => {
	const exp = RC.experiment(params.id);
	if (!exp) return `${RC.backLink("Experiments", "experiments")}${RC.notFound("experiment", "experiments")}`;
	const tie = tieOf(exp.id); const st = standings(exp, tie); const top = st[0]?.played ? st[0] : null;
	const pairs = []; exp.configs.forEach((a, i) => exp.configs.slice(i + 1).forEach((b) => { const d = duel(exp, a.id, b.id, tie); if (d.n) pairs.push({ a, b, d }); }));
	const closest = [...pairs].sort((x, y) => Math.abs(x.d.rate - 0.5) - Math.abs(y.d.rate - 0.5))[0];
	const decided = pairs.reduce((acc, p) => { [...p.d.a, ...p.d.b].forEach((x) => { acc[x.reason === "correct" ? 0 : 1] += 1; }); return acc; }, [0, 0]);
	const actions = `${exp.status === "running" ? btn({ label: "Cancel", icon: "square", variant: "quiet", act: "exp-cancel", arg: exp.id }) : btn({ label: "Rerun", icon: "rotate-ccw", variant: "secondary", act: "exp-rerun", arg: exp.id })}${RC.confirmBtn({ key: `del-${exp.id}`, label: "Delete", confirmLabel: "Delete this experiment?", act: "exp-delete", arg: exp.id, variant: "quiet" })}`;
	return { title: exp.name, html: `${RC.backLink("Experiments", "experiments")}${RC.pageHeader({ icon: "swords", title: exp.name, sub: `${esc(RC.DATASET[exp.datasetId].name)} · ${exp.configs.length} contenders · ${RC.pill(exp.status, exp.status === "running" ? `Running ${Math.round(RC.expProgress(exp) * 100)}%` : undefined)}`, actions })}
	${exp.error ? RC.alert({ title: exp.error.title, body: esc(exp.error.body), action: btn({ label: "Try again", icon: "rotate-ccw", variant: "quiet", small: true, act: "exp-rerun", arg: exp.id }) }) : ""}
	${exp.hypothesis ? `<p class="lede" style="margin:12px 0 16px">${I("lightbulb", 14)} <span class="subtle">Expected:</span> ${esc(exp.hypothesis)}</p>` : ""}
	${RC.tiles([
		{ icon: "trophy", label: "Champion", value: top ? `${top.beaten} W · ${top.lost} L` : "-", note: top ? esc(RC.cfgName(top.c)) : "waiting for shared cases" },
		{ icon: "swords", label: "Closest rivalry", value: closest ? RC.fmt.pct(closest.d.rate) : "-", note: closest ? `${esc(RC.ARCH[closest.a.arch].short)} ${exp.configs.indexOf(closest.a) + 1} against ${esc(RC.ARCH[closest.b.arch].short)} ${exp.configs.indexOf(closest.b) + 1}` : "" },
		{ icon: "check-check", label: "Cases won by a right answer", value: decided[0] + decided[1] ? RC.fmt.pct(decided[0] / (decided[0] + decided[1])) : "-", note: `the rest by the tie-break (${tie})` },
		{ icon: "activity", label: "Answers scored", value: `${RC.expDone(exp)} / ${RC.expTotal(exp)}`, note: exp.status === "running" ? "the table updates as cases finish" : "select a cell for the cases" },
	])}
	<div class="grid12">
		${exp.status === "running" ? RC.panel({ title: "Live progress", icon: "activity", body: RC.liveLanes(exp) }) : ""}
		${RC.panel({ cls: "span7", title: "Win rate, row against column", icon: "grid-3x3", actions: RC.seg(`o9-tie-${exp.id}`, TIES.map((t) => ({ id: t.id, label: t.label, icon: t.icon })), tie, "Tie-break"), body: `${matrixHtml(exp, tie)}<div class="small subtle">A case goes to the configuration that answers correctly. When both are right or both wrong, the ${tie === "cost" ? "cheaper" : "faster"} one takes it. Violet: the row wins most cases.</div>` })}
		${RC.panel({ cls: "span5", title: "Standings", icon: "trophy", body: `<div>${rankingHtml(exp, tie)}</div><div class="small subtle">W and L count opponents beaten and lost to. The meter is the average win rate.</div>` })}
		${RC.panel({ title: "Scoreboard", icon: "list-ordered", body: RC.scoreboard(exp, { configs: st.map((s) => s.c) }) })}
		${RC.panel({ title: "Every case", icon: "grid-3x3", actions: `<span class="small subtle">select a mark for its trace</span>`, body: RC.caseMatrix(exp) })}
	</div>` };
};

// ---------------------------------------------------------------- Drawer: one pairing (level 3)
const duelDrawer = ({ expId, a, b }) => {
	const exp = RC.experiment(expId); if (!exp) return null;
	const ca = exp.configs.find((c) => c.id === a); const cb = exp.configs.find((c) => c.id === b); const tie = tieOf(exp.id); const d = duel(exp, a, b, tie);
	const reasonTag = (x, winner) => { if (x.reason === "correct") return `<span class="tag brand">only ${winner} correct</span>`; const diff = Math.abs(tieKey(x.ra, tie) - tieKey(x.rb, tie)); return `<span class="tag">${tie === "cost" ? `cheaper by ${fmt.cost(diff)}` : `faster by ${fmt.ms(diff)}`}</span>`; };
	const list = (rows, winner) => (rows.length ? `<table class="scoreboard"><tbody>${rows.map((x) => `<tr><td><span class="mono subtle">${x.caseId}</span> ${esc(RC.CASE[x.caseId].q)}</td><td>${reasonTag(x, winner)}</td><td class="end mono small">${fmt.ms(x.ra.latency)} · ${fmt.ms(x.rb.latency)}</td></tr>`).join("")}</tbody></table>` : `<p class="subtle small" style="margin:0">None.</p>`);
	return { title: `${exp.configs.indexOf(ca) + 1} against ${exp.configs.indexOf(cb) + 1}`, description: `${esc(RC.cfgName(ca))} against ${esc(RC.cfgName(cb))}: ${d.a.length} won, ${d.b.length} lost, ${d.tie.length} even on ${d.n} shared cases.`, wide: true,
		body: `${RC.section({ title: `Won by ${exp.configs.indexOf(ca) + 1}`, icon: "trophy", meta: `${d.a.length} cases · latency shown as row · column`, body: list(d.a, exp.configs.indexOf(ca) + 1) })}
		${RC.section({ title: `Won by ${exp.configs.indexOf(cb) + 1}`, icon: "circle-alert", meta: `${d.b.length} cases`, body: list(d.b, exp.configs.indexOf(cb) + 1) })}
		${RC.section({ title: "Even", icon: "equal", meta: `${d.tie.length} cases`, body: list(d.tie, "") })}`,
		actions: btn({ label: "Close", variant: "quiet", act: "drawer-close" }) };
};

// ---------------------------------------------------------------- Runs (level 1)
const runRanking = (run, tie) => {
	const rs = run.configs.map((c, i) => ({ c, i, r: run.results[c.id] }));
	return rs.map((x) => ({ ...x, wins: rs.filter((o) => o !== x && caseWinner(x.r, o.r, tie).w === "a").length })).sort((a, b) => b.wins - a.wins || tieKey(a.r, tie) - tieKey(b.r, tie));
};
const runsScreen = () => `${RC.pageHeader({ icon: "history", title: "Runs", sub: "Duels on one question: two configurations, one verdict.", actions: btn({ label: "New duel", icon: "plus", variant: "primary", act: "nav", arg: "runs/new" }) })}
	${RC.runTiles()}
	${RC.table({ id: "o9-runs", columns: [...RC.runColumns(), { key: "winner", label: "Winner", icon: "trophy", render: (r) => (r.status === "completed" && r.configs.length > 1 ? `<span class="small">${esc(RC.cfgName(runRanking(r, tieOf(r.id))[0].c))}</span>` : `<span class="subtle">-</span>`) }, { key: "actions", label: "", render: (r) => RC.confirmBtn({ key: `delrun-${r.id}`, label: "Delete", confirmLabel: "Delete?", act: "run-delete", arg: r.id }) }], rows: RC.store.runs, hint: "The right answer wins; between two right answers, the faster one.", countLabel: `${RC.store.runs.length} runs`, selection: RC.runSelection(), empty: { icon: "swords", title: "No duels yet", text: "Ask one question to two configurations and see which one wins.", action: btn({ label: "New duel", icon: "plus", variant: "secondary", act: "nav", arg: "runs/new" }) } })}`;

// ---------------------------------------------------------------- New duel (level 2)
const runDraft = () => RC.ensureDraft(() => ({ name: "", datasetId: "ds-rail", question: RC.CASES[4].q, configs: [RC.newConfig("hybrid_rerank"), RC.newConfig("knowledge_graph")], baselineId: null, tie: "latency" }));
const newRunScreen = () => {
	const d = runDraft();
	return { live: false, html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "swords", title: "New duel", sub: "Two configurations, one question. The right answer wins; the tie-break settles the rest." })}
	<div class="stepbar"><span class="strong">${esc(RC.ARCH[d.configs[0].arch].short)} against ${esc(RC.ARCH[d.configs[1].arch].short)}</span><div class="sb-actions">${btn({ label: "Cancel", variant: "quiet", act: "nav", arg: "runs" })}${btn({ label: "Start duel", icon: "play", variant: "primary", act: "o9-run" })}</div></div>
	${RC.section({ title: "Question", icon: "message-square", body: `${RC.input({ id: "o9-q", label: "Question", icon: "message-square", value: d.question, act: "o9-question", textarea: true })}<div class="row wrap"><span class="small subtle">From the dataset:</span>${RC.CASES.filter((_, i) => i % 4 === 2).map((c) => btn({ label: `${c.q.slice(0, 40)}...`, icon: "corner-down-right", variant: "text", small: true, act: "o9-pick-q", arg: c.id })).join("")}</div>` })}
	<div class="grid12">${d.configs.map((c, i) => `<div class="span6">${RC.section({ title: i ? "Challenger" : "Contender", icon: i ? "swords" : "shield", body: `<div class="row">${RC.cfgChip(c, i)}</div>${RC.configEditor(c)}` })}</div>`).join("")}</div>
	${RC.section({ title: "Tie-break", icon: "scale", body: tieChoices(d.tie) })}` };
};

// ---------------------------------------------------------------- Duel result (level 2)
const runDetailScreen = ({ params }) => {
	const run = RC.run(params.id);
	if (!run) return `${RC.backLink("Runs", "runs")}${RC.notFound("run", "runs")}`;
	const c = RC.CASE[run.caseId]; const max = RC.runLatency(run); const tie = tieOf(run.id); const done = run.status === "completed";
	const rank = runRanking(run, tie); const w = rank[0];
	let verdict = `<p class="subtle" style="margin:0">The verdict appears when every configuration has answered.</p>`;
	if (done && run.configs.length === 1) verdict = `<p style="margin:0">Only one configuration ran: ${RC.cfgChip(w.c, w.i)} answered ${w.r.correct ? "correctly" : "wrongly"} in <span class="mono">${fmt.ms(w.r.latency)}</span>. Start a new duel to compare it.</p>`;
	else if (done) {
		const second = rank[1]; const why = caseWinner(w.r, second.r, tie);
		const reason = why.reason === "correct" ? "it answered correctly and the other did not" : why.reason === "even" ? "both are even on correctness and on the tie-break" : `both are ${w.r.correct ? "right" : "wrong"}, and it is ${tie === "cost" ? `cheaper by ${fmt.cost(Math.abs(w.r.cost - second.r.cost))}` : `faster by ${fmt.ms(Math.abs(w.r.latency - second.r.latency))}`}`;
		verdict = `<div class="stack gap4"><span class="caption">Winner</span><div class="row wrap">${I("trophy", 16, "brand")}${RC.cfgChip(w.c, w.i)}</div><p style="margin:0">Wins because ${esc(reason)}.</p>${run.configs.length > 2 ? `<div class="hr"></div><div>${rank.map((x, k) => `<div class="o9-rank${k === 0 ? " first" : ""}"><span class="o9-pos">${k + 1}</span>${RC.cfgChip(x.c, x.i)}<span class="mono small">${x.wins} W</span><span class="mono small">${fmt.ms(x.r.latency)}</span></div>`).join("")}</div>` : ""}</div>`;
	}
	return { title: "Duel", html: `${RC.backLink("Runs", "runs")}${RC.pageHeader({ icon: "swords", title: run.question, sub: `${RC.pill(run.status)} <span class="subtle">${esc(RC.TAGS[c.tag])} · expected: ${esc(c.expected)}</span>`, actions: RC.confirmBtn({ key: `delrun-${run.id}`, label: "Delete", confirmLabel: "Delete this run?", act: "run-delete", arg: run.id, variant: "quiet" }) })}
	<div class="grid12">
		${RC.panel({ title: "Verdict", icon: "gavel", actions: RC.seg(`o9-tie-${run.id}`, TIES.map((t) => ({ id: t.id, label: t.label, icon: t.icon })), tie, "Tie-break"), body: verdict })}
		${run.configs.map((cfg, i) => { const r = run.results[cfg.id]; const ok = run.elapsed >= r.latency; return RC.panel({ cls: run.configs.length === 2 ? "span6" : "span4", title: i ? "Challenger" : "Contender", icon: i ? "swords" : "shield", actions: ok ? RC.btn({ label: "Open trace", icon: "activity", variant: "text", act: "o9-run-trace", arg: cfg.id }) : "", body: `<div class="o9-side"><div class="row">${RC.cfgChip(cfg, i)}</div><div class="row wrap">${ok ? `${RC.pill(r.correct ? "pass" : "fail")}<span class="tag">${fmt.ms(r.latency)}</span><span class="tag">${fmt.cost(r.cost)}</span>${RC.causeBadge(r.cause)}` : RC.pill("running", "Answering")}</div>${ok ? `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote>${r.cause ? `<div class="small subtle">${esc(r.cause.detail)}</div>` : ""}` : ""}${RC.waterfall(r, { elapsed: run.elapsed, max })}</div>` }); }).join("")}
	</div>` };
};

// ---------------------------------------------------------------- registration
RC.option({
	n: N, name: "Tournament", idea: "Head-to-head matches on every case; a win-rate table ranks the configurations.",
	screens: { experiments: experimentsScreen, "experiments/new": newScreen, "experiments/detail": detailScreen, runs: runsScreen, "runs/new": newRunScreen, "runs/detail": runDetailScreen },
	drawers: { "o9-duel": duelDrawer },
	actions: {
		"o9-duel": (el, ev, ctx) => { const [a, b] = el.dataset.arg.split("|"); RC.openDrawer("o9-duel", { expId: ctx.params.id, a, b }); },
		"o9-draft-tie": (el) => { RC.draft.tie = el.dataset.arg; RC.render(); },
		"o9-launch": () => { const d = RC.draft; if (d.configs.length < 3) return RC.toast("Add at least three contenders."); const tie = d.tie; if (!d.name.trim()) d.name = `Tournament of ${d.configs.length}`; const exp = RC.launchDraft(); if (exp) { RC.ui.vals[`o9-tie-${exp.id}`] = tie; RC.render(); } },
		"o9-pick-q": (el) => { RC.draft.question = RC.CASE[el.dataset.arg].q; RC.render(); },
		"o9-run": () => { const d = RC.draft; if (!d.question.trim()) return RC.toast("Type a question first."); const tie = d.tie; const run = RC.createRun({ question: d.question, configs: d.configs }); RC.ui.vals[`o9-tie-${run.id}`] = tie; RC.draft = null; RC.go("runs/detail", { id: run.id }); },
		"o9-run-trace": (el, ev, ctx) => RC.openDrawer("case-trace", { runId: ctx.params.id, cfgId: el.dataset.arg }),
	},
	inputs: {
		"o9-question": (el) => { RC.draft.question = el.value; },
		"o9-add-arch": (el) => { if (el.value === "pick") return; const c = RC.newConfig(el.value); RC.draft.configs.push(c); RC.ui.vals.focusCfg = c.id; RC.render(); },
	},
});
})();
