/* Ragson Console prototype core: mock catalog, deterministic pipeline simulator, live engine, UI kit, shell and router.
 * Every option file (options/oNN.js) registers screens with RC.option({...}) and composes the kit below. */
(() => {
"use strict";
const RC = (window.RC = {});

// ---------------------------------------------------------------- utilities
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = typeof seed === "number" ? seed : hash(seed); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const quantile = (xs, q) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
Object.assign(RC, { esc, clamp, hash, rng, mean, quantile });

RC.fmt = {
	ms: (ms) => (ms == null || Number.isNaN(ms) ? "-" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`),
	pct: (v) => (v == null ? "-" : `${Math.round(v * 100)}%`),
	pct1: (v) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`),
	score: (v) => (v == null ? "-" : v.toFixed(2)),
	cost: (v) => (v == null ? "-" : `$${v.toFixed(v < 0.01 ? 5 : v < 1 ? 4 : 2)}`),
	int: (v) => Number(v).toLocaleString("en-US"),
	ago: (ts) => { const s = (Date.now() - ts) / 1000; if (s < 45) return "just now"; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; const d = Math.round(s / 86400); return `${d} day${d > 1 ? "s" : ""} ago`; },
	date: (ts) => new Date(ts).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
};

// ---------------------------------------------------------------- catalog
RC.PARAMS = {
	top_k: { label: "Passages per answer", short: "k", icon: "list-ordered", min: 1, max: 20, step: 1, rec: "3-10", desc: "How many passages reach the answer model." },
	min_similarity: { label: "Minimum similarity", short: "min", icon: "filter", min: 0, max: 0.8, step: 0.05, rec: "0.20-0.40", desc: "A passage below this score never reaches the model.", decimals: 2 },
	candidate_count: { label: "Candidates per search", short: "cand", icon: "layers", min: 5, max: 100, step: 5, rec: "20-50", desc: "How many candidates each search returns before the cut." },
	rank_fusion_k: { label: "Rank fusion constant (k)", short: "rrf", icon: "git-merge", min: 1, max: 200, step: 1, rec: "60", desc: "Each list adds 1 / (k + rank) to a passage." },
	rerank_candidate_count: { label: "Candidates to rerank", short: "rerank", icon: "arrow-up-down", min: 5, max: 50, step: 5, rec: "20-50", desc: "How many fused candidates the reranker scores." },
	judge_candidate_count: { label: "Candidates to judge", short: "judge", icon: "scale", min: 5, max: 50, step: 5, rec: "20-50", desc: "How many candidates the evidence judge reads." },
	drop_irrelevant: { label: "Drop passages judged irrelevant", short: "drop", icon: "ban", bool: true, rec: "on", desc: "The judge removes passages it marks as not relevant." },
	seed_chunk_count: { label: "Seed passages", short: "seeds", icon: "sprout", min: 1, max: 20, step: 1, rec: "5-10", desc: "Vector hits that start the graph walk." },
	max_hops: { label: "Maximum hops", short: "hops", icon: "waypoints", min: 0, max: 3, step: 1, rec: "1-2", desc: "How far the walk goes from each seed." },
	variant_count: { label: "Question variants", short: "variants", icon: "split", min: 1, max: 8, step: 1, rec: "3-5", desc: "Rewrites of the question, each searched apart." },
	max_iterations: { label: "Maximum agent turns", short: "turns", icon: "repeat", min: 1, max: 15, step: 1, rec: "3-6", desc: "The agent stops after this many tool calls." },
	search_result_count: { label: "Results per search", short: "results", icon: "list", min: 1, max: 20, step: 1, rec: "4-8", desc: "Passages each agent search returns." },
};

RC.ARCHITECTURES = [
	{ id: "simple", label: "Simple vector", short: "Simple", icon: "arrow-right", desc: "Embed the question, take the nearest passages, answer.", defaults: { top_k: 5, min_similarity: 0 }, steps: ["embed.query", "retrieve.vector", "answer.synthesize"], skill: { lookup: 0.86, multi_hop: 0.42, table: 0.62, policy: 0.72 }, sharp: 0.36 },
	{ id: "hybrid", label: "Hybrid BM25", short: "Hybrid", icon: "git-merge", desc: "Vector and keyword search, fused by rank.", defaults: { top_k: 5, min_similarity: 0, candidate_count: 20, rank_fusion_k: 60 }, steps: ["embed.query", "retrieve.vector", "retrieve.bm25", "fuse.reciprocal_rank_fusion", "answer.synthesize"], skill: { lookup: 0.92, multi_hop: 0.5, table: 0.78, policy: 0.78 }, sharp: 0.44 },
	{ id: "hybrid_rerank", label: "Hybrid + rerank", short: "Rerank", icon: "arrow-up-down", desc: "Hybrid search, then an LLM reorders the candidates.", defaults: { top_k: 5, min_similarity: 0, rerank_candidate_count: 20, rank_fusion_k: 60 }, steps: ["embed.query", "retrieve.vector", "retrieve.bm25", "fuse.reciprocal_rank_fusion", "rerank.llm", "answer.synthesize"], skill: { lookup: 0.95, multi_hop: 0.58, table: 0.82, policy: 0.88 }, sharp: 0.64 },
	{ id: "evidence_judge", label: "Evidence judge", short: "Judge", icon: "scale", desc: "An LLM judge keeps only passages that answer the question.", defaults: { top_k: 5, min_similarity: 0, judge_candidate_count: 20, drop_irrelevant: true }, steps: ["embed.query", "retrieve.vector", "retrieve.bm25", "fuse.reciprocal_rank_fusion", "rerank.evidence_judge", "answer.synthesize"], skill: { lookup: 0.94, multi_hop: 0.6, table: 0.8, policy: 0.9 }, sharp: 0.66 },
	{ id: "knowledge_graph", label: "Knowledge graph", short: "Graph", icon: "network", desc: "Vector seeds, then a walk over linked concepts.", defaults: { top_k: 6, min_similarity: 0, seed_chunk_count: 5, max_hops: 1 }, steps: ["embed.query", "graph.seed", "graph.expand", "graph.rank", "answer.synthesize"], skill: { lookup: 0.86, multi_hop: 0.86, table: 0.66, policy: 0.76 }, sharp: 0.42 },
	{ id: "multi_query", label: "Multi-query", short: "Multi-query", icon: "split", desc: "An LLM writes question variants; each is searched and fused.", defaults: { top_k: 5, min_similarity: 0, variant_count: 4, candidate_count: 10 }, steps: ["llm.variants", "embed.query", "retrieve.vector", "fuse.reciprocal_rank_fusion", "answer.synthesize"], skill: { lookup: 0.92, multi_hop: 0.68, table: 0.72, policy: 0.84 }, sharp: 0.5 },
	{ id: "agentic", label: "Agentic", short: "Agentic", icon: "bot", desc: "An agent plans searches with tools until it can answer.", defaults: { max_iterations: 5, search_result_count: 5 }, steps: ["agent.plan", "agent.tool", "agent.done", "answer.synthesize"], skill: { lookup: 0.94, multi_hop: 0.88, table: 0.84, policy: 0.88 }, sharp: 0.6 },
];
RC.ARCH = Object.fromEntries(RC.ARCHITECTURES.map((a) => [a.id, a]));

RC.INDEXES = [
	{ id: "fixed-512", label: "Fixed 512 tokens", chunker: "fixed", chunks: 1840, speed: 1.15, skill: { lookup: -0.02, multi_hop: -0.08, table: -0.18, policy: -0.1 } },
	{ id: "recursive-800", label: "Recursive 800", chunker: "recursive", chunks: 1210, speed: 1, skill: { lookup: 0, multi_hop: 0, table: 0, policy: 0 } },
	{ id: "semantic", label: "Semantic", chunker: "semantic", chunks: 1395, speed: 1.05, skill: { lookup: 0.02, multi_hop: 0.04, table: -0.02, policy: 0.08 } },
	{ id: "concept", label: "OKF concepts", chunker: "concept", chunks: 640, speed: 0.7, skill: { lookup: 0.04, multi_hop: 0.1, table: 0.16, policy: 0.03 } },
];
RC.INDEX = Object.fromEntries(RC.INDEXES.map((i) => [i.id, i]));

RC.ANSWER_MODELS = [
	{ id: "gpt-4.1-mini", label: "gpt-4.1-mini", vendor: "OpenAI", speed: 1, bonus: 0, input: 0.4, output: 1.6 },
	{ id: "claude-haiku-4-5", label: "claude-haiku-4-5", vendor: "Anthropic", speed: 0.85, bonus: 0.07, input: 1, output: 5 },
	{ id: "llama-3.3-70b", label: "llama-3.3-70b", vendor: "Meta via OpenRouter", speed: 1.35, bonus: -0.12, input: 0.13, output: 0.4 },
];
RC.ANSWER_MODEL = Object.fromEntries(RC.ANSWER_MODELS.map((m) => [m.id, m]));
RC.EMBEDDING_MODELS = [
	{ id: "text-embedding-3-small", label: "text-embedding-3-small", vendor: "OpenAI", ms: 70 },
	{ id: "bge-m3", label: "bge-m3 (local)", vendor: "Local", ms: 28 },
];
RC.EMBEDDING_MODEL = Object.fromEntries(RC.EMBEDDING_MODELS.map((m) => [m.id, m]));

RC.GROUPS = [
	{ id: "embedding", label: "Embedding" },
	{ id: "search", label: "Database fetch and search" },
	{ id: "scoring", label: "Scoring and ranking" },
	{ id: "llm_steps", label: "LLM steps before the answer" },
	{ id: "answer", label: "Answer generation" },
];
RC.STEPS = {
	"embed.query": { label: "Query embedding", group: "embedding" },
	"retrieve.vector": { label: "Vector search", group: "search" },
	"retrieve.bm25": { label: "BM25 search", group: "search" },
	"fuse.reciprocal_rank_fusion": { label: "Rank fusion", group: "scoring" },
	"rerank.llm": { label: "LLM rerank", group: "llm_steps" },
	"rerank.evidence_judge": { label: "Evidence judge", group: "llm_steps" },
	"llm.variants": { label: "Question variants", group: "llm_steps" },
	"graph.seed": { label: "Graph seeds", group: "search" },
	"graph.expand": { label: "Graph expand", group: "search" },
	"graph.rank": { label: "Graph rank", group: "scoring" },
	"agent.plan": { label: "Agent turn", group: "llm_steps" },
	"agent.tool": { label: "Agent search", group: "search" },
	"agent.done": { label: "Agent done", group: "scoring" },
	"answer.synthesize": { label: "Answer", group: "answer" },
};

RC.METRICS = [
	{ id: "correctness", label: "Correctness", icon: "check-check", higher: true, kind: "pct", desc: "Share of cases the judge marked correct." },
	{ id: "recall", label: "Evidence recall", icon: "target", higher: true, kind: "pct", desc: "Share of the gold evidence that reached the model." },
	{ id: "mrr", label: "MRR", icon: "list-ordered", higher: true, kind: "score", desc: "1 / rank of the first gold passage the model saw." },
	{ id: "context_precision", label: "Context precision", icon: "crosshair", higher: true, kind: "pct", desc: "Share of the passages sent that were relevant." },
	{ id: "groundedness", label: "Groundedness", icon: "anchor", higher: true, kind: "pct", desc: "Share of the answer supported by the passages." },
	{ id: "hallucination", label: "Hallucinated text", icon: "circle-alert", higher: false, kind: "pct", desc: "Share of answer characters with no support." },
	{ id: "latency_p50", label: "Latency p50", icon: "clock", higher: false, kind: "ms", desc: "Median time from question to answer." },
	{ id: "latency_p95", label: "Latency p95", icon: "timer", higher: false, kind: "ms", desc: "95th percentile time from question to answer." },
	{ id: "cost", label: "Cost per case", icon: "coins", higher: false, kind: "cost", desc: "Model spend per question." },
];
RC.METRIC = Object.fromEntries(RC.METRICS.map((m) => [m.id, m]));
RC.QUALITY_METRICS = ["correctness", "recall", "mrr", "context_precision", "groundedness", "hallucination"];
RC.metricFmt = (id, v) => { const k = RC.METRIC[id]?.kind; return k === "pct" ? RC.fmt.pct(v) : k === "ms" ? RC.fmt.ms(v) : k === "cost" ? RC.fmt.cost(v) : RC.fmt.score(v); };
RC.delta = (id, a, b) => {
	const m = RC.METRIC[id]; const d = b - a; const better = m.higher ? d > 0 : d < 0;
	const eps = m.kind === "pct" || m.kind === "score" ? 0.005 : m.kind === "ms" ? 5 : 0.00001;
	const cls = Math.abs(d) < eps ? "delta-flat" : better ? "delta-up" : "delta-down";
	const sign = d > 0 ? "+" : d < 0 ? "-" : "";
	const abs = Math.abs(d);
	const text = m.kind === "pct" ? `${sign}${(abs * 100).toFixed(1)} pts` : m.kind === "ms" ? `${sign}${RC.fmt.ms(abs)}` : m.kind === "cost" ? `${sign}${RC.fmt.cost(abs)}` : `${sign}${abs.toFixed(2)}`;
	return { d, text, cls, better: cls === "delta-up", worse: cls === "delta-down" };
};

RC.TAGS = { lookup: "Fact lookup", multi_hop: "Multi-hop", table: "Table and numbers", policy: "Procedure", negative: "Not in the manual" };
const C = (id, tag, difficulty, q, expected, wrong, source) => ({ id, tag, difficulty, q, expected, wrong, source });
RC.CASES = [
	C("c01", "lookup", 0.02, "What is the maximum speed for freight trains on the Cusco to Puno line?", "60 km/h for freight on the whole Cusco to Puno line.", "80 km/h on open track.", "speed-limits/cusco-puno.md"),
	C("c02", "lookup", 0.08, "Who authorises a track possession on a main line?", "The duty traffic controller, in writing, through the possession register.", "The station master on duty.", "safety/track-possessions.md"),
	C("c03", "table", 0.1, "How many litres of diesel does a GT26 locomotive carry?", "9,500 litres.", "7,200 litres.", "rolling-stock/gt26-specs.md"),
	C("c04", "policy", 0.12, "What must a driver do after passing a signal at danger?", "Stop at once, secure the train and call the traffic controller before any movement.", "Continue at caution to the next signal and report there.", "safety/spad-procedure.md"),
	C("c05", "multi_hop", 0.15, "Which depot maintains the locomotives that run the Machu Picchu service?", "Huanchac depot in Cusco.", "Arequipa depot.", "depots/huanchac.md"),
	C("c06", "negative", 0.05, "What is the first class ticket price on the Lima metro?", "The manual does not cover metro fares.", "4.50 soles.", null),
	C("c07", "table", 0.14, "What is the minimum curve radius on the Ollantaytambo branch?", "120 m.", "180 m.", "infrastructure/curves.md"),
	C("c08", "lookup", 0.04, "How often are axle counters inspected?", "Every 90 days.", "Every 30 days.", "maintenance/axle-counters.md"),
	C("c09", "multi_hop", 0.2, "What speed restriction applies on the bridge nearest to Juliaca station?", "30 km/h over the Torococha bridge.", "45 km/h over the Coata bridge.", "infrastructure/bridges.md"),
	C("c10", "policy", 0.16, "When can a train run with one failed brake car?", "Only to the next station with a workshop, at 40 km/h at most, with the controller's approval.", "At any time below 60 km/h.", "rolling-stock/brake-failures.md"),
	C("c11", "lookup", 0.06, "What radio channel do shunting teams use at Arequipa yard?", "Channel 4.", "Channel 2.", "operations/radio-channels.md"),
	C("c12", "negative", 0.1, "What is the pension contribution rate for train drivers?", "The manual does not cover pensions.", "13% of the gross salary.", null),
	C("c13", "table", 0.12, "What is the axle load limit on the Southern line?", "18.5 tonnes per axle.", "20 tonnes per axle.", "infrastructure/axle-loads.md"),
	C("c14", "multi_hop", 0.24, "Which signalling system protects the section of the 2024 derailment?", "Token block, between Sicuani and La Raya.", "Automatic block signalling.", "incidents/2024-la-raya.md"),
	C("c15", "policy", 0.1, "What is the procedure for a level crossing failure?", "Stop before the crossing, protect it by hand and cross at walking pace.", "Sound the horn and cross at 20 km/h.", "safety/level-crossings.md"),
	C("c16", "lookup", 0.05, "What is the rest period between two night shifts?", "At least 12 hours.", "10 hours.", "staff/rostering.md"),
	C("c17", "table", 0.18, "How long is the passing loop at Pomata?", "620 m.", "480 m.", "infrastructure/passing-loops.md"),
	C("c18", "multi_hop", 0.22, "Who signs the certificate after a GT26 engine overhaul?", "The quality engineer of Huanchac depot.", "The driver who takes the locomotive out.", "rolling-stock/overhauls.md"),
	C("c19", "policy", 0.14, "What must be done before coupling a fuel tank wagon?", "Earth the wagon, check the valve seals and write it in the dangerous goods log.", "Check the brakes only.", "safety/dangerous-goods.md"),
	C("c20", "negative", 0.02, "What is the wifi password at Cusco station?", "The manual does not cover station wifi.", "andina2026.", null),
	C("c21", "lookup", 0.07, "What is the maximum train length on the Southern line?", "540 m.", "600 m.", "operations/train-lengths.md"),
	C("c22", "table", 0.16, "What gradient limit applies between Cusco and Poroy?", "4.5% at most.", "3% at most.", "infrastructure/gradients.md"),
	C("c23", "multi_hop", 0.26, "Which control office handles possessions on the Puno lake shore section?", "The Juliaca control office.", "Puno station.", "operations/control-areas.md"),
	C("c24", "policy", 0.12, "How is a dead locomotive towed?", "Isolate its brakes, set the reverser to neutral and keep under 50 km/h.", "Couple it and tow at line speed.", "rolling-stock/towing.md"),
];
RC.CASE = Object.fromEntries(RC.CASES.map((c) => [c.id, c]));
const DISTRACTORS = ["operations/timetable-2026.md", "safety/general-rules.md", "rolling-stock/fleet-list.md", "infrastructure/route-map.md", "staff/training.md", "maintenance/schedules.md", "operations/station-codes.md", "safety/ppe.md", "depots/arequipa.md", "incidents/register.md", "operations/freight-wagons.md", "infrastructure/stations.md"];
RC.KNOWLEDGE_BASES = [{ id: "kb-rail", name: "Ferrovia Andina operations manual", documents: 86, defaultIndex: "recursive-800" }];
RC.DATASETS = [
	{ id: "ds-rail", name: "Rail operations QA", kb: "kb-rail", caseIds: RC.CASES.map((c) => c.id) },
	{ id: "ds-smoke", name: "Rail smoke set", kb: "kb-rail", caseIds: ["c01", "c03", "c04", "c05", "c06", "c09", "c13", "c20"] },
];
RC.DATASET = Object.fromEntries(RC.DATASETS.map((d) => [d.id, d]));
RC.casesOf = (datasetId) => RC.DATASET[datasetId].caseIds.map((id) => RC.CASE[id]);

// ---------------------------------------------------------------- configurations
let seq = 0;
RC.uid = (prefix) => `${prefix}-${(++seq).toString(36).padStart(3, "0")}${Math.floor(Math.random() * 1296).toString(36)}`;
RC.newConfig = (arch = "hybrid", extra = {}) => ({ id: RC.uid("cfg"), name: "", arch, index: "recursive-800", answerModel: "gpt-4.1-mini", embeddingModel: "text-embedding-3-small", params: { ...RC.ARCH[arch].defaults }, ...extra, params: { ...RC.ARCH[arch].defaults, ...(extra.params || {}) } });
RC.cloneConfig = (cfg, patch = {}) => ({ ...cfg, ...patch, id: RC.uid("cfg"), name: patch.name ?? "", params: { ...cfg.params, ...(patch.params || {}) } });
RC.signature = (cfg) => JSON.stringify([cfg.arch, cfg.index, cfg.answerModel, cfg.embeddingModel, Object.keys(cfg.params).sort().map((k) => [k, cfg.params[k]])]);
RC.paramFmt = (key, v) => { const p = RC.PARAMS[key]; if (p?.bool) return v ? "on" : "off"; return p?.decimals ? Number(v).toFixed(p.decimals) : String(v); };
RC.configFields = (cfg) => [
	{ key: "arch", label: "Architecture", value: RC.ARCH[cfg.arch].label },
	{ key: "index", label: "Index", value: RC.INDEX[cfg.index].label },
	{ key: "answerModel", label: "Answer model", value: cfg.answerModel },
	{ key: "embeddingModel", label: "Embedding model", value: cfg.embeddingModel },
	...Object.keys(cfg.params).map((k) => ({ key: `params.${k}`, label: RC.PARAMS[k].label, value: RC.paramFmt(k, cfg.params[k]), raw: cfg.params[k], param: k })),
];
RC.diffConfigs = (base, other) => {
	const a = Object.fromEntries(RC.configFields(base).map((f) => [f.key, f]));
	return RC.configFields(other).filter((f) => !a[f.key] || a[f.key].value !== f.value).map((f) => ({ key: f.key, label: f.label, from: a[f.key]?.value ?? "-", to: f.value, param: f.param }));
};
/** Auto name: the architecture plus every value that differs from its defaults. */
RC.cfgName = (cfg) => {
	if (cfg.name) return cfg.name;
	const arch = RC.ARCH[cfg.arch];
	const bits = Object.keys(cfg.params).filter((k) => cfg.params[k] !== arch.defaults[k]).map((k) => `${RC.PARAMS[k].short} ${RC.paramFmt(k, cfg.params[k])}`);
	if (cfg.index !== "recursive-800") bits.push(RC.INDEX[cfg.index].label);
	if (cfg.answerModel !== "gpt-4.1-mini") bits.push(cfg.answerModel);
	if (cfg.embeddingModel !== "text-embedding-3-small") bits.push(cfg.embeddingModel);
	return [arch.label, ...bits].join(" · ");
};
/** Which fields vary across the configurations of an experiment: the design (single, sweep, grid, mixed). */
RC.analyzeDesign = (configs) => {
	const fields = configs.map((c) => Object.fromEntries(RC.configFields(c).map((f) => [f.key, f])));
	const keys = [...new Set(fields.flatMap((f) => Object.keys(f)))];
	const varying = keys.filter((k) => new Set(fields.map((f) => f[k]?.value ?? "-")).size > 1).map((k) => {
		const any = fields.find((f) => f[k])[k];
		const values = [...new Set(fields.map((f) => f[k]?.value ?? "-"))];
		const numeric = any.param && !RC.PARAMS[any.param].bool;
		if (numeric) values.sort((x, y) => Number(x) - Number(y));
		return { key: k, label: any.label, param: any.param, numeric, values, valueOf: (cfg) => RC.configFields(cfg).find((f) => f.key === k)?.value ?? "-" };
	});
	const numericVarying = varying.filter((v) => v.numeric);
	const kind = configs.length < 2 ? "single" : varying.length === 1 ? "sweep" : varying.length === 2 ? "grid" : "mixed";
	return { varying, kind, sweepParam: varying.length === 1 ? varying[0] : null, numericVarying };
};

// ---------------------------------------------------------------- simulator
/** Deterministic simulation of one configuration on one case. Same input, same result. */
RC.simulateCase = (cfg, c) => {
	// Draws shared by every configuration on one case (common random numbers), so a changed setting shows its own effect, not noise.
	const shared = rng(`case|${c.id}`);
	const u = { need: shared(), found: shared(), top: shared(), correct: shared(), recall: shared(), ground: shared() };
	const rankDraws = Array.from({ length: 64 }, shared);
	const r = rng(`${RC.signature(cfg)}|${c.id}`); // latency jitter, outliers and token counts only
	const arch = RC.ARCH[cfg.arch];
	const p = { ...arch.defaults, ...cfg.params };
	const model = RC.ANSWER_MODEL[cfg.answerModel];
	const index = RC.INDEX[cfg.index];
	const negative = c.tag === "negative";
	const q = clamp((arch.skill[c.tag] ?? 0.7) + (index.skill[c.tag] ?? 0) - c.difficulty, 0.05, 0.98);
	let pool = 20; let bonus = 0; let sharp = arch.sharp * 0.6 + q * 0.15; let turns = 0; let turnBudgetHit = false;
	if (cfg.arch === "hybrid") { pool = p.candidate_count; sharp -= Math.abs(Math.log(p.rank_fusion_k / 60)) * 0.04; }
	if (cfg.arch === "hybrid_rerank") { pool = p.rerank_candidate_count; sharp -= Math.abs(Math.log(p.rank_fusion_k / 60)) * 0.02; }
	if (cfg.arch === "evidence_judge") pool = p.judge_candidate_count;
	if (cfg.arch === "knowledge_graph") { pool = p.seed_chunk_count * (1 + p.max_hops * 3); if (c.tag === "multi_hop") bonus += [-0.3, 0, 0.05, 0.06][p.max_hops]; sharp -= p.max_hops * 0.05; }
	if (cfg.arch === "multi_query") { pool = Math.round(p.candidate_count * (p.variant_count + 1) * 0.6); bonus += Math.min(0.12, 0.03 * (p.variant_count - 1)); }
	if (cfg.arch === "agentic") {
		const need = 1 + (c.tag === "multi_hop" ? 2 : c.tag === "policy" ? 1 : 0) + (u.need < 0.3 ? 1 : 0);
		turns = Math.min(need, p.max_iterations); turnBudgetHit = need > p.max_iterations;
		pool = p.search_result_count * turns; bonus += turnBudgetHit ? -0.35 : 0;
	}
	const candBonus = cfg.arch === "agentic" ? 0.04 : clamp(0.07 * Math.log2(Math.max(1, pool) / 20), -0.22, 0.08);
	const found = !negative && u.found < clamp(q + candBonus + bonus, 0.03, 0.99);
	let rank = 1; while (found && rankDraws[(rank - 1) % 64] > clamp(sharp, 0.15, 0.92) && rank < pool) rank += 1;
	const k = cfg.arch === "agentic" ? Math.min(12, p.search_result_count * Math.max(1, Math.min(turns, 2))) : p.top_k;
	const minSim = cfg.arch === "agentic" ? 0 : p.min_similarity ?? 0;
	const listLength = Math.min(pool, Math.max(k + 4, 10));
	const top = 0.86 - (negative ? 0.3 : 0) - (c.tag === "table" ? 0.08 : 0) - u.top * 0.3;
	const docRng = rng(`${c.id}|docs`);
	const docs = DISTRACTORS.map((d) => [docRng(), d]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
	const retrieved = [];
	for (let i = 1; i <= listLength; i += 1) {
		const ir = rng(`case|${c.id}|${i}`);
		const score = clamp(top - (i - 1) * (0.02 + ir() * 0.014) - (i > 1 ? 0.04 : 0), 0.05, 0.99);
		const gold = found && i === rank;
		const doc = gold ? c.source : docs[(i - 1) % docs.length];
		const related = !gold && score > 0.55 && ir() < 0.35;
		let reason = null;
		if (i > k) reason = "top_k";
		else if (score < minSim) reason = "threshold";
		else if (cfg.arch === "evidence_judge" && p.drop_irrelevant && (gold ? ir() < 0.05 : !related && (score < 0.5 || ir() < 0.5))) reason = "judge";
		retrieved.push({ rank: i, doc, chunk: `${doc}#${1 + Math.floor(ir() * 24)}`, score, gold, related, sent: !reason, reason });
	}
	const sentList = retrieved.filter((x) => x.sent);
	const goldItem = retrieved.find((x) => x.gold);
	const goldSent = !!goldItem?.sent;
	let cut = null;
	if (!negative) {
		if (!found) cut = turnBudgetHit ? "turn_budget" : "not_retrieved";
		else if (!goldItem) cut = "top_k";
		else if (!goldItem.sent) cut = goldItem.reason;
	}
	// answer quality
	let pCorrect;
	if (negative) pCorrect = clamp(({ evidence_judge: 0.72, agentic: 0.66 })[cfg.arch] ?? 0.42, 0, 1) + minSim * 1.1 + (sentList.length === 0 ? 0.4 : 0);
	else if (goldSent) pCorrect = 0.9 + model.bonus - Math.max(0, sentList.length - 6) * 0.018 - c.difficulty * 0.3;
	else pCorrect = 0.1;
	pCorrect = clamp(pCorrect, 0.02, 0.98);
	const correct = u.correct < pCorrect;
	const abstained = negative ? correct : sentList.length === 0;
	const recall = negative ? 1 : goldSent ? (c.tag === "multi_hop" && u.recall > 0.55 + q * 0.3 ? 0.5 : 1) : 0;
	const goldPos = goldSent ? sentList.indexOf(goldItem) + 1 : 0;
	const mrr = negative ? 1 : goldPos ? 1 / goldPos : 0;
	const relevant = sentList.filter((x) => x.gold || x.related).length;
	const contextPrecision = sentList.length ? relevant / sentList.length : negative ? 1 : 0;
	const groundedness = clamp(abstained ? 0.97 : goldSent ? (correct ? 0.88 + u.ground * 0.1 : 0.66 + u.ground * 0.16) : sentList.length ? 0.42 + u.ground * 0.2 : 0.3, 0, 1);
	const hallucination = clamp((1 - groundedness) * 0.62, 0, 1);
	// latency
	const stages = []; let clock = 0;
	const jitter = () => 0.85 + r() * 0.3;
	const add = (step, ms, start = clock, advance = true) => { const s = { step, ms: Math.round(ms * jitter()), start }; stages.push(s); if (advance) clock = Math.max(clock, start + s.ms); return s; };
	const emb = RC.EMBEDDING_MODEL[cfg.embeddingModel].ms;
	const vector = (cands) => (42 + cands * 1.4) * index.speed;
	if (cfg.arch === "agentic") {
		for (let t = 0; t < turns; t += 1) { add("agent.plan", 650 + r() * 420); add("embed.query", emb); add("agent.tool", 150 + p.search_result_count * 11); }
		add("agent.done", 12);
	} else if (cfg.arch === "multi_query") {
		add("llm.variants", 620 + p.variant_count * 65);
		const s0 = clock; add("embed.query", emb * 1.3, s0); add("retrieve.vector", vector(p.candidate_count) * 1.35); add("fuse.reciprocal_rank_fusion", 4 + p.variant_count);
	} else if (cfg.arch === "knowledge_graph") {
		add("embed.query", emb); add("graph.seed", 55 + p.seed_chunk_count * 9); if (p.max_hops > 0) add("graph.expand", p.max_hops * (105 + p.seed_chunk_count * 15)); add("graph.rank", 16 + pool * 0.6);
	} else {
		add("embed.query", emb);
		const s0 = clock; const cand = cfg.arch === "simple" ? 20 : p.candidate_count ?? pool;
		add("retrieve.vector", vector(cand), s0, false); if (cfg.arch !== "simple") add("retrieve.bm25", 34 + cand * 0.6, s0, false);
		clock = s0 + Math.max(...stages.filter((s) => s.start === s0).map((s) => s.ms));
		if (cfg.arch !== "simple") add("fuse.reciprocal_rank_fusion", 4);
		if (cfg.arch === "hybrid_rerank") add("rerank.llm", 280 + p.rerank_candidate_count * 46);
		if (cfg.arch === "evidence_judge") add("rerank.evidence_judge", 410 + p.judge_candidate_count * 60);
	}
	let outlier = null;
	if (r() < 0.07) { const pick = stages[Math.floor(r() * stages.length)]; const extra = Math.round(pick.ms * (1.4 + r() * 1.6)); pick.ms += extra; pick.outlier = true; outlier = pick.step; stages.filter((s) => s.start > pick.start).forEach((s) => { s.start += extra; }); clock += extra; }
	add("answer.synthesize", (380 + sentList.length * 82 + (correct ? 0 : 40)) * model.speed);
	const latency = clock;
	// tokens and cost
	const promptTokens = 360 + sentList.length * 235 + turns * 900;
	const completionTokens = 70 + Math.round(r() * 110);
	const auxTokens = (cfg.arch === "hybrid_rerank" ? p.rerank_candidate_count * 140 : 0) + (cfg.arch === "evidence_judge" ? p.judge_candidate_count * 170 : 0) + (cfg.arch === "multi_query" ? 320 : 0);
	const cost = ((promptTokens + auxTokens) * model.input + completionTokens * model.output) / 1e6;
	// cause
	const slowest = [...stages].sort((a, b) => b.ms - a.ms)[0];
	const cause = RC.explainCase({ cfg, c, p, correct, negative, cut, goldItem, k, minSim, pool, sentList, goldPos, turns });
	const answer = negative ? (correct ? "The operations manual does not cover this question." : c.wrong) : correct ? c.expected : sentList.length === 0 ? "I could not find this in the operations manual." : c.wrong;
	return { caseId: c.id, configId: cfg.id, correct, correctness: correct ? clamp(0.82 + r() * 0.17, 0, 1) : clamp(0.04 + r() * 0.25, 0, 1), recall, mrr, context_precision: contextPrecision, groundedness, hallucination, latency, stages, retrieved, sentCount: sentList.length, pool, k, minSim, goldRank: found ? rank : null, cut, cause, slowest: slowest.step, outlier, promptTokens: promptTokens + auxTokens, completionTokens, cost, answer, turns };
};

RC.CAUSES = {
	not_retrieved: { label: "Evidence not retrieved", icon: "search-x", fix: "More candidates, another chunking or hybrid search" },
	top_k: { label: "Evidence ranked below the cut", icon: "scissors", fix: "Raise top_k or add a reranker" },
	threshold: { label: "Evidence under the minimum similarity", icon: "filter", fix: "Lower the minimum similarity" },
	judge: { label: "Judge dropped the evidence", icon: "scale", fix: "Turn off drop irrelevant or judge more candidates" },
	ignored: { label: "Model ignored the evidence", icon: "eye-off", fix: "Send fewer passages or a stronger answer model" },
	false_answer: { label: "Answered a question the manual does not cover", icon: "message-circle-warning", fix: "Raise the minimum similarity or use an evidence judge" },
	turn_budget: { label: "Agent ran out of turns", icon: "repeat", fix: "Raise the maximum agent turns" },
};
RC.explainCase = ({ cfg, c, correct, negative, cut, goldItem, k, minSim, pool, sentList, goldPos, turns }) => {
	if (correct) return null;
	if (negative) return { kind: "false_answer", detail: `${sentList.length} passages scored over ${minSim.toFixed(2)} and looked related, so the model answered "${c.wrong}" instead of saying the manual has no answer.` };
	if (cut === "not_retrieved") return { kind: "not_retrieved", detail: `${c.source} was not in the ${pool} candidates of ${RC.ARCH[cfg.arch].label}. ${RC.INDEX[cfg.index].label} chunks did not match the question terms.` };
	if (cut === "turn_budget") return { kind: "turn_budget", detail: `The question needs more searches than the ${turns} turns allowed, so the agent answered before it found ${c.source}.` };
	if (cut === "top_k") return { kind: "top_k", detail: `${c.source} ranked ${goldItem ? goldItem.rank : "below the list"} of ${pool} candidates, but only ${k} passages reach the model.` };
	if (cut === "threshold") return { kind: "threshold", detail: `${c.source} scored ${goldItem.score.toFixed(2)}, under the minimum similarity of ${minSim.toFixed(2)}.` };
	if (cut === "judge") return { kind: "judge", detail: `The evidence judge marked ${c.source} as not relevant and removed it.` };
	return { kind: "ignored", detail: `${c.source} reached the model at position ${goldPos} of ${sentList.length}, but the answer used another passage.` };
};

RC.simulateConfig = (cfg, datasetId) => RC.casesOf(datasetId).map((c) => RC.simulateCase(cfg, c));
/** Aggregate a list of case results into experiment metrics. */
RC.aggregate = (results) => {
	if (!results?.length) return null;
	const lat = results.map((x) => x.latency);
	const stepMeans = {}; const groupMeans = Object.fromEntries(RC.GROUPS.map((g) => [g.id, 0]));
	for (const x of results) for (const s of x.stages) { stepMeans[s.step] = (stepMeans[s.step] || 0) + s.ms / results.length; groupMeans[RC.STEPS[s.step].group] += s.ms / results.length; }
	const causes = {};
	for (const x of results) if (x.cause) causes[x.cause.kind] = (causes[x.cause.kind] || 0) + 1;
	const byTag = {};
	for (const x of results) { const t = RC.CASE[x.caseId].tag; (byTag[t] ||= []).push(x); }
	return {
		n: results.length, correct: results.filter((x) => x.correct).length,
		correctness: mean(results.map((x) => (x.correct ? 1 : 0))), recall: mean(results.map((x) => x.recall)), mrr: mean(results.map((x) => x.mrr)),
		context_precision: mean(results.map((x) => x.context_precision)), groundedness: mean(results.map((x) => x.groundedness)), hallucination: mean(results.map((x) => x.hallucination)),
		latency_p50: quantile(lat, 0.5), latency_p95: quantile(lat, 0.95), latency_mean: mean(lat), cost: mean(results.map((x) => x.cost)), costTotal: results.reduce((a, x) => a + x.cost, 0),
		tokens: results.reduce((a, x) => a + x.promptTokens + x.completionTokens, 0), stepMeans, groupMeans, causes,
		byTag: Object.fromEntries(Object.entries(byTag).map(([t, xs]) => [t, { n: xs.length, correctness: mean(xs.map((x) => (x.correct ? 1 : 0))), recall: mean(xs.map((x) => x.recall)), latency_p50: quantile(xs.map((x) => x.latency), 0.5) }])),
		outliers: results.filter((x) => x.outlier).length,
	};
};
/** Estimate before a run: latency and cost only, never quality. */
RC.estimate = (cfg, datasetId) => { const a = RC.aggregate(RC.simulateConfig(cfg, datasetId)); return { latency_p50: a.latency_p50, cost: a.cost, costTotal: a.costTotal, groupMeans: a.groupMeans }; };

// ---------------------------------------------------------------- experiments and runs store
RC.store = { experiments: [], runs: [] };
const SPEED = 6; // virtual milliseconds per real millisecond for experiments
const RUN_SPEED = 2.2;
const makeExperiment = ({ name, datasetId, configs, baselineId, hypothesis = "", tags = [] }) => ({
	id: RC.uid("exp"), name: name || "Untitled experiment", datasetId, kbId: RC.DATASET[datasetId].kb, configs, baselineId: baselineId || configs[0].id, hypothesis, tags,
	status: "queued", createdAt: Date.now(), startedAt: null, finishedAt: null, results: Object.fromEntries(configs.map((c) => [c.id, []])), lanes: Object.fromEntries(configs.map((c) => [c.id, { i: 0, budget: 0, pending: null }])), error: null,
});
RC.createExperiment = (draft) => {
	const exp = makeExperiment(draft);
	exp.status = "running"; exp.startedAt = Date.now();
	RC.store.experiments.unshift(exp); RC.changed();
	return exp;
};
RC.experiment = (id) => RC.store.experiments.find((e) => e.id === id);
RC.run = (id) => RC.store.runs.find((r) => r.id === id);
RC.expTotal = (exp) => exp.configs.length * RC.DATASET[exp.datasetId].caseIds.length;
RC.expDone = (exp) => exp.configs.reduce((a, c) => a + exp.results[c.id].length, 0);
RC.expProgress = (exp) => RC.expDone(exp) / RC.expTotal(exp);
RC.expAgg = (exp, cfgId) => RC.aggregate(exp.results[cfgId]);
RC.cancelExperiment = (id) => { const e = RC.experiment(id); if (e?.status === "running") { e.status = "cancelled"; e.finishedAt = Date.now(); RC.changed(); RC.toast("Experiment cancelled. Finished cases stay in the results."); } };
RC.deleteExperiments = (ids) => { RC.store.experiments = RC.store.experiments.filter((e) => !ids.includes(e.id)); RC.changed(); };
RC.rerunExperiment = (id) => { const e = RC.experiment(id); return RC.createExperiment({ name: `${e.name} (rerun)`, datasetId: e.datasetId, configs: e.configs.map((c) => RC.cloneConfig(c, { name: c.name })), hypothesis: e.hypothesis, baselineId: undefined }); };
RC.finishInstantly = (exp) => { const cases = RC.casesOf(exp.datasetId); for (const c of exp.configs) exp.results[c.id] = cases.map((x) => RC.simulateCase(c, x)); exp.status = "completed"; };
/** Rank the configurations of an experiment by one metric. */
RC.ranking = (exp, metricId = "correctness") => {
	const m = RC.METRIC[metricId];
	return exp.configs.map((c, i) => ({ cfg: c, i, agg: RC.expAgg(exp, c.id) })).filter((x) => x.agg).sort((a, b) => (m.higher ? b.agg[metricId] - a.agg[metricId] : a.agg[metricId] - b.agg[metricId]));
};
RC.best = (exp, metricId) => RC.ranking(exp, metricId)[0];
/** Paired comparison: case by case, a against b. */
RC.pairCases = (exp, aId, bId) => {
	const a = Object.fromEntries(exp.results[aId].map((x) => [x.caseId, x]));
	const out = { fixed: [], broken: [], bothPass: [], bothFail: [], pending: [] };
	for (const rb of exp.results[bId]) { const ra = a[rb.caseId]; if (!ra) { out.pending.push(rb.caseId); continue; } (ra.correct && rb.correct ? out.bothPass : !ra.correct && rb.correct ? out.fixed : ra.correct && !rb.correct ? out.broken : out.bothFail).push({ caseId: rb.caseId, a: ra, b: rb }); }
	return out;
};
/** Non-dominated configurations: better or equal on quality and on latency. */
RC.pareto = (points) => points.filter((p) => !points.some((o) => o !== p && o.quality >= p.quality && o.latency <= p.latency && (o.quality > p.quality || o.latency < p.latency)));

RC.createRun = ({ question, configs, caseId }) => {
	const c = caseId ? RC.CASE[caseId] : RC.matchCase(question);
	const run = { id: RC.uid("run"), question: question || c.q, caseId: c.id, configs, status: "running", createdAt: Date.now(), elapsed: 0, results: Object.fromEntries(configs.map((cfg) => [cfg.id, RC.simulateCase(cfg, c)])) };
	RC.store.runs.unshift(run); RC.changed();
	return run;
};
RC.runLatency = (run) => Math.max(...run.configs.map((c) => run.results[c.id].latency));
RC.matchCase = (text) => {
	const words = new Set(String(text).toLowerCase().match(/[a-z0-9]+/g) || []);
	let best = RC.CASES[0]; let score = -1;
	for (const c of RC.CASES) { const s = (c.q.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2 && words.has(w)).length; if (s > score) { score = s; best = c; } }
	return best;
};

// Engine: advances running experiments and runs on a virtual clock.
let lastTick = performance.now();
const tick = () => {
	const now = performance.now(); const dt = Math.min(400, now - lastTick); lastTick = now; let changed = false;
	for (const exp of RC.store.experiments) {
		if (exp.status !== "running") continue;
		const cases = RC.casesOf(exp.datasetId); let allDone = true;
		for (const cfg of exp.configs) {
			const lane = exp.lanes[cfg.id];
			lane.budget += dt * SPEED;
			while (lane.i < cases.length) {
				lane.pending ||= RC.simulateCase(cfg, cases[lane.i]);
				if (lane.budget < lane.pending.latency) break;
				lane.budget -= lane.pending.latency; exp.results[cfg.id].push(lane.pending); lane.pending = null; lane.i += 1; changed = true;
			}
			if (lane.i < cases.length) allDone = false;
		}
		if (allDone) { exp.status = "completed"; exp.finishedAt = Date.now(); changed = true; RC.toast(`${exp.name} finished.`); }
	}
	for (const run of RC.store.runs) {
		if (run.status !== "running") continue;
		run.elapsed += dt * RUN_SPEED; changed = true;
		if (run.elapsed >= RC.runLatency(run)) { run.status = "completed"; run.elapsed = RC.runLatency(run); }
	}
	if (changed) RC.changed();
};
setInterval(tick, 120);

// ---------------------------------------------------------------- seed data
RC.seed = () => {
	RC.store.experiments = []; RC.store.runs = [];
	const H = 3600e3; const now = Date.now();
	const add = (draft, hoursAgo, status = "completed") => {
		const e = makeExperiment(draft); RC.finishInstantly(e);
		e.createdAt = now - hoursAgo * H; e.startedAt = e.createdAt + 20e3; e.finishedAt = e.startedAt + 6 * 60e3; e.status = status;
		RC.store.experiments.push(e); return e;
	};
	const archs = ["simple", "hybrid", "hybrid_rerank", "evidence_judge", "knowledge_graph", "multi_query", "agentic"].map((a) => RC.newConfig(a));
	add({ name: "Architecture bake-off", datasetId: "ds-rail", configs: archs, hypothesis: "A reranker beats plain vector search on procedures without doubling latency.", tags: ["architectures"] }, 74);
	const rr = RC.newConfig("hybrid_rerank");
	add({ name: "Passages per answer on Hybrid + rerank", datasetId: "ds-rail", configs: [2, 3, 5, 8, 12].map((k) => (k === 5 ? rr : RC.cloneConfig(rr, { params: { top_k: k } }))), baselineId: rr.id, hypothesis: "Past 8 passages the answer gets worse, not better.", tags: ["sweep", "top_k"] }, 50);
	const sv = RC.newConfig("simple", { params: { top_k: 8 } });
	add({ name: "Minimum similarity on Simple vector", datasetId: "ds-rail", configs: [0, 0.2, 0.3, 0.4, 0.5].map((m) => (m === 0 ? sv : RC.cloneConfig(sv, { params: { min_similarity: m } }))), baselineId: sv.id, hypothesis: "A threshold near 0.3 stops answers to questions the manual does not cover.", tags: ["sweep", "threshold"] }, 30);
	const hy = RC.newConfig("hybrid");
	add({ name: "Chunking for Hybrid BM25", datasetId: "ds-rail", configs: ["fixed-512", "recursive-800", "semantic", "concept"].map((ix) => (ix === "recursive-800" ? hy : RC.cloneConfig(hy, { index: ix }))), baselineId: hy.id, hypothesis: "Concept chunks fix the table questions.", tags: ["chunking"] }, 26);
	const grid = []; const g0 = RC.newConfig("hybrid_rerank");
	for (const rc of [10, 20, 40]) for (const k of [3, 5, 8]) grid.push(rc === 20 && k === 5 ? g0 : RC.cloneConfig(g0, { params: { rerank_candidate_count: rc, top_k: k } }));
	add({ name: "Rerank candidates by passages", datasetId: "ds-rail", configs: grid, baselineId: g0.id, hypothesis: "More rerank candidates only help when top_k is small.", tags: ["grid"] }, 6);
	const ag = RC.newConfig("agentic");
	const failed = add({ name: "Agent turn budget", datasetId: "ds-rail", configs: [2, 4, 6].map((t) => (t === 4 ? RC.cloneConfig(ag, { params: { max_iterations: 4 } }) : RC.cloneConfig(ag, { params: { max_iterations: t } }))), hypothesis: "Four turns are enough for multi-hop questions." , tags: ["sweep"] }, 3, "failed");
	for (const c of failed.configs) failed.results[c.id] = failed.results[c.id].slice(0, 9);
	failed.error = { title: "Answer model rejected the request", body: "OpenRouter returned 429 Too Many Requests for claude-haiku-4-5 after 27 of 72 cases. Wait for the rate limit to reset, then rerun the experiment." };
	const live = RC.newConfig("hybrid_rerank");
	const running = makeExperiment({ name: "Answer model shoot-out", datasetId: "ds-rail", configs: RC.ANSWER_MODELS.map((m, i) => (i === 0 ? live : RC.cloneConfig(live, { answerModel: m.id }))), hypothesis: "claude-haiku-4-5 is worth its price on procedures.", tags: ["models"] });
	running.status = "running"; running.startedAt = now - 8e3; running.createdAt = now - 10e3;
	RC.store.experiments.unshift(running);
	RC.store.experiments.sort((a, b) => b.createdAt - a.createdAt);
	const runSeeds = [
		["c04", [RC.newConfig("simple"), RC.newConfig("hybrid_rerank"), RC.newConfig("agentic")], 2],
		["c09", [RC.newConfig("hybrid"), RC.newConfig("knowledge_graph", { params: { max_hops: 2 } })], 5],
		["c06", [RC.newConfig("simple", { params: { top_k: 8 } }), RC.newConfig("simple", { params: { top_k: 8, min_similarity: 0.35 } })], 9],
		["c13", [RC.newConfig("hybrid"), RC.newConfig("hybrid", { index: "concept" })], 20],
		["c18", [RC.newConfig("multi_query"), RC.newConfig("evidence_judge")], 28],
		["c01", [RC.newConfig("simple")], 40],
		["c14", [RC.newConfig("agentic", { params: { max_iterations: 2 } }), RC.newConfig("agentic", { params: { max_iterations: 6 } })], 52],
	];
	for (const [caseId, configs, hoursAgo] of runSeeds) {
		const c = RC.CASE[caseId];
		const run = { id: RC.uid("run"), question: c.q, caseId, configs, status: "completed", createdAt: now - hoursAgo * H, elapsed: 0, results: Object.fromEntries(configs.map((cfg) => [cfg.id, RC.simulateCase(cfg, c)])) };
		run.elapsed = RC.runLatency(run); RC.store.runs.push(run);
	}
};

// ---------------------------------------------------------------- UI kit (all return HTML strings)
const attrs = (o = {}) => Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join("");
RC.attrs = attrs;
RC.icon = (name, size = 16, cls = "") => `<i data-lucide="${name}" class="i${size} ${cls}" aria-hidden="true"></i>`;
const I = RC.icon;
/** Button on the weight ladder. variant: primary | secondary | quiet | text. */
RC.btn = ({ label, icon, iconEnd, variant, act, arg, id, tone, disabled, small, title, type = "button", extra = {} }) => {
	if (!variant) throw new Error("RC.btn needs a variant");
	return `<button type="${type}" class="btn btn-${variant}${tone === "danger" ? " danger" : ""}${small ? " btn-sm" : ""}"${attrs({ "data-act": act, "data-arg": arg, id, disabled, title, ...extra })}>${icon ? I(icon, variant === "text" ? 14 : 16) : ""}<span>${esc(label)}</span>${iconEnd ? I(iconEnd, 14) : ""}</button>`;
};
RC.iconBtn = ({ icon, label, act, arg, tone, disabled, extra = {} }) => `<button type="button" class="icon-btn${tone === "danger" ? " danger" : ""}" aria-label="${esc(label)}" data-tip="${esc(label)}"${attrs({ "data-act": act, "data-arg": arg, disabled, ...extra })}>${I(icon, 16)}</button>`;
/** Destructive action with a second click. As an item it rests as an icon. */
RC.confirmBtn = ({ key, label, confirmLabel, icon = "trash-2", act, arg, variant = "icon" }) => {
	const armed = RC.ui.armed === key;
	if (variant === "icon") return armed ? `<button type="button" class="icon-btn armed" data-act="${act}" data-arg="${esc(arg ?? "")}">${I(icon, 14)}${esc(confirmLabel)}</button>` : `<button type="button" class="icon-btn danger" aria-label="${esc(label)}" data-tip="${esc(label)}" data-arm="${esc(key)}">${I(icon, 16)}</button>`;
	return armed ? RC.btn({ label: confirmLabel, icon, variant, tone: "danger", act, arg }) : RC.btn({ label, icon, variant, tone: "danger", extra: { "data-arm": key } });
};
RC.led = (state) => `<span class="led ${state}" aria-hidden="true"></span>`;
const STATUS = {
	completed: { icon: "check", text: "Completed", cls: "ok" }, running: { icon: "refresh-cw", text: "Running", cls: "run", spin: true }, queued: { icon: "clock", text: "Queued", cls: "idle" },
	failed: { icon: "circle-alert", text: "Failed", cls: "fail" }, cancelled: { icon: "ban", text: "Cancelled", cls: "idle" }, pass: { icon: "check", text: "Correct", cls: "ok" }, fail: { icon: "circle-alert", text: "Wrong", cls: "fail" },
};
RC.pill = (status, text) => { const s = STATUS[status] || STATUS.queued; return `<span class="pill ${s.cls}">${I(s.icon, 13, s.spin ? "spin" : "")}${esc(text ?? s.text)}</span>`; };
RC.statusLed = (status) => RC.led(status === "completed" ? "ok" : status === "running" ? "run" : status === "failed" ? "fail" : "idle");
RC.pageHeader = ({ icon, title, sub, actions = "" }) => `<header class="page-header"><div class="ph-tile">${I(icon, 20)}</div><div class="ph-text"><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="ph-actions">${actions}</div></header>`;
RC.backLink = (label, route, params = {}) => `<button type="button" class="backlink" data-act="nav" data-arg="${esc(route)}" data-params="${esc(JSON.stringify(params))}">${I("arrow-left", 14)}${esc(label)}</button>`;
RC.tiles = (tiles) => `<div class="tiles">${tiles.map((t) => `<div class="tile"><div class="t-label">${I(t.icon, 14)}${esc(t.label)}</div><div class="t-value${t.error ? " err" : ""}">${t.value}</div>${t.note ? `<div class="t-note">${t.note}</div>` : ""}</div>`).join("")}</div>`;
RC.panel = ({ title, icon, actions = "", body, cls = "span12", extra = "" }) => `<section class="panel ${cls}"${extra}>${title ? `<div class="panel-title">${I(icon, 16)}<span>${esc(title)}</span><div class="pt-actions">${actions}</div></div>` : ""}${body}</section>`;
RC.section = ({ title, icon, meta = "", body }) => `<section class="section"><div class="section-head">${I(icon, 16)}<span>${esc(title)}</span><div class="sh-meta">${meta}</div></div>${body}</section>`;
RC.tabs = (id, items, current) => `<div class="tabs" role="tablist">${items.map((t) => `<button type="button" role="tab" class="tab" aria-selected="${t.id === current}" data-act="ui-set" data-arg="${esc(id)}" data-value="${esc(t.id)}">${t.icon ? I(t.icon, 14) : ""}${esc(t.label)}${t.count != null ? `<span class="count">${t.count}</span>` : ""}</button>`).join("")}</div>`;
RC.seg = (id, items, current, label = "") => `<div class="seg" role="group" aria-label="${esc(label)}">${items.map((t) => `<button type="button" aria-pressed="${t.id === current}" data-act="ui-set" data-arg="${esc(id)}" data-value="${esc(t.id)}">${t.icon ? I(t.icon, 13) : ""}${esc(t.label)}</button>`).join("")}</div>`;
RC.select = ({ id, label, icon, value, options, act, arg, hint }) => `<div class="field">${label ? `<label class="label" for="${id}">${I(icon, 14)}${esc(label)}</label>` : ""}<select class="select" id="${id}"${attrs({ "data-change": act, "data-arg": arg })}>${options.map((o) => `<option value="${esc(o.id)}"${o.id === value ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select>${hint ? `<div class="hint">${hint}</div>` : ""}</div>`;
RC.input = ({ id, label, icon, value = "", act, arg, placeholder = "", hint, textarea }) => `<div class="field"><label class="label" for="${id}">${I(icon, 14)}${esc(label)}</label>${textarea ? `<textarea class="input" id="${id}" placeholder="${esc(placeholder)}"${attrs({ "data-input": act, "data-arg": arg })}>${esc(value)}</textarea>` : `<input class="input" id="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"${attrs({ "data-input": act, "data-arg": arg })}>`}${hint ? `<div class="hint">${hint}</div>` : ""}</div>`;
RC.empty = ({ icon, title, text, action = "" }) => `<div class="empty"><div class="ph-tile">${I(icon, 20)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
RC.alert = ({ title, body, action = "", tone }) => `<div class="alert${tone === "notice" ? " notice" : ""}" role="${tone === "notice" ? "status" : "alert"}">${I(tone === "notice" ? "info" : "circle-alert", 16)}<div class="a-title">${esc(title)}</div><div>${action}</div><div class="a-body">${body}</div></div>`;
RC.progress = (v, status) => `<div class="progress${status === "completed" ? " done" : status === "failed" ? " fail" : ""}" role="progressbar" aria-valuenow="${Math.round(v * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${(v * 100).toFixed(1)}%"></i></div>`;
RC.meter = (v, { best = false, text } = {}) => `<span class="meter${best ? " best" : ""}"><span class="m-val mono">${text ?? RC.fmt.pct(v)}</span><span class="m-track"><span class="m-fill" style="width:${clamp(v, 0, 1) * 100}%;display:block"></span></span></span>`;
RC.seriesColor = (i) => `var(--series-${(i % 6) + 1})`;
RC.cfgChip = (cfg, i, { tag } = {}) => `<span class="row gap4" style="gap:6px"><span class="swatch" style="background:${RC.seriesColor(i)}"></span><span class="mono strong" style="font-size:12px">${esc(RC.cfgName(cfg))}</span>${tag ? ` <span class="tag brand">${esc(tag)}</span>` : ""}</span>`;
RC.diffTags = (base, cfg) => { const d = RC.diffConfigs(base, cfg); return d.length ? d.map((x) => `<span class="tag changed">${esc(x.label)} ${esc(x.from)} → ${esc(x.to)}</span>`).join(" ") : `<span class="tag brand">baseline</span>`; };
RC.latencyLegend = () => `<div class="lat-legend">${RC.GROUPS.map((g) => `<span data-group="${g.id}"><span class="lat-swatch"></span>${esc(g.label)}</span>`).join("")}</div>`;
/** One horizontal stacked bar of stage groups. max is the shared scale in ms. */
RC.latencyBar = (groupMeans, max) => `<div class="lat-bar">${RC.GROUPS.filter((g) => groupMeans[g.id] > 0).map((g) => `<span class="lat-seg" data-group="${g.id}" style="width:${(groupMeans[g.id] / max) * 100}%" title="${esc(g.label)}: ${RC.fmt.ms(groupMeans[g.id])}"></span>`).join("")}</div>`;
RC.latencyRows = (rows) => { const max = Math.max(1, ...rows.map((r) => Object.values(r.groupMeans).reduce((a, b) => a + b, 0))); return `<div>${rows.map((r) => `<div class="lat-row"><div>${r.label}</div>${RC.latencyBar(r.groupMeans, max)}<div class="num">${RC.fmt.ms(Object.values(r.groupMeans).reduce((a, b) => a + b, 0))}</div></div>`).join("")}</div>`; };
/** Stage waterfall of one case result. elapsed (ms) animates a live run. */
RC.waterfall = (result, { elapsed = Infinity, max } = {}) => {
	const total = max || result.latency; const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => RC.fmt.ms(total * f));
	return `<div class="waterfall"><div class="wf-axis"><span>Stage</span><span class="ticks">${ticks.map((t) => `<span>${t}</span>`).join("")}</span><span></span></div>${result.stages.filter((s) => s.start <= elapsed).map((s) => { const g = RC.STEPS[s.step].group; const shown = Math.min(s.ms, elapsed - s.start); const live = shown < s.ms; return `<div class="wf-row"><span class="wf-name" title="${esc(RC.STEPS[s.step].label)}">${esc(s.step)}${s.outlier ? " " + I("snail", 12, "err") : ""}</span><span class="wf-track"><span class="wf-bar${live ? " live" : ""}" data-group="${g}" style="left:${(s.start / total) * 100}%;width:${(shown / total) * 100}%"></span></span><span class="num${s.outlier ? " err" : ""}">${RC.fmt.ms(shown)}</span></div>`; }).join("")}</div>`;
};
/** Ranked passages with the cut line: what reached the model and why the rest did not. */
RC.passages = (result, { limit = 12 } = {}) => {
	const REASON = { top_k: `below top_k ${result.k}`, threshold: `under min ${result.minSim.toFixed(2)}`, judge: "judge dropped" };
	let cutShown = false;
	return `<div class="passages">${result.retrieved.slice(0, limit).map((x) => { let line = ""; if (!cutShown && x.reason === "top_k") { cutShown = true; line = `<div class="psg-cut">top_k ${result.k}: passages below this line never reach the model</div>`; } return `${line}<div class="psg ${x.sent ? "sent" : "dropped"}${x.gold ? " gold" : ""}"><span class="p-rank">#${x.rank}</span><span class="p-doc" title="${esc(x.chunk)}">${x.gold ? I("target", 12) + " " : ""}${esc(x.chunk)}</span><span class="num">${x.sent ? "" : `<span class="subtle" style="font-family:var(--font-ui)">${REASON[x.reason]}</span> `}${x.score.toFixed(2)}</span></div>`; }).join("")}${result.goldRank && result.goldRank > limit ? `<div class="psg-cut">gold passage at rank ${result.goldRank}</div>` : ""}</div>`;
};
RC.pipeline = (cfg, { hot } = {}) => `<div class="pipeline">${RC.ARCH[cfg.arch].steps.map((s, i) => `${i ? '<span class="link"></span>' : ""}<span class="node${RC.STEPS[s].group === "llm_steps" ? " llm" : RC.STEPS[s].group === "scoring" ? " score" : ""}${hot === s ? " hot" : ""}">${esc(s)}</span>`).join("")}</div>`;
RC.causeBadge = (cause) => (cause ? `<span class="tag err">${esc(RC.CAUSES[cause.kind].label)}</span>` : `<span class="tag brand">correct</span>`);

/** Setting card for one parameter of a draft configuration (a control). */
RC.setting = (cfg, key) => {
	const p = RC.PARAMS[key]; const v = cfg.params[key]; const def = RC.ARCH[cfg.arch].defaults[key]; const changed = v !== def;
	const id = `set-${cfg.id}-${key}`;
	if (p.bool) return `<div class="setting${changed ? " changed" : ""}" id="${id}"><div class="setting-head"><label class="label" for="${id}-v">${I(p.icon, 14)}${esc(p.label)}</label><input type="checkbox" id="${id}-v"${v ? " checked" : ""} data-change="cfg-param" data-cfg="${cfg.id}" data-param="${key}"></div><div class="setting-foot"><span class="grow">recommended ${esc(p.rec)}</span>${changed ? `<span class="tag changed">Changed</span>` : ""}</div></div>`;
	return `<div class="setting${changed ? " changed" : ""}" id="${id}"><div class="setting-head"><label class="label" for="${id}-v">${I(p.icon, 14)}${esc(p.label)}</label><input class="setting-value" id="${id}-v" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" data-input="cfg-param" data-cfg="${cfg.id}" data-param="${key}"></div><input type="range" aria-label="${esc(p.label)}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" data-input="cfg-param" data-cfg="${cfg.id}" data-param="${key}"><div class="setting-foot"><span class="grow">${p.min} · recommended ${esc(p.rec)} · default ${RC.paramFmt(key, def)} · ${p.max}</span>${changed ? `<button type="button" class="btn btn-text btn-sm" data-act="cfg-restore" data-cfg="${cfg.id}" data-param="${key}">${I("rotate-ccw", 12)}Restore</button>` : ""}</div></div>`;
};
/** Full configuration editor: architecture, index, models and every parameter. */
RC.configEditor = (cfg, { lockArch = false } = {}) => `<div class="stack gap16">
	<div class="form-grid">
		${lockArch ? "" : RC.select({ id: `arch-${cfg.id}`, label: "Architecture", icon: "sliders-horizontal", value: cfg.arch, options: RC.ARCHITECTURES, act: "cfg-field", arg: `${cfg.id}|arch` })}
		${RC.select({ id: `index-${cfg.id}`, label: "Index (chunking)", icon: "layout-grid", value: cfg.index, options: RC.INDEXES.map((x) => ({ id: x.id, label: `${x.label} · ${RC.fmt.int(x.chunks)} chunks` })), act: "cfg-field", arg: `${cfg.id}|index` })}
		${RC.select({ id: `model-${cfg.id}`, label: "Answer model", icon: "cpu", value: cfg.answerModel, options: RC.ANSWER_MODELS, act: "cfg-field", arg: `${cfg.id}|answerModel` })}
		${RC.select({ id: `emb-${cfg.id}`, label: "Embedding model", icon: "binary", value: cfg.embeddingModel, options: RC.EMBEDDING_MODELS, act: "cfg-field", arg: `${cfg.id}|embeddingModel` })}
	</div>
	<div class="form-grid">${Object.keys(cfg.params).map((k) => RC.setting(cfg, k)).join("")}</div>
</div>`;

// Charts (SVG with a fixed view box; they scale with the width of their panel)
RC.chart = {};
const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v || 1)); return Math.ceil(v / p) * p; };
/** Line chart. xs: labels. series: [{name, color, values:[number|null]}]. */
RC.chart.line = ({ xs, series, yFmt = RC.fmt.pct, yMin = 0, yMax, w = 640, h = 240, highlight, xLabel = "", act }) => {
	const pad = { l: 52, r: 16, t: 14, b: 38 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b;
	const all = series.flatMap((s) => s.values).filter((v) => v != null); const top = yMax ?? Math.max(yMin + 1e-6, ...all) * 1.08;
	const X = (i) => pad.l + (xs.length === 1 ? iw / 2 : (i / (xs.length - 1)) * iw); const Y = (v) => pad.t + ih - ((v - yMin) / (top - yMin)) * ih;
	const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMin + (top - yMin) * f);
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Line chart">${ticks.map((t) => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${pad.l - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(yFmt(t))}</text>`).join("")}
	${xs.map((x, i) => `<text x="${X(i)}" y="${h - pad.b + 18}" text-anchor="middle"${highlight === i ? ' style="fill:var(--accent-brand)"' : ""}>${esc(x)}</text>`).join("")}${xLabel ? `<text x="${pad.l + iw / 2}" y="${h - 4}" text-anchor="middle">${esc(xLabel)}</text>` : ""}
	${highlight != null ? `<line x1="${X(highlight)}" x2="${X(highlight)}" y1="${pad.t}" y2="${pad.t + ih}" stroke="var(--accent-brand)" stroke-dasharray="3 4"/>` : ""}
	${series.map((s) => { const pts = s.values.map((v, i) => (v == null ? null : [X(i), Y(v)])); const d = pts.filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(""); return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" ${s.dash ? 'stroke-dasharray="5 5"' : ""}/>${pts.map((p, i) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--surface-card)" stroke="${s.color}" stroke-width="2"${act ? ` data-act="${act}" data-arg="${i}" style="cursor:pointer"` : ""}><title>${esc(s.name)} · ${esc(xs[i])}: ${esc(yFmt(s.values[i]))}</title></circle>` : "")).join("")}`; }).join("")}</svg>`;
};
/** Scatter. points: [{x, y, label, color, r, dim, ring, arg}]. */
RC.chart.scatter = ({ points, xFmt = RC.fmt.ms, yFmt = RC.fmt.pct, xLabel = "", yLabel = "", w = 640, h = 300, frontier = [], act, yMin, xMax }) => {
	const pad = { l: 52, r: 20, t: 16, b: 40 }; const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b;
	const xmax = xMax ?? niceMax(Math.max(...points.map((p) => p.x)) * 1.1); const ylo = yMin ?? Math.max(0, Math.floor((Math.min(...points.map((p) => p.y)) - 0.08) * 10) / 10); const yhi = Math.min(1, Math.ceil((Math.max(...points.map((p) => p.y)) + 0.05) * 10) / 10);
	const X = (v) => pad.l + (v / xmax) * iw; const Y = (v) => pad.t + ih - ((v - ylo) / (yhi - ylo || 1)) * ih;
	const fr = frontier.map((id) => points.find((p) => p.arg === id)).filter(Boolean).sort((a, b) => a.x - b.x);
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Scatter chart">${[0, 0.25, 0.5, 0.75, 1].map((f) => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(ylo + (yhi - ylo) * f)}" y2="${Y(ylo + (yhi - ylo) * f)}"/><text x="${pad.l - 8}" y="${Y(ylo + (yhi - ylo) * f) + 4}" text-anchor="end">${esc(yFmt(ylo + (yhi - ylo) * f))}</text><text x="${X(xmax * f)}" y="${h - pad.b + 18}" text-anchor="middle">${esc(xFmt(xmax * f))}</text>`).join("")}
	<text x="${pad.l + iw / 2}" y="${h - 4}" text-anchor="middle">${esc(xLabel)}</text><text x="12" y="${pad.t + ih / 2}" text-anchor="middle" transform="rotate(-90 12 ${pad.t + ih / 2})">${esc(yLabel)}</text>
	${fr.length > 1 ? `<path d="${fr.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("")}" fill="none" stroke="var(--accent-brand)" stroke-width="1.5" stroke-dasharray="4 4"/>` : ""}
	${points.map((p) => `<g${act ? ` data-act="${act}" data-arg="${esc(p.arg)}" style="cursor:pointer"` : ""} opacity="${p.dim ? 0.35 : 1}"><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r || 6}" fill="${p.color}" ${p.ring ? 'stroke="var(--text-strong)" stroke-width="2"' : ""}><title>${esc(p.label)}: ${esc(yFmt(p.y))}, ${esc(xFmt(p.x))}</title></circle>${p.showLabel ? `<text x="${X(p.x) + 9}" y="${Y(p.y) + 4}" style="fill:var(--text-body)">${esc(p.label)}</text>` : ""}</g>`).join("")}</svg>`;
};
/** Horizontal bars as HTML rows (meters). rows: [{label, value, text, best, color}] with value in [0, 1]. */
RC.hbars = (rows) => `<div class="stack gap4">${rows.map((r) => `<div class="lat-row"><div>${r.label}</div><div class="lat-bar"><span class="lat-seg" style="width:${clamp(r.value, 0, 1) * 100}%;background:${r.color || (r.best ? "var(--accent-brand)" : "var(--fill-data)")}"></span></div><div class="num${r.best ? " brand" : ""}">${r.text}</div></div>`).join("")}</div>`;

/** Case matrix: rows are cases, columns are configurations, each mark opens the case trace. */
RC.caseMatrix = (exp, { configs = exp.configs, showQuestion = true } = {}) => {
	const cases = RC.casesOf(exp.datasetId);
	const cols = `${showQuestion ? "minmax(160px, 2fr) " : ""}repeat(${configs.length}, minmax(18px, 1fr))`;
	return `<div class="cm" style="grid-template-columns:${cols}">${showQuestion ? "<span></span>" : ""}${configs.map((c) => `<span class="mono subtle" style="font-size:10px;text-align:center" title="${esc(RC.cfgName(c))}">${exp.configs.indexOf(c) + 1}</span>`).join("")}${cases.map((c) => `${showQuestion ? `<span class="cm-q" title="${esc(c.q)}"><span class="mono subtle">${c.id}</span> ${esc(c.q)}</span>` : ""}${configs.map((cfg) => { const r = exp.results[cfg.id].find((x) => x.caseId === c.id); return `<button type="button" class="cm-cell ${r ? (r.correct ? "pass" : "fail") : "pending"}" aria-label="${esc(`${c.id} on ${RC.cfgName(cfg)}: ${r ? (r.correct ? "correct" : "wrong") : "pending"}`)}" ${r ? `data-act="open-trace" data-arg="${exp.id}|${cfg.id}|${c.id}"` : "disabled"}></button>`; }).join("")}`).join("")}</div>`;
};
/** Scoreboard of configurations by metrics, best value in violet. */
RC.scoreboard = (exp, { metrics = ["correctness", "recall", "context_precision", "groundedness", "latency_p50", "cost"], configs = exp.configs, baselineDeltas = false } = {}) => {
	const aggs = configs.map((c) => ({ c, a: RC.expAgg(exp, c.id) }));
	const base = RC.expAgg(exp, exp.baselineId);
	const best = Object.fromEntries(metrics.map((m) => { const vals = aggs.filter((x) => x.a).map((x) => x.a[m]); return [m, vals.length ? (RC.METRIC[m].higher ? Math.max(...vals) : Math.min(...vals)) : null]; }));
	return `<div class="scroll-x"><table class="scoreboard"><thead><tr><th>Configuration</th>${metrics.map((m) => `<th class="end">${esc(RC.METRIC[m].label)}</th>`).join("")}</tr></thead><tbody>${aggs.map(({ c, a }) => `<tr><td>${RC.cfgChip(c, exp.configs.indexOf(c), { tag: c.id === exp.baselineId ? "baseline" : "" })}</td>${metrics.map((m) => { if (!a) return `<td class="end"><span class="skel" style="display:inline-block;width:48px"></span></td>`; const isBest = a[m] === best[m] && configs.length > 1; const kind = RC.METRIC[m].kind; const cell = kind === "pct" && RC.METRIC[m].higher ? RC.meter(a[m], { best: isBest }) : `<span class="mono${isBest ? " best" : ""}">${RC.metricFmt(m, a[m])}</span>`; const dl = baselineDeltas && base && c.id !== exp.baselineId ? RC.delta(m, base[m], a[m]) : null; return `<td class="end">${cell}${dl ? `<div class="mono small ${dl.cls}">${dl.text}</div>` : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
};
/** Failure causes of one configuration, as rows with counts and the fix. */
RC.causeRows = (agg) => { const entries = Object.entries(agg?.causes || {}).sort((a, b) => b[1] - a[1]); if (!entries.length) return `<p class="subtle small" style="margin:0">No failed cases.</p>`; const max = Math.max(...entries.map((e) => e[1])); return `<div class="stack gap4">${entries.map(([k, n]) => `<div class="lat-row" style="grid-template-columns:minmax(0,1.3fr) minmax(60px,1fr) 32px"><div class="row" style="gap:6px">${I(RC.CAUSES[k].icon, 14, "err")}<span>${esc(RC.CAUSES[k].label)}</span></div><div><div class="lat-bar"><span class="lat-seg" style="width:${(n / max) * 100}%;background:var(--status-error)"></span></div><div class="subtle small" style="margin-top:2px">${esc(RC.CAUSES[k].fix)}</div></div><div class="num">${n}</div></div>`).join("")}</div>`; };

/** Official data table. columns: [{key, label, icon, end, sort(row), render(row)}]. */
RC.table = ({ id, columns, rows, rowKey = (r) => r.id, hint = "", countLabel = "", selection, empty, error, loading }) => {
	const sort = RC.ui.sort[id]; const sel = (RC.ui.sel[id] ||= new Set());
	let list = [...rows];
	if (sort) { const col = columns.find((c) => c.key === sort.key); if (col?.sort) list.sort((a, b) => { const x = col.sort(a); const y = col.sort(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; }); }
	for (const k of [...sel]) if (!rows.some((r) => rowKey(r) === k)) sel.delete(k);
	const selectable = selection ? list.filter((r) => !selection.blocked?.(r)) : [];
	const allOn = selectable.length && selectable.every((r) => sel.has(rowKey(r)));
	const someOn = selectable.some((r) => sel.has(rowKey(r)));
	const toolbar = selection && sel.size ? `<div class="dt-toolbar selecting"><span class="mono">${sel.size} selected</span>${RC.btn({ label: "Clear", icon: "x", variant: "quiet", small: true, act: "dt-clear", arg: id })}<div class="row" style="margin-left:auto">${selection.actions([...sel])}</div></div>` : `<div class="dt-toolbar"><span>${hint}</span><span class="dt-count">${countLabel}</span></div>`;
	let body;
	if (loading) body = `<tbody>${[1, 2, 3, 4].map(() => `<tr>${columns.map(() => `<td><div class="skel"></div></td>`).join("")}${selection ? "<td></td>" : ""}</tr>`).join("")}</tbody>`;
	else if (error) body = `<tbody><tr><td colspan="${columns.length + 1}" class="dt-state">${error}</td></tr></tbody>`;
	else if (!list.length) body = `<tbody><tr><td colspan="${columns.length + 1}">${RC.empty(empty)}</td></tr></tbody>`;
	else body = `<tbody>${list.map((r) => { const k = rowKey(r); const blocked = selection?.blocked?.(r); return `<tr class="${sel.has(k) ? "selected" : ""}">${selection ? `<td class="check"><span${blocked ? ` data-tip="${esc(blocked)}"` : ""}><input type="checkbox" aria-label="Select row" ${sel.has(k) ? "checked" : ""} ${blocked ? "disabled" : ""} data-act="dt-check" data-arg="${esc(id)}" data-key="${esc(k)}"></span></td>` : ""}${columns.map((c) => `<td class="${c.end ? "end" : ""}${c.key === "actions" ? " actions" : ""}">${c.render(r)}</td>`).join("")}</tr>`; }).join("")}</tbody>`;
	const head = `<thead><tr>${selection ? `<th class="check"><input type="checkbox" aria-label="Select all rows" ${allOn ? "checked" : ""} data-indeterminate="${!allOn && someOn}" data-act="dt-check-all" data-arg="${esc(id)}"></th>` : ""}${columns.map((c) => { const s = sort?.key === c.key; const ariaSort = s ? (sort.dir > 0 ? "ascending" : "descending") : null; const inner = `${c.icon ? I(c.icon, 13) : ""}${esc(c.label || "")}`; return `<th class="${c.end ? "end" : ""}"${ariaSort ? ` aria-sort="${ariaSort}"` : ""}>${c.sort ? `<button type="button" data-act="dt-sort" data-arg="${esc(id)}" data-key="${esc(c.key)}" data-first="${c.firstDir || (c.end ? -1 : 1)}">${inner}${s ? `<span class="sort">${I(sort.dir > 0 ? "arrow-up" : "arrow-down", 12)}</span>` : ""}</button>` : inner}</th>`; }).join("")}</tr></thead>`;
	return `<div class="dt">${toolbar}<div class="dt-scroll" data-scroll-key="dt-${esc(id)}"><table>${head}${body}</table></div></div>`;
};
RC.rowLink = (label, route, params) => `<button type="button" class="rowlink" data-act="nav" data-arg="${esc(route)}" data-params="${esc(JSON.stringify(params))}">${esc(label)}${I("chevron-right", 14)}</button>`;

// ---------------------------------------------------------------- shell, router, rendering
RC.options = [];
RC.option = (def) => { RC.options.push(def); RC.options.sort((a, b) => a.n - b.n); };
RC.ui = { sort: {}, sel: {}, armed: null, drawer: null, menu: false, vals: {} };
RC.val = (key, fallback) => (key in RC.ui.vals ? RC.ui.vals[key] : fallback);
RC.set = (key, value) => { RC.ui.vals[key] = value; RC.render(); };
RC.state = { optionN: 1, route: "experiments", params: {} };
RC.draft = null;
const SECTIONS = [
	{ group: "Run", items: [{ id: "experiments", label: "Experiments", icon: "flask-conical" }, { id: "runs", label: "Runs", icon: "history" }] },
	{ group: "Data", items: [{ id: "kb", label: "Knowledge bases", icon: "layers" }, { id: "ds", label: "Datasets", icon: "database" }] },
	{ group: "Configure", items: [{ id: "arch", label: "Architectures", icon: "sliders-horizontal" }, { id: "models", label: "Models", icon: "plug" }, { id: "storage", label: "Storage", icon: "server" }] },
];
const currentOption = () => RC.options.find((o) => o.n === RC.state.optionN) || RC.options[0];
RC.currentOption = currentOption;
const sectionOf = (route) => (route.startsWith("runs") ? "runs" : "experiments");

const railHtml = () => {
	const exps = RC.store.experiments; const running = exps.filter((e) => e.status === "running"); const failed = exps.filter((e) => e.status === "failed");
	const runsLive = RC.store.runs.filter((r) => r.status === "running");
	const status = { experiments: running.length ? `${running.length} running` : failed.length ? `${failed.length} failed` : `${exps.length} saved`, runs: runsLive.length ? `${runsLive.length} running` : `${RC.store.runs.length} runs` };
	const led = { experiments: running.length ? "run" : failed.length ? "fail" : "ok", runs: runsLive.length ? "run" : "ok" };
	const sec = sectionOf(RC.state.route);
	return `<div class="rail-head"><div class="rail-mark">${I("radar", 18)}${RC.led("ok")}</div><div><div class="rail-name">Ragson</div><div class="rail-health">Backend ok</div></div></div>
	<button type="button" class="rail-search" data-act="toast" data-arg="The command palette is not part of this prototype.">${I("search", 14)}Search<kbd>⌘K</kbd></button>
	${SECTIONS.map((g) => `<nav class="rail-group" aria-label="${g.group}"><div class="caption">${g.group}</div>${g.items.map((it) => { const live = it.id === "experiments" || it.id === "runs"; return live ? `<button type="button" class="rail-item" data-act="nav" data-arg="${it.id}"${sec === it.id ? ' aria-current="page"' : ""}>${I(it.icon, 18)}<span class="ri-label">${it.label}</span>${RC.led(led[it.id])}<span class="ri-status">${status[it.id]}</span></button>` : `<button type="button" class="rail-item" aria-disabled="true" data-tip="Not part of this prototype">${I(it.icon, 18)}<span class="ri-label">${it.label}</span></button>`; }).join("")}</nav>`).join("")}
	${running.length ? `<div class="rail-running"><div class="caption">Running now</div>${running.map((e) => `<button type="button" class="rr-item" data-act="nav" data-arg="experiments/detail" data-params='${esc(JSON.stringify({ id: e.id }))}'><span class="row">${I("flask-conical", 12)}<span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.name)}</span><span class="mono subtle">${Math.round(RC.expProgress(e) * 100)}%</span></span>${RC.progress(RC.expProgress(e))}</button>`).join("")}</div>` : ""}
	<div class="rail-foot">${RC.led("ok")}Backend ok · 4 models · 2 stores</div>`;
};
const crumbHtml = (title) => { const sec = sectionOf(RC.state.route); const s = SECTIONS[0].items.find((x) => x.id === sec); return `<div class="crumb">${I(s.icon, 16)}<span>Run</span>${I("chevron-right", 14)}<span class="${title ? "" : "here"}">${s.label}</span>${title ? `${I("chevron-right", 14)}<span class="here">${esc(title)}</span>` : ""}</div><div class="leds"><span>${RC.led("ok")}API</span><span>${RC.led("ok")}Models 4/4</span><span>${RC.led("ok")}Storage 2/2</span>${RC.iconBtn({ icon: "command", label: "Command palette", act: "toast", arg: "The command palette is not part of this prototype." })}</div>`; };
const optionBarHtml = () => { const o = currentOption(); return `${RC.iconBtn({ icon: "chevron-left", label: "Previous option", act: "option-step", arg: "-1" })}<button type="button" class="btn btn-quiet" data-act="option-menu" aria-expanded="${RC.ui.menu}"><span class="ob-num">${String(o.n).padStart(2, "0")} / ${RC.options.length}</span><span class="ob-title"><span class="ob-name">${esc(o.name)}</span></span>${I("chevrons-up-down", 14)}</button>${RC.iconBtn({ icon: "chevron-right", label: "Next option", act: "option-step", arg: "1" })}<span class="ob-idea">${esc(o.idea)}</span><span class="grow"></span>${RC.btn({ label: "Reset demo data", icon: "rotate-ccw", variant: "quiet", small: true, act: "reset-demo" })}`; };
const optionMenuHtml = () => `<div class="option-menu" role="menu">${RC.options.map((o) => `<button type="button" role="menuitem" data-act="option-go" data-arg="${o.n}" aria-current="${o.n === RC.state.optionN}"><span class="om-n">${String(o.n).padStart(2, "0")}</span><span class="om-name">${esc(o.name)}</span><span class="om-idea">${esc(o.idea)}</span></button>`).join("")}</div>`;

const ROUTE_TITLES = { "experiments/new": "New experiment", "runs/new": "New run" };
let renderQueued = false; let lastRender = 0; let pointerDown = false;
RC.changed = () => { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; const live = RC.liveScreen; const sinceLast = performance.now() - lastRender; const focusInForm = document.activeElement?.matches?.("input:not([type=checkbox]):not([type=range]), textarea, select"); if (live && !pointerDown && !focusInForm && sinceLast > 350) RC.render(); else if (live) { setTimeout(RC.changed, 360); updateShell(); } else updateShell(); }); };
const updateShell = () => { const rail = document.getElementById("rail"); if (rail) { rail.innerHTML = railHtml(); icons(rail); } };
const icons = (root) => { if (window.lucide) window.lucide.createIcons({ attrs: { "stroke-width": 1.5 }, root }); };
const ctxFor = () => ({ route: RC.state.route, params: RC.state.params, option: currentOption() });
RC.render = () => {
	lastRender = performance.now();
	const opt = currentOption(); const ctx = ctxFor();
	const screenFn = opt.screens[RC.state.route] || opt.screens[sectionOf(RC.state.route)];
	let out; try { out = screenFn(ctx); } catch (err) { console.error(err); out = { html: RC.alert({ title: "This screen failed to draw", body: esc(err.message) }) }; }
	if (typeof out === "string") out = { html: out };
	RC.liveScreen = out.live !== false;
	const keep = {}; document.querySelectorAll("[data-scroll-key]").forEach((el) => { keep[el.dataset.scrollKey] = [el.scrollTop, el.scrollLeft]; });
	document.getElementById("option-bar").innerHTML = optionBarHtml();
	document.getElementById("option-menu-root").innerHTML = RC.ui.menu ? optionMenuHtml() : "";
	document.getElementById("rail").innerHTML = railHtml();
	document.getElementById("wbar").innerHTML = crumbHtml(out.title ?? ROUTE_TITLES[RC.state.route]);
	document.getElementById("screen").innerHTML = out.html;
	renderDrawer(opt, ctx);
	document.querySelectorAll("[data-scroll-key]").forEach((el) => { const k = keep[el.dataset.scrollKey]; if (k) { el.scrollTop = k[0]; el.scrollLeft = k[1]; } });
	document.querySelectorAll("[data-indeterminate=true]").forEach((el) => { el.indeterminate = true; });
	icons(document.body);
	opt.afterRender?.(ctx);
};
const renderDrawer = (opt, ctx) => {
	const root = document.getElementById("overlay"); const d = RC.ui.drawer;
	if (!d) { root.innerHTML = ""; return; }
	const def = (opt.drawers?.[d.name] || RC.drawers[d.name])?.(d.data, ctx);
	if (!def) { root.innerHTML = ""; return; }
	const had = root.querySelector(".drawer");
	root.innerHTML = `<div class="scrim" data-act="drawer-close"></div><aside class="drawer${def.wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabindex="-1"><div class="drawer-head"><div class="grow"><h2 id="drawer-title">${esc(def.title)}</h2>${def.description ? `<p>${def.description}</p>` : ""}</div>${RC.iconBtn({ icon: "x", label: "Close", act: "drawer-close" })}</div><div class="drawer-body scroll-visible" data-scroll-key="drawer-${esc(d.name)}">${def.body}</div>${def.actions ? `<div class="drawer-actions">${def.actions}</div>` : ""}</aside>`;
	if (!had) root.querySelector(".drawer").focus();
};
RC.go = (route, params = {}) => { RC.state.route = route; RC.state.params = params; RC.ui.drawer = null; RC.ui.armed = null; if (route.endsWith("/new")) RC.draft = null; RC.render(); document.getElementById("workspace").scrollTop = 0; };
RC.openDrawer = (name, data) => { RC.ui.drawer = { name, data }; RC.render(); };
RC.closeDrawer = () => { RC.ui.drawer = null; RC.render(); };
let toastTimer;
RC.toast = (msg) => { const root = document.getElementById("toast-root"); if (!root) return; root.innerHTML = `<div class="toast" role="status">${I("info", 14)}${esc(msg)}</div>`; icons(root); clearTimeout(toastTimer); toastTimer = setTimeout(() => { root.innerHTML = ""; }, 3200); };
RC.patch = (id, html) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; icons(el); } };

// Draft helpers shared by every New experiment screen
RC.ensureDraft = (init) => { if (!RC.draft) RC.draft = init ? init() : { name: "", datasetId: "ds-rail", configs: [RC.newConfig("hybrid")], baselineId: null, hypothesis: "" }; if (!RC.draft.baselineId) RC.draft.baselineId = RC.draft.configs[0]?.id; return RC.draft; };
RC.draftConfig = (id) => RC.draft?.configs.find((c) => c.id === id) || RC.draft?.extraConfigs?.find((c) => c.id === id);
RC.launchDraft = () => {
	const d = RC.draft; if (!d || !d.configs.length) return null;
	const exp = RC.createExperiment({ name: d.name.trim() || `Experiment ${RC.store.experiments.length + 1}`, datasetId: d.datasetId, configs: d.configs, baselineId: d.baselineId, hypothesis: d.hypothesis, tags: d.tags || [] });
	RC.draft = null; RC.go("experiments/detail", { id: exp.id }); return exp;
};

// Core actions (options may override by name)
RC.actions = {
	nav: (el) => { RC.ui.menu = false; RC.go(el.dataset.arg, el.dataset.params ? JSON.parse(el.dataset.params) : {}); },
	toast: (el) => RC.toast(el.dataset.arg),
	"scroll-to": (el) => document.getElementById(el.dataset.arg)?.scrollIntoView({ behavior: "smooth", block: "start" }),
	"ui-set": (el) => RC.set(el.dataset.arg, el.dataset.value),
	"option-menu": () => { RC.ui.menu = !RC.ui.menu; RC.render(); },
	"option-go": (el) => RC.switchOption(Number(el.dataset.arg)),
	"option-step": (el) => { const i = RC.options.findIndex((o) => o.n === RC.state.optionN); const n = RC.options[(i + Number(el.dataset.arg) + RC.options.length) % RC.options.length].n; RC.switchOption(n); },
	"reset-demo": () => { RC.seed(); RC.ui = { sort: {}, sel: {}, armed: null, drawer: null, menu: false, vals: {} }; RC.draft = null; RC.go("experiments"); RC.toast("Demo data restored."); },
	"drawer-close": () => RC.closeDrawer(),
	"dt-sort": (el) => { const id = el.dataset.arg; const key = el.dataset.key; const cur = RC.ui.sort[id]; RC.ui.sort[id] = cur?.key === key ? { key, dir: -cur.dir } : { key, dir: Number(el.dataset.first) }; RC.render(); },
	"dt-check": (el, ev) => { const s = (RC.ui.sel[el.dataset.arg] ||= new Set()); const k = el.dataset.key; if (ev.shiftKey && RC.ui.lastCheck) { const boxes = [...document.querySelectorAll(`[data-act="dt-check"][data-arg="${el.dataset.arg}"]:not(:disabled)`)].map((b) => b.dataset.key); const [a, b] = [boxes.indexOf(RC.ui.lastCheck), boxes.indexOf(k)].sort((x, y) => x - y); boxes.slice(a, b + 1).forEach((x) => s.add(x)); } else if (s.has(k)) s.delete(k); else s.add(k); RC.ui.lastCheck = k; RC.render(); },
	"dt-check-all": (el) => { const s = (RC.ui.sel[el.dataset.arg] ||= new Set()); const boxes = [...document.querySelectorAll(`[data-act="dt-check"][data-arg="${el.dataset.arg}"]:not(:disabled)`)].map((b) => b.dataset.key); const all = boxes.every((k) => s.has(k)); boxes.forEach((k) => (all ? s.delete(k) : s.add(k))); RC.render(); },
	"dt-clear": (el) => { RC.ui.sel[el.dataset.arg] = new Set(); RC.render(); },
	"open-trace": (el) => { const [expId, cfgId, caseId] = el.dataset.arg.split("|"); RC.openDrawer("case-trace", { expId, cfgId, caseId }); },
	"exp-cancel": (el) => RC.cancelExperiment(el.dataset.arg),
	"exp-rerun": (el) => { const e = RC.rerunExperiment(el.dataset.arg); RC.go("experiments/detail", { id: e.id }); },
	"exp-delete": (el) => { RC.deleteExperiments(el.dataset.arg.split(",")); RC.ui.armed = null; RC.ui.sel = {}; RC.toast("Deleted."); if (RC.state.route === "experiments/detail") RC.go("experiments"); else RC.render(); },
	"run-delete": (el) => { const ids = el.dataset.arg.split(","); RC.store.runs = RC.store.runs.filter((r) => !ids.includes(r.id)); RC.ui.armed = null; RC.ui.sel = {}; RC.toast("Deleted."); if (RC.state.route === "runs/detail") RC.go("runs"); else RC.render(); },
	"draft-launch": () => RC.launchDraft(),
	"cfg-restore": (el) => { const cfg = RC.draftConfig(el.dataset.cfg); cfg.params[el.dataset.param] = RC.ARCH[cfg.arch].defaults[el.dataset.param]; RC.render(); },
	"cfg-remove": (el) => { const d = RC.draft; d.configs = d.configs.filter((c) => c.id !== el.dataset.arg); if (d.baselineId === el.dataset.arg) d.baselineId = d.configs[0]?.id; RC.render(); },
	"cfg-duplicate": (el) => { const d = RC.draft; const src = RC.draftConfig(el.dataset.arg) || d.configs[0]; const copy = RC.cloneConfig(src); d.configs.push(copy); RC.ui.vals.focusCfg = copy.id; RC.render(); },
	"draft-baseline": (el) => { RC.draft.baselineId = el.dataset.arg; RC.render(); },
};
RC.inputs = {
	"cfg-param": (el) => {
		const cfg = RC.draftConfig(el.dataset.cfg); const key = el.dataset.param; const p = RC.PARAMS[key];
		let v = p.bool ? el.checked : Number(el.value); if (!p.bool) { if (Number.isNaN(v)) return; v = clamp(v, p.min, p.max); if (p.decimals) v = Math.round(v * 100) / 100; }
		cfg.params[key] = v;
		const card = document.getElementById(`set-${cfg.id}-${key}`);
		if (card && !p.bool) { card.querySelectorAll("input").forEach((x) => { if (x !== el) x.value = v; }); card.classList.toggle("changed", v !== RC.ARCH[cfg.arch].defaults[key]); }
		currentOption().draftChanged?.(ctxFor(), cfg);
	},
	"cfg-field": (el) => { const [id, field] = el.dataset.arg.split("|"); const cfg = RC.draftConfig(id); cfg[field] = el.value; if (field === "arch") cfg.params = { ...RC.ARCH[el.value].defaults }; RC.render(); },
	"draft-name": (el) => { RC.draft.name = el.value; },
	"draft-hypothesis": (el) => { RC.draft.hypothesis = el.value; },
	"draft-dataset": (el) => { RC.draft.datasetId = el.value; RC.render(); },
};
RC.switchOption = (n) => { RC.state.optionN = n; RC.ui.menu = false; RC.ui.drawer = null; RC.draft = null; try { history.replaceState(null, "", `#option-${n}`); } catch { /* sandboxed frame */ } RC.go(RC.state.route.startsWith("runs") ? "runs" : "experiments"); };

const dispatch = (kind, el, ev) => {
	const opt = currentOption(); const name = el.dataset[kind === "click" ? "act" : kind === "input" ? "input" : "change"];
	const fn = kind === "click" ? opt.actions?.[name] || RC.actions[name] : opt.inputs?.[name] || RC.inputs[name];
	if (fn) fn(el, ev, ctxFor());
};
document.addEventListener("pointerdown", () => { pointerDown = true; });
document.addEventListener("pointerup", () => { pointerDown = false; });
document.addEventListener("click", (ev) => {
	const arm = ev.target.closest("[data-arm]");
	if (arm) { RC.ui.armed = arm.dataset.arm; RC.render(); return; }
	const el = ev.target.closest("[data-act]");
	if (RC.ui.armed && !el) { RC.ui.armed = null; RC.render(); }
	if (RC.ui.menu && !ev.target.closest(".option-menu, [data-act=option-menu]")) { RC.ui.menu = false; RC.render(); }
	if (!el || el.disabled) return;
	if (el.tagName === "INPUT" && el.type === "checkbox" && !el.dataset.act.startsWith("dt-")) return;
	dispatch("click", el, ev);
});
document.addEventListener("input", (ev) => { const el = ev.target.closest("[data-input]"); if (el) dispatch("input", el, ev); });
document.addEventListener("change", (ev) => { const el = ev.target.closest("[data-change]"); if (el) dispatch("change", el, ev); });
document.addEventListener("submit", (ev) => ev.preventDefault());
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { if (RC.ui.drawer) RC.closeDrawer(); else if (RC.ui.menu) { RC.ui.menu = false; RC.render(); } } });

// ---------------------------------------------------------------- core drawers
RC.drawers = {
	/** Level 3: one case of one configuration, with its trace, passages, answer and cause. */
	"case-trace": ({ expId, cfgId, caseId, runId }) => {
		const exp = expId ? RC.experiment(expId) : null; const run = runId ? RC.run(runId) : null;
		const cfg = (exp || run).configs.find((c) => c.id === cfgId);
		const r = exp ? exp.results[cfgId].find((x) => x.caseId === caseId) : run.results[cfgId];
		const c = RC.CASE[r.caseId];
		const base = exp && exp.baselineId !== cfgId ? exp.results[exp.baselineId].find((x) => x.caseId === caseId) : null;
		return {
			title: `${c.id} · ${RC.cfgName(cfg)}`, description: esc(c.q), wide: true,
			body: `<div class="section" style="padding-top:12px"><div class="row wrap">${RC.pill(r.correct ? "pass" : "fail")}<span class="tag">${esc(RC.TAGS[c.tag])}</span><span class="tag">${RC.fmt.ms(r.latency)}</span><span class="tag">${RC.fmt.cost(r.cost)}</span><span class="tag">${r.sentCount} passages sent</span>${base ? `<span class="tag ${base.correct === r.correct ? "" : r.correct ? "brand" : "err"}">baseline ${base.correct ? "correct" : "wrong"}</span>` : ""}</div>
			${r.cause ? RC.alert({ title: RC.CAUSES[r.cause.kind].label, body: `${esc(r.cause.detail)} <span class="subtle">Fix: ${esc(RC.CAUSES[r.cause.kind].fix)}.</span>` }) : ""}</div>
			${RC.section({ title: "Answer", icon: "message-square", body: `<blockquote class="quote${r.correct ? " brand" : ""}">${esc(r.answer)}</blockquote><div class="small subtle">Expected: ${esc(c.expected)}</div>` })}
			${RC.section({ title: "Stages", icon: "activity", meta: `slowest <span class="mono">${esc(r.slowest)}</span>${r.outlier ? ` · <span class="err">slow provider response on ${esc(r.outlier)}</span>` : ""}`, body: `${RC.waterfall(r)}${RC.latencyLegend()}` })}
			${RC.section({ title: "Passages", icon: "file-text", meta: `${r.pool} candidates · top_k ${r.k}${r.minSim ? ` · min ${r.minSim.toFixed(2)}` : ""}`, body: RC.passages(r) })}
			${RC.section({ title: "Scores", icon: "target", body: `<dl class="kv">${["recall", "mrr", "context_precision", "groundedness", "hallucination"].map((m) => `<dt>${I(RC.METRIC[m].icon, 14)}${esc(RC.METRIC[m].label)}</dt><dd class="mono">${RC.metricFmt(m, r[m])}</dd>`).join("")}<dt>${I("hash", 14)}Tokens</dt><dd class="mono">${RC.fmt.int(r.promptTokens)} in · ${RC.fmt.int(r.completionTokens)} out</dd></dl>` })}
			${RC.section({ title: "Pipeline", icon: "workflow", body: RC.pipeline(cfg, { hot: r.outlier || r.slowest }) })}`,
			actions: RC.btn({ label: "Close", variant: "quiet", act: "drawer-close" }),
		};
	},
};

// ---------------------------------------------------------------- shared screen fragments
RC.expColumns = ({ withSweep = true } = {}) => [
	{ key: "name", label: "Experiment", icon: "flask-conical", sort: (e) => e.name.toLowerCase(), render: (e) => `<div class="stack gap4">${RC.rowLink(e.name, "experiments/detail", { id: e.id })}<span class="small subtle">${esc(RC.DATASET[e.datasetId].name)} · ${RC.casesOf(e.datasetId).length} cases</span></div>` },
	{ key: "status", label: "Status", icon: "activity", sort: (e) => e.status, render: (e) => (e.status === "running" ? `<div class="stack gap4" style="min-width:120px">${RC.pill("running", `Running ${Math.round(RC.expProgress(e) * 100)}%`)}${RC.progress(RC.expProgress(e))}</div>` : RC.pill(e.status)) },
	...(withSweep ? [{ key: "design", label: "Varies", icon: "git-compare", render: (e) => { const d = RC.analyzeDesign(e.configs); return `<span class="small">${d.varying.slice(0, 2).map((v) => `<span class="tag">${esc(v.label)}</span>`).join(" ") || "-"}${d.varying.length > 2 ? ` <span class="subtle">+${d.varying.length - 2}</span>` : ""}</span>`; } }] : []),
	{ key: "configs", label: "Configs", icon: "layers", end: true, sort: (e) => e.configs.length, render: (e) => `<span class="mono">${e.configs.length}</span>` },
	{ key: "best", label: "Best correctness", icon: "trophy", end: true, sort: (e) => RC.best(e, "correctness")?.agg.correctness ?? -1, render: (e) => { const b = RC.best(e, "correctness"); return b ? `<div class="stack gap4" style="justify-items:end">${RC.meter(b.agg.correctness, { best: true })}<span class="small subtle">${esc(RC.cfgName(b.cfg))}</span></div>` : `<span class="subtle">-</span>`; } },
	{ key: "created", label: "Started", icon: "clock", end: true, sort: (e) => e.createdAt, firstDir: -1, render: (e) => `<span class="mono small">${RC.fmt.ago(e.createdAt)}</span>` },
];
RC.runColumns = () => [
	{ key: "q", label: "Question", icon: "message-square", sort: (r) => r.question.toLowerCase(), render: (r) => `<div class="stack gap4">${RC.rowLink(r.question.length > 72 ? `${r.question.slice(0, 70)}...` : r.question, "runs/detail", { id: r.id })}<span class="small subtle">${esc(RC.TAGS[RC.CASE[r.caseId].tag])}</span></div>` },
	{ key: "status", label: "Status", icon: "activity", sort: (r) => r.status, render: (r) => RC.pill(r.status) },
	{ key: "configs", label: "Configs", icon: "layers", end: true, sort: (r) => r.configs.length, render: (r) => `<span class="mono">${r.configs.length}</span>` },
	{ key: "correct", label: "Correct", icon: "check-check", end: true, sort: (r) => r.configs.filter((c) => r.results[c.id].correct).length, render: (r) => (r.status === "completed" ? `<span class="mono">${r.configs.filter((c) => r.results[c.id].correct).length} / ${r.configs.length}</span>` : `<span class="subtle">-</span>`) },
	{ key: "fastest", label: "Fastest", icon: "clock", end: true, sort: (r) => Math.min(...r.configs.map((c) => r.results[c.id].latency)), render: (r) => `<span class="mono">${RC.fmt.ms(Math.min(...r.configs.map((c) => r.results[c.id].latency)))}</span>` },
	{ key: "created", label: "Asked", icon: "calendar", end: true, sort: (r) => r.createdAt, firstDir: -1, render: (r) => `<span class="mono small">${RC.fmt.ago(r.createdAt)}</span>` },
];
RC.expTiles = () => { const e = RC.store.experiments; const done = e.filter((x) => x.status === "completed"); return RC.tiles([{ icon: "flask-conical", label: "Experiments", value: e.length, note: `${done.length} completed` }, { icon: "activity", label: "Running", value: e.filter((x) => x.status === "running").length, note: "live on the engine" }, { icon: "circle-alert", label: "Failed", value: e.filter((x) => x.status === "failed").length, error: e.some((x) => x.status === "failed"), note: "need a rerun" }, { icon: "layers", label: "Configurations run", value: e.reduce((a, x) => a + x.configs.length, 0), note: `${RC.fmt.int(e.reduce((a, x) => a + RC.expDone(x), 0))} case runs` }]); };
RC.runTiles = () => { const r = RC.store.runs; const all = r.flatMap((x) => x.configs.map((c) => x.results[c.id])); return RC.tiles([{ icon: "history", label: "Runs", value: r.length, note: `${r.reduce((a, x) => a + x.configs.length, 0)} configuration answers` }, { icon: "check-check", label: "Correct answers", value: RC.fmt.pct(mean(all.map((x) => (x.correct ? 1 : 0)))), note: "judged against the dataset" }, { icon: "clock", label: "Median latency", value: RC.fmt.ms(quantile(all.map((x) => x.latency), 0.5)), note: "question to answer" }, { icon: "coins", label: "Spend", value: RC.fmt.cost(all.reduce((a, x) => a + x.cost, 0)), note: "all runs" }]); };
RC.expSelection = () => ({ blocked: (e) => (e.status === "running" ? "Cancel it before you delete it" : null), actions: (ids) => RC.confirmBtn({ key: "bulk-exp", label: `Delete ${ids.length}`, confirmLabel: `Delete ${ids.length} experiments?`, act: "exp-delete", arg: ids.join(","), variant: "quiet" }) });
RC.runSelection = () => ({ blocked: (r) => (r.status === "running" ? "Wait until it finishes" : null), actions: (ids) => RC.confirmBtn({ key: "bulk-run", label: `Delete ${ids.length}`, confirmLabel: `Delete ${ids.length} runs?`, act: "run-delete", arg: ids.join(","), variant: "quiet" }) });
RC.notFound = (what, route) => RC.empty({ icon: "search-x", title: `This ${what} no longer exists`, text: "It was deleted or the demo data was reset.", action: RC.btn({ label: `Back to ${what}s`, icon: "arrow-left", variant: "secondary", act: "nav", arg: route }) });
/** Running banner with progress per configuration and cancel. */
RC.liveLanes = (exp) => `<div class="stack gap4">${exp.configs.map((c, i) => { const n = exp.results[c.id].length; const t = RC.casesOf(exp.datasetId).length; return `<div class="lat-row"><div>${RC.cfgChip(c, i)}</div>${RC.progress(n / t, n === t ? "completed" : exp.status === "failed" ? "failed" : "")}<div class="num">${n} / ${t}</div></div>`; }).join("")}</div>`;

// ---------------------------------------------------------------- boot
RC.boot = () => {
	RC.seed();
	const m = /option-(\d+)/.exec(location.hash); if (m) RC.state.optionN = Number(m[1]);
	if (!RC.options.some((o) => o.n === RC.state.optionN)) RC.state.optionN = RC.options[0]?.n || 1;
	window.addEventListener("hashchange", () => { const k = /option-(\d+)/.exec(location.hash); if (k && Number(k[1]) !== RC.state.optionN) RC.switchOption(Number(k[1])); });
	RC.render();
};
})();
