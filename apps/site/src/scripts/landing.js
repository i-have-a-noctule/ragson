/*
 * The interactive parts of the landing: the experiment builder, the audit of one answer, the agent
 * chat, the host tabs, the provider rows, the install terminal and the nav. Ported from the landing kit of the design
 * artifact; icons are the Ragson drawings and every model and store shows its vendor mark.
 */
import { MCP_HOSTS, setupHtml } from "../data/agent-pairs";
import { logoHtml } from "../data/logos";
import { iconSvg } from "../icons/render";

const icon = (name) => iconSvg(name);

const HAT =
	'<svg class="hat" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 15c0-5 1.6-9 5-9s5 4 5 9H7Z"/><rect fill="currentColor" x="2.5" y="15.5" width="19" height="2.4" rx="1.2"/></svg>';

// The startup banner of the server: the hat of ragson_server/startup_banner.py beside the facts.
const BANNER_HAT = [
	"     ▗▄▟█████▄▄",
	"    ▗███████████▄",
	"    ▛▀▜██████████▖",
	"▟█▀█████▙▄▄▛▀▜███▌",
	"▝▘   ▝▀▜██████▄▄█▚▄▄",
	"         ▀▀▀███████▀",
];
const TAGLINE = "Compare RAG pipelines on one test set.";

const BANNER_FACTS = [
	'<span class="banner-name">ragson</span>  <span class="out">v0.1.0</span>',
	TAGLINE,
	"",
	'<span class="ok">➜</span>  <span class="out">Console</span>   http://localhost:8080',
	'<span class="ok">➜</span>  <span class="out">MCP</span>       http://localhost:8765/mcp',
];
const BANNER_HAT_WIDTH = Math.max(...BANNER_HAT.map((row) => row.length));
const BANNER_LINE_HEIGHT_EM = 1.2;
// The index of a quadrant glyph is its four bits: top left 1, top right 2, bottom left 4, bottom right 8.
const QUADRANT_GLYPHS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";

// Terminals draw block glyphs as shapes, not from the font, so the hat is drawn the same way:
// one rectangle for each run of filled quadrants, with no seams between the cells.
const bannerHatSvg = () => {
	const rects = [];
	for (let pixelRow = 0; pixelRow < BANNER_HAT.length * 2; pixelRow += 1) {
		const row = BANNER_HAT[Math.floor(pixelRow / 2)].padEnd(BANNER_HAT_WIDTH);
		const filled = Array.from({ length: BANNER_HAT_WIDTH * 2 }, (_, pixelColumn) => {
			const bits = QUADRANT_GLYPHS.indexOf(row[Math.floor(pixelColumn / 2)]);
			return Boolean(bits & (1 << ((pixelRow % 2) * 2 + (pixelColumn % 2))));
		});
		for (let start = 0; start < filled.length; start += 1) {
			if (!filled[start]) continue;
			let end = start;
			while (filled[end + 1]) end += 1;
			rects.push(`<rect x="${start}" y="${pixelRow}" width="${end - start + 1}" height="1"/>`);
			start = end;
		}
	}
	return `<svg class="banner-hat" viewBox="0 0 ${BANNER_HAT_WIDTH * 2} ${BANNER_HAT.length * 2}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true" style="width:${BANNER_HAT_WIDTH}ch;height:${BANNER_HAT.length * BANNER_LINE_HEIGHT_EM}em"><g fill="currentColor">${rects.join("")}</g></svg>`;
};
const bannerHtml = () =>
	`<span class="banner"><span class="banner-hat-cell">${bannerHatSvg()}<span class="banner-glyphs">${BANNER_HAT.join("\n")}</span></span><span class="banner-facts">${BANNER_FACTS.join("\n")}</span></span>`;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const escapeHtml = (text) =>
	text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// A scroll check backs up the observer, because a background tab may never deliver its entries.
const whenVisible = (element, callback, threshold = 0.25) => {
	let done = false;
	const run = () => {
		if (done) return;
		done = true;
		observer?.disconnect();
		window.removeEventListener("scroll", check);
		callback();
	};
	const check = () => {
		const rect = element.getBoundingClientRect();
		if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) run();
	};
	const observer =
		"IntersectionObserver" in window
			? new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && run(), { threshold })
			: null;
	observer?.observe(element);
	window.addEventListener("scroll", check, { passive: true });
	check();
};

/* ---------- Icons, logo, reveal, copy ---------- */

const setupReveal = () => {
	for (const node of document.querySelectorAll("[data-reveal]")) {
		if (reducedMotion) node.classList.add("is-in");
		else whenVisible(node, () => node.classList.add("is-in"), 0.12);
	}
};

const setupCopy = () => {
	document.addEventListener("click", async (event) => {
		const button = event.target.closest("[data-copy]");
		if (!button) return;
		const target = button.dataset.copyTarget && document.querySelector(button.dataset.copyTarget);
		const text = target ? target.dataset.copyText ?? target.innerText : button.dataset.copy;
		const label = button.querySelector("[data-copy-label]");
		const before = label?.dataset.copyIdle ?? label?.textContent;
		if (label) label.dataset.copyIdle = before;
		let result = "Copied";
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			// The browser refused the clipboard: select the code, so the reader can copy it with the keyboard.
			const code = target?.querySelector("pre");
			if (code) window.getSelection()?.selectAllChildren(code);
			result = "Copy failed: press Ctrl+C or Cmd+C";
		}
		if (label) label.textContent = result;
		button.setAttribute("aria-label", result);
		button.classList.toggle("is-failed", result !== "Copied");
		setTimeout(() => {
			if (label) label.textContent = before;
			button.setAttribute("aria-label", "Copy");
			button.classList.remove("is-failed");
		}, 2400);
	});
};

/* ---------- Terminal ---------- */

// The quick start of the README.
const INSTALL_COMMANDS = ["git clone https://github.com/i-have-a-noctule/ragson.git", "cd ragson", "cp .env.example .env", "docker compose up"];

const INSTALL_OUTPUT = {
	0: ["Cloning into 'ragson'..."],
	3: ["Open this link to create the admin: http://localhost:8080/setup#token=..."],
};

const renderTerminal = (node) => {
	const commands = INSTALL_COMMANDS;
	const pre = document.createElement("pre");
	pre.setAttribute("aria-live", "off");
	node.append(pre);
	node.dataset.copyText = commands.join("\n");
	const finalHtml = () =>
		`${commands
			.map(
				(command, index) =>
					`<span class="prompt">$ </span>${escapeHtml(command)}\n${(INSTALL_OUTPUT[index] ?? [])
						.map((line) => `<span class="out">${escapeHtml(line)}</span>\n`)
						.join("")}`,
			)
			.join(
				"",
			)}\n${bannerHtml()}`;
	if (reducedMotion || node.dataset.static !== undefined) {
		pre.innerHTML = finalHtml();
		return;
	}
	pre.innerHTML = '<span class="prompt">$ </span><span class="cursor"></span>';
	whenVisible(node, async () => {
		let html = "";
		const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
		for (const [index, command] of commands.entries()) {
			html += '<span class="prompt">$ </span>';
			for (let i = 1; i <= command.length; i += 1) {
				pre.innerHTML = `${html}${escapeHtml(command.slice(0, i))}<span class="cursor"></span>`;
				await sleep(18 + Math.random() * 30);
			}
			html += `${escapeHtml(command)}\n`;
			await sleep(220);
			for (const line of INSTALL_OUTPUT[index] ?? []) {
				html += `<span class="out">${escapeHtml(line)}</span>\n`;
				pre.innerHTML = html;
				await sleep(260);
			}
		}
		pre.innerHTML = finalHtml();
	});
};

/* ---------- Experiment builder ---------- */

const ARCHITECTURES = [
	{ id: "simple", label: "Simple", stages: ["query", "index", "retrieve", "answer"] },
	{ id: "hybrid_bm25", label: "Hybrid BM25", stages: ["query", "index", "retrieve", "fuse", "answer"] },
	{ id: "hybrid_bm25_rerank", label: "Hybrid BM25 + rerank", stages: ["query", "index", "retrieve", "fuse", "rerank", "answer"] },
	{ id: "evidence_judge", label: "Evidence judge", stages: ["query", "index", "retrieve", "judge", "answer"] },
	{ id: "knowledge_graph", label: "Knowledge graph", stages: ["query", "index", "retrieve", "graph", "answer"] },
	{ id: "entity_graph", label: "Entity graph", stages: ["query", "index", "facts", "entities", "answer"] },
	{ id: "agentic", label: "Agentic", stages: ["query", "index", "agent", "answer"] },
];

const DEFAULT_STORE = "Qdrant";

// The ready indexes of the sample knowledge base. A contender picks one: the index fixes its chunks,
// its embedding model and the vector store that holds it, as the console's Index picker does.
const INDEXES = [
	{ value: "default", name: "default", embedding: "text-embedding-3-small", store: "Qdrant", logo: "openai" },
	{ value: "semantic", name: "semantic", embedding: "BGE-M3", store: "Qdrant", logo: "baai" },
	{ value: "headings", name: "headings", embedding: "Qwen3 Embedding 0.6B", store: "Qdrant", logo: "qwen" },
	{ value: "default-pgvector", name: "default", embedding: "text-embedding-3-small", store: "pgvector", logo: "openai" },
].map((index) => ({ ...index, label: index.store === DEFAULT_STORE ? index.name : `${index.name} (${index.store})` }));
const MODELS = ["Claude Haiku 5.5", "GPT-5 mini", "Gemini 3 Flash", "Llama 3.3 70B (Ollama)"];

// The vendor mark of each model and embedding option.
const OPTION_LOGOS = {
	"Claude Haiku 5.5": "claude",
	"GPT-5 mini": "openai",
	"Gemini 3 Flash": "gemini",
	"Llama 3.3 70B (Ollama)": "meta",
};

// The five query enrichment techniques, in the order the server runs them (ENRICHMENT_ORDER).
const ENRICHMENT_TECHNIQUES = ["routing", "rewriting", "decomposition", "expansion", "hypothetical_answer"];

const STAGES = {
	query: { label: "Query", icon: "sparkles", llm: true, settings: ENRICHMENT_TECHNIQUES },
	index: { label: "Index", icon: "chunks", settings: ["index"] },
	retrieve: { label: "Retrieve", icon: "search", settings: ["candidates", "minimum_score"] },
	fuse: { label: "Fuse", icon: "merge", settings: ["fusion_k"] },
	rerank: { label: "Rerank", icon: "rank", settings: ["top_k"] },
	judge: { label: "Evidence judge", icon: "scale", llm: true, settings: ["top_k"] },
	graph: { label: "Graph expand", icon: "graph", settings: ["hops"] },
	facts: { label: "Fact filter", icon: "search", llm: true, settings: ["linked_facts"] },
	entities: { label: "Graph rank", icon: "graph", settings: ["damping"] },
	agent: { label: "Agent turn", icon: "agent", llm: true, settings: ["max_searches"] },
	answer: { label: "Answer", icon: "answer", llm: true, settings: ["model"] },
};

const SETTINGS = {
	routing: { label: "Routing", kind: "toggle", default: false },
	rewriting: { label: "Rewriting", kind: "toggle", default: false },
	decomposition: { label: "Decomposition", kind: "toggle", default: false },
	expansion: { label: "Expansion", kind: "toggle", default: false },
	hypothetical_answer: { label: "Hypothetical answer", kind: "toggle", default: false },
	index: { label: "Ready index", kind: "select", options: INDEXES, default: "default" },
	candidates: { label: "Candidates", kind: "number", default: 20, step: 5, min: 5, max: 100 },
	minimum_score: { label: "Min score", kind: "number", default: 0.3, step: 0.1, min: 0, max: 0.9, decimals: 1 },
	fusion_k: { label: "Fusion k", kind: "number", default: 60, step: 10, min: 10, max: 120 },
	top_k: { label: "top_k", kind: "number", default: 5, step: 1, min: 1, max: 20 },
	hops: { label: "Hops", kind: "number", default: 1, step: 1, min: 1, max: 3 },
	linked_facts: { label: "Linked facts", kind: "number", default: 5, step: 1, min: 1, max: 20 },
	damping: { label: "Damping", kind: "number", default: 0.5, step: 0.1, min: 0.1, max: 0.9, decimals: 1 },
	max_searches: { label: "Max searches", kind: "number", default: 4, step: 1, min: 1, max: 10 },
	model: { label: "Model", kind: "select", options: MODELS, default: MODELS[0] },
};

const SHORT = {
	routing: "route",
	rewriting: "rewrite",
	decomposition: "decompose",
	expansion: "expand",
	hypothetical_answer: "hypothetical",
	index: "index",
	candidates: "cand",
	minimum_score: "min",
	fusion_k: "k",
	top_k: "top_k",
	hops: "hops",
	linked_facts: "facts",
	damping: "damping",
	max_searches: "searches",
	model: "model",
};

const defaultValues = () => Object.fromEntries(Object.entries(SETTINGS).map(([key, spec]) => [key, spec.default]));

const optionOf = (spec, value) => spec.options.find((option) => (option.value ?? option) === value);

const formatValue = (key, value) => {
	const spec = SETTINGS[key];
	// An index outside the default vector store adds the store to the contender name.
	if (key === "index") {
		const index = optionOf(spec, value);
		return index.store === DEFAULT_STORE ? index.name : `${index.name} · ${index.store}`;
	}
	if (spec.kind === "number") return spec.decimals ? value.toFixed(spec.decimals) : String(value);
	if (spec.kind === "toggle") return value ? "on" : "off";
	return String(value);
};

// The four contenders of the sample experiment, the same ones the verdict at the top ranks.
const sampleContenders = () => [
	{ architecture: "hybrid_bm25_rerank", values: defaultValues() },
	{ architecture: "hybrid_bm25_rerank", values: { ...defaultValues(), top_k: 10 } },
	{ architecture: "agentic", values: defaultValues() },
	{ architecture: "simple", values: { ...defaultValues(), index: "semantic" } },
];

const renderBuilder = (node) => {
	let contenders = sampleContenders();
	let open = 0;
	const cases = Number(node.dataset.cases ?? 40);
	const baseline = () => contenders[0];

	const changedKeys = (contender) => Object.keys(SETTINGS).filter((key) => contender.values[key] !== baseline().values[key]);

	const nameOf = (contender, index) => {
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		if (index === 0) return arch.label;
		const changes = changedKeys(contender).map((key) => `${SHORT[key]} ${formatValue(key, contender.values[key])}`);
		const archPart = contender.architecture === baseline().architecture ? "" : arch.label;
		return [archPart, ...changes].filter(Boolean).join(" · ") || `${arch.label} copy`;
	};

	const changeCount = (contender, index) =>
		index === 0 ? 0 : changedKeys(contender).length + (contender.architecture === baseline().architecture ? 0 : 1);

	// One answer call and one judge call per case, plus one call per enrichment technique, the
	// evidence judge, the fact filter and each agent search.
	const llmCallsPerCase = (contender) => {
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		let calls = 2;
		for (const technique of ENRICHMENT_TECHNIQUES) if (contender.values[technique]) calls += 1;
		if (arch.stages.includes("judge")) calls += 1;
		if (arch.stages.includes("facts")) calls += 1;
		if (arch.stages.includes("agent")) calls += contender.values.max_searches;
		return calls;
	};

	const selectHtml = (act, key, label, options, value, text = (option) => option) =>
		`<select class="setting-select" data-act="${act}"${key ? ` data-key="${key}"` : ""} aria-label="${label}">${options
			.map((option) => `<option value="${escapeHtml(String(option.value ?? option))}"${(option.value ?? option) === value ? " selected" : ""}>${escapeHtml(text(option))}</option>`)
			.join("")}</select>`;

	const settingHtml = (contender, key, index) => {
		const spec = SETTINGS[key];
		const value = contender.values[key];
		const changed = index > 0 && value !== baseline().values[key];
		let control;
		let meta = "";
		if (spec.kind === "number") {
			control = `<button class="setting-step" data-act="dec" data-key="${key}" aria-label="Decrease ${spec.label}"${value <= spec.min ? " disabled" : ""}>${icon("minus")}</button><span>${formatValue(key, value)}</span><button class="setting-step" data-act="inc" data-key="${key}" aria-label="Increase ${spec.label}"${value >= spec.max ? " disabled" : ""}>${icon("plus")}</button>`;
		} else if (spec.kind === "toggle") {
			control = `<button class="setting-toggle" role="switch" aria-checked="${value}" aria-label="${spec.label}" data-act="toggle" data-key="${key}"></button>`;
		} else {
			const option = optionOf(spec, value);
			// An index shows its embedding model under the list, since the index fixes it.
			const logo = key === "index" ? null : OPTION_LOGOS[value];
			control = `<span class="setting-choice">${logo ? logoHtml(logo) : ""}${selectHtml("choose", key, spec.label, spec.options, value, (item) => item.label ?? item)}</span>`;
			if (key === "index") meta = `<span class="setting-meta">${logoHtml(option.logo)}${escapeHtml(`${option.embedding} · ${option.store}`)}</span>`;
		}
		return `<div class="setting${changed ? " is-changed" : ""}"><span>${spec.label}</span><span class="setting-value">${control}</span>${meta}</div>`;
	};

	const render = () => {
		const contender = contenders[open];
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		const totalCalls = contenders.reduce((sum, item) => sum + llmCallsPerCase(item) * cases, 0);
		node.innerHTML = `
        <div class="canvas builder">
          <div class="canvas-head">${icon("flask")}<span>New experiment</span><span class="chip chip-sample">Sample data</span><span class="meta">${cases} cases · finance-docs</span></div>
          <div class="builder-tabs" role="toolbar" aria-label="Contenders">
            ${contenders
							.map(
								(item, index) => `<button class="builder-tab${index === 0 ? " is-baseline" : ""}" aria-pressed="${index === open}" data-act="open" data-index="${index}">${HAT}<span class="mono">${escapeHtml(nameOf(item, index))}</span>${index === 0 ? '<span class="changed">baseline</span>' : `<span class="changed">${changeCount(item, index)} changed</span>`}</button>`,
							)
							.join("")}
            <button class="builder-tab builder-add" data-act="add"${contenders.length >= 7 ? " disabled" : ""}>${icon("plus")}Add contender</button>
            <button class="builder-tab builder-add" data-act="sweep"${contenders.length >= 7 ? " disabled" : ""}>${icon("split")}Sweep top_k</button>
          </div>
          <div class="builder-bar">
            <label class="builder-arch"><span>Architecture</span>${selectHtml("arch", "", "Architecture", ARCHITECTURES.map((item) => ({ value: item.id, label: item.label })), contender.architecture, (option) => option.label)}</label>
            ${open > 0 ? `<button class="btn btn-text btn-sm" data-act="remove">${icon("x")}Remove contender</button>` : ""}
            <button class="btn btn-text btn-sm builder-reset" data-act="reset">${icon("refresh")}Reset sample</button>
          </div>
          <div class="builder-flow" style="--stages:${arch.stages.length}">
            ${arch.stages
							.map((stageId) => {
								const stage = STAGES[stageId];
								return `<div class="builder-stage"><div class="stage-node${stage.llm ? " llm" : ""}">${icon(stage.icon)}${stage.label}</div><div class="stage-settings">${stage.settings.map((key) => settingHtml(contender, key, open)).join("")}</div></div>`;
							})
							.join("")}
          </div>
          <div class="builder-foot">
            <span>${icon("flask")} <strong>${contenders.length}</strong> contenders</span>
            <span>${icon("answer")} about <strong>${totalCalls.toLocaleString("en-US")}</strong> model calls before you start</span>
            <span class="subtle builder-note">Every contender runs on the same ${cases} cases, scored by the same judge.</span>
          </div>
        </div>`;
	};

	const apply = (act, key, value) => {
		const contender = contenders[open];
		switch (act) {
			case "open":
				open = Number(value);
				break;
			case "add":
				contenders.push({ architecture: contenders.at(-1).architecture, values: { ...contenders.at(-1).values } });
				open = contenders.length - 1;
				break;
			case "sweep": {
				const source = contenders[open];
				for (const top of [3, 8, 12]) {
					if (contenders.length >= 7) break;
					contenders.push({ architecture: source.architecture, values: { ...source.values, top_k: top } });
				}
				open = contenders.length - 1;
				break;
			}
			case "remove":
				contenders.splice(open, 1);
				open = Math.max(0, open - 1);
				break;
			case "reset":
				contenders = sampleContenders();
				open = 0;
				break;
			case "arch":
				contender.architecture = value;
				break;
			case "choose":
				contender.values[key] = value;
				break;
			case "toggle":
				contender.values[key] = !contender.values[key];
				break;
			case "inc":
			case "dec": {
				const spec = SETTINGS[key];
				const delta = act === "inc" ? spec.step : -spec.step;
				const next = Math.min(spec.max, Math.max(spec.min, contender.values[key] + delta));
				contender.values[key] = Number(next.toFixed(spec.decimals ?? 0));
				break;
			}
		}
		render();
		// Focus goes back to the control that was used, or to the open contender after a list change.
		const listChange = ["open", "add", "sweep", "remove", "reset"].includes(act);
		const again = node.querySelector(listChange ? '[aria-pressed="true"]' : `[data-act="${act}"]${key ? `[data-key="${key}"]` : ""}:not(:disabled)`);
		again?.focus();
	};

	node.addEventListener("click", (event) => {
		const button = event.target.closest("button[data-act]");
		if (button) apply(button.dataset.act, button.dataset.key, button.dataset.index);
	});
	node.addEventListener("change", (event) => {
		const select = event.target.closest("select[data-act]");
		if (select) apply(select.dataset.act, select.dataset.key, select.value);
	});

	render();
};

/* ---------- Audit trace ---------- */

// Case 17 of the sample test set, answered by the baseline contender (no query enrichment).
const CASE_17 = "What did the Lisbon office spend on travel in Q3, and who approved it?";

const TRACE = [
	{ icon: "search", logo: "qdrant", title: "Vector search", detail: "20 candidates · cosine · Qdrant", time: "38 ms" },
	{ icon: "document", logo: "sqlite", title: "Lexical search", detail: "20 candidates · BM25 · SQLite FTS5", time: "9 ms" },
	{ icon: "merge", title: "Reciprocal rank fusion", detail: "31 unique passages", time: "1 ms" },
	{ icon: "rank", logo: "baai", title: "Rerank · BGE reranker v2 M3", detail: '<span class="kept">#1 finance/lisbon-q3-expenses.md 94% kept</span> · <span class="kept">#2 finance/travel-approvals.md 88% kept</span> · <span class="dropped">#9 people/org-chart.md 21%</span> below the minimum score', time: "164 ms", html: true },
	{ icon: "answer", logo: "claude", llm: true, title: "Answer generation · Claude Haiku 5.5", detail: "5 passages in the prompt · 1,284 prompt tokens · cites [1] [2]", time: "1.9 s" },
	{ icon: "scale", logo: "jev", llm: true, title: "Judge · Jev", detail: "correct 97% · complete 84%", time: "0.2 s" },
];

const renderTrace = (node) => {
	node.innerHTML = `<div class="canvas"><div class="canvas-head">${icon("eye")}<span>Audit of one answer</span><span class="chip chip-sample">Sample data</span><span class="meta">case 17 · Hybrid BM25 + rerank</span></div><p class="case-question">${icon("search")}${escapeHtml(CASE_17)}</p><div class="canvas-body trace">${TRACE.map(
		(step) =>
			`<div class="trace-step${step.llm ? " llm" : ""}" data-step>${icon(step.icon)}<div><div class="trace-title">${step.logo ? logoHtml(step.logo) : ""}${step.title}</div><div class="trace-detail">${step.html ? step.detail : escapeHtml(step.detail)}</div></div><span class="trace-time">${step.time}</span></div>`,
	).join("")}</div></div>`;
	const steps = [...node.querySelectorAll("[data-step]")];
	if (reducedMotion) return;
	for (const step of steps) {
		step.style.opacity = "0.18";
		step.style.transition = "opacity 300ms";
	}
	whenVisible(node, () => {
		steps.forEach((step, index) => setTimeout(() => (step.style.opacity = "1"), 220 * index));
	});
};

/* ---------- Agent chat ---------- */

// The link the MCP server returns for an experiment ({web_url}/experiments/{experiment_id}?view=overview,
// apps/cli/src/ragson_cli/ui_urls.py), with a sample id and the console port of docker-compose.yml.
const RESULTS_URL = "http://localhost:8080/experiments/3f9c2a71d84e4b0f9a6c15e2b7d0c843?view=overview";

// One request, the whole process: knowledge base, index, test set, experiment, then the result.
const CHAT = [
	{
		who: "you",
		text: "Turn the PDFs in my inbox into a knowledge base, index it, write a test set and compare Hybrid BM25 + rerank with Agentic. Send me the results.",
	},
	{ who: "agent", text: "Creating the knowledge base from the 24 files in your inbox.", tools: [["upload_documents", "files: 24"], ["upload_documents", "action: publish"]] },
	{ who: "agent", text: "Building the index with recursive chunks and BGE-M3 embeddings.", tools: [["build_index", "chunker: recursive · embedding: BGE-M3"]] },
	{ who: "agent", text: "Writing a test set of 40 questions from the documents.", tools: [["create_testset", "source: generate · cases: 40"]] },
	{ who: "agent", text: "Running both contenders on the same 40 cases, with one judge for both.", tools: [["create_experiment", "contenders: 2 · cases: 40"]] },
	{ who: "agent", summary: true },
];

const SUMMARY = `<p>Done. <b class="strong">Hybrid BM25 + rerank</b> answers best: 81% correct, 3 points over Agentic, and about twice as fast. Agentic does better on the questions with two parts.</p>
<ul class="chat-results"><li><span>Hybrid BM25 + rerank</span><span class="mono">81% · 1.9 s</span></li><li><span>Agentic</span><span class="mono">78% · 4.2 s</span></li></ul>
<p class="chat-report">The results report of this experiment:</p>
<p class="chat-url mono">${escapeHtml(RESULTS_URL)}</p>
<a class="chat-link" href="#results">See a sample results report${icon("arrow-right")}</a>`;

const toolHtml = ([name, args]) =>
	`<span class="tool-call" data-tool>${icon("refresh")}${icon("check")}${name}<span class="args">${escapeHtml(args)}</span></span>`;

const renderChat = (node) => {
	node.classList.add("chat");
	node.innerHTML = CHAT.map((message) => {
		if (message.who === "you") return `<div class="chat-msg chat-user"><div class="chat-bubble">${escapeHtml(message.text)}</div></div>`;
		const body = message.summary ? SUMMARY : `<p>${escapeHtml(message.text)}</p>${message.tools.map(toolHtml).join("")}`;
		return `<div class="chat-msg chat-agent"><span class="chat-avatar agent" data-provider-mark></span><div class="chat-text">${body}</div></div>`;
	}).join("");

	const messages = [...node.querySelectorAll(".chat-msg")];
	const finishTools = (message) => {
		for (const tool of message.querySelectorAll("[data-tool]")) tool.classList.add("is-done");
	};
	if (reducedMotion) {
		for (const message of messages) {
			message.classList.add("is-shown");
			finishTools(message);
		}
		return;
	}
	whenVisible(node, () => {
		let delay = 0;
		for (const message of messages) {
			setTimeout(() => message.classList.add("is-shown"), delay);
			if (message.querySelector("[data-tool]")) {
				setTimeout(() => finishTools(message), delay + 2200);
				delay += 3000;
			} else delay += 2000;
		}
	});
};

// The host and its provider change together: the connect command on the left, the provider mark of
// the chat on the right (its head and each agent avatar), and the current host tab. The hosts play
// one after the other until the reader points at, focuses or picks one; a pick stops the autoplay.
const PAIR_INTERVAL_MS = 7000;

const setupAgentPairs = () => {
	const connect = document.querySelector("[data-mcp-connect]");
	const area = document.querySelector("[data-agent-area]");
	if (!connect || !area) return;
	const name = document.querySelector("[data-provider-name]");
	const hostMark = connect.querySelector("[data-host-mark]");
	const hostLabel = connect.querySelector("[data-host-label]");
	const setup = connect.querySelector("[data-host-setup]");
	const hosts = [...area.querySelectorAll("[data-host-index]")];
	let index = 0;
	let timer = null;
	let paused = false;

	const swapIn = (element, html) => {
		element.innerHTML = html;
		element.classList.remove("is-swapping");
		void element.offsetWidth;
		element.classList.add("is-swapping");
	};

	const show = ({ focus = false } = {}) => {
		const pair = MCP_HOSTS[index];
		// The generic host runs on any provider: it shows the cloud, the mark of the generic endpoints.
		const provider = pair.provider;
		const mark = provider ? `${logoHtml(provider.logo)}<span class="sr-only">${provider.name}</span>` : icon("cloud");
		for (const element of document.querySelectorAll("[data-provider-cycle], [data-provider-mark]")) swapIn(element, mark);
		if (name) name.textContent = provider ? `Any AI provider · ${provider.name}` : "Any AI provider";
		swapIn(hostMark, logoHtml(pair.host.logo));
		hostLabel.textContent = `Connect ${pair.host.label}`;
		swapIn(setup, setupHtml(pair));
		connect.dataset.copyText = pair.setup.code;
		for (const host of hosts) {
			const isCurrent = Number(host.dataset.hostIndex) === index;
			host.setAttribute("aria-selected", String(isCurrent));
			host.tabIndex = isCurrent ? 0 : -1;
		}
		if (focus) hosts[index].focus();
	};

	const stop = () => {
		clearInterval(timer);
		timer = null;
		area.classList.remove("is-playing");
	};

	area.addEventListener("click", (event) => {
		const host = event.target.closest("[data-host-index]");
		if (!host) return;
		stop();
		index = Number(host.dataset.hostIndex);
		show();
	});
	area.addEventListener("keydown", (event) => {
		const moves = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: hosts.length - 1 };
		if (!(event.key in moves) || !event.target.closest("[data-host-index]")) return;
		event.preventDefault();
		stop();
		index = (moves[event.key] + hosts.length) % hosts.length;
		show({ focus: true });
	});

	show();
	if (reducedMotion) return;
	const setPaused = (value) => {
		paused = value;
	};
	area.addEventListener("pointerenter", () => setPaused(true));
	area.addEventListener("pointerleave", () => setPaused(area.contains(document.activeElement)));
	area.addEventListener("focusin", () => setPaused(true));
	area.addEventListener("focusout", (event) => setPaused(area.contains(event.relatedTarget) || area.matches(":hover")));
	area.classList.add("is-playing");
	timer = setInterval(() => {
		if (paused) return;
		index = (index + 1) % MCP_HOSTS.length;
		show();
	}, PAIR_INTERVAL_MS);
};

// The provider rows move until the reader stops them with the Pause button, points at them or
// focuses inside them (WCAG 2.2.2).
const setupMarquee = () => {
	const band = document.querySelector("[data-marquee]");
	const toggle = band?.querySelector("[data-marquee-toggle]");
	if (!band || !toggle || reducedMotion) return;
	toggle.hidden = false;
	toggle.addEventListener("click", () => {
		const paused = band.classList.toggle("is-paused");
		toggle.querySelector("[data-marquee-label]").textContent = paused ? "Play" : "Pause";
		toggle.querySelector("[data-marquee-icon='pause']").hidden = paused;
		toggle.querySelector("[data-marquee-icon='play']").hidden = !paused;
	});
};

/* ---------- Query enrichment: tabs that play one technique after the other ---------- */

// The timer bar of the current tab is a CSS animation, so its end moves to the next technique, and
// a pointer or focus inside the lab pauses it. A click or a key stops the autoplay.
const setupEnrichment = () => {
	const lab = document.querySelector("[data-enrich]");
	if (!lab) return;
	const tabs = [...lab.querySelectorAll("[data-enrich-tab]")];
	const panels = [...lab.querySelectorAll("[data-enrich-panel]")];
	let current = 0;

	const select = (index, { focus = false } = {}) => {
		current = (index + tabs.length) % tabs.length;
		tabs.forEach((tab, position) => {
			const isCurrent = position === current;
			tab.classList.toggle("is-current", isCurrent);
			tab.setAttribute("aria-selected", String(isCurrent));
			tab.tabIndex = isCurrent ? 0 : -1;
		});
		panels.forEach((panel, position) => {
			panel.hidden = position !== current;
			panel.classList.toggle("is-current", position === current);
		});
		if (focus) tabs[current].focus();
	};

	const stop = () => lab.classList.remove("is-playing", "is-paused");

	lab.addEventListener("click", (event) => {
		const tab = event.target.closest("[data-enrich-tab]");
		if (!tab) return;
		stop();
		select(Number(tab.dataset.enrichTab));
	});
	lab.addEventListener("keydown", (event) => {
		const moves = { ArrowDown: current + 1, ArrowRight: current + 1, ArrowUp: current - 1, ArrowLeft: current - 1, Home: 0, End: tabs.length - 1 };
		if (!(event.key in moves) || !event.target.closest("[data-enrich-tab]")) return;
		event.preventDefault();
		stop();
		select(moves[event.key], { focus: true });
	});
	lab.addEventListener("animationend", (event) => {
		if (event.animationName === "enrich-progress" && lab.classList.contains("is-playing")) select(current + 1);
	});

	if (reducedMotion) return;
	const pause = (paused) => lab.classList.toggle("is-paused", paused);
	lab.addEventListener("pointerenter", () => pause(true));
	lab.addEventListener("pointerleave", () => pause(lab.contains(document.activeElement)));
	lab.addEventListener("focusin", () => pause(true));
	lab.addEventListener("focusout", (event) => pause(lab.contains(event.relatedTarget) || lab.matches(":hover")));
	whenVisible(lab, () => {
		select(0);
		lab.classList.add("is-playing");
	}, 0.35);
};

/* ---------- Nav: shrinks on scroll, and a pill follows the part of the page in view ---------- */

const setupNav = () => {
	const nav = document.querySelector("[data-nav]");
	if (!nav) return;
	const indicator = nav.querySelector(".nav-indicator");
	const links = [...nav.querySelectorAll("[data-nav-link]")];
	const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 12);
	onScroll();
	window.addEventListener("scroll", onScroll, { passive: true });

	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	let current = null;
	let motion = null;

	/* The indicator starts from where it is drawn now, so a jump during a jump stays smooth. */
	const drawnBox = (parent) => {
		const box = indicator.getBoundingClientRect();
		const scale = Number.parseFloat(getComputedStyle(indicator).scale) || 1;
		return { x: box.left - parent.getBoundingClientRect().left, w: box.width / scale };
	};

	const moveTo = (link) => {
		if (link === current) return;
		current = link;
		for (const item of links) item.classList.toggle("is-current", item === link);
		// Below 960px the links are hidden, so the indicator has no box to move.
		const parent = indicator?.offsetParent;
		if (!parent) return;
		if (!link) {
			indicator.classList.remove("is-visible");
			return;
		}
		const wasVisible = indicator.classList.contains("is-visible");
		const from = drawnBox(parent);
		motion?.cancel();
		const to = { x: link.offsetLeft, w: link.offsetWidth };
		indicator.style.setProperty("--x", `${to.x}px`);
		indicator.style.setProperty("--w", `${to.w}px`);
		indicator.classList.add("is-visible");
		if (!wasVisible || reducedMotion.matches) return;
		const left = Math.min(from.x, to.x);
		const right = Math.max(from.x + from.w, to.x + to.w);
		motion = indicator.animate(
			[
				{ translate: `${from.x}px 0`, width: `${from.w}px` },
				{ translate: `${left}px 0`, width: `${right - left}px`, offset: 0.42, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
				{ translate: `${to.x}px 0`, width: `${to.w}px` },
			],
			{ duration: Math.min(620, 360 + Math.abs(to.x - from.x) * 0.4), easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
		);
	};

	// Each link owns one or more parts of the page, named in its data-sections.
	const byId = new Map(links.flatMap((link) => link.dataset.sections.split(" ").map((id) => [id, link])));
	const sections = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				const link = byId.get(entry.target.id);
				if (link) moveTo(link);
			}
		},
		{ rootMargin: "-40% 0px -55% 0px" },
	);
	for (const section of sections) observer.observe(section);
	const hero = document.querySelector(".hero");
	if (hero) new IntersectionObserver(([entry]) => entry.isIntersecting && moveTo(null), { rootMargin: "0px 0px -60% 0px" }).observe(hero);
};

const boot = () => {
	for (const node of document.querySelectorAll("[data-terminal]")) renderTerminal(node);
	for (const node of document.querySelectorAll("[data-builder]")) renderBuilder(node);
	for (const node of document.querySelectorAll("[data-trace]")) renderTrace(node);
	for (const node of document.querySelectorAll("[data-chat]")) renderChat(node);
	setupAgentPairs();
	setupMarquee();
	setupEnrichment();
	setupNav();
	setupReveal();
	setupCopy();
};

boot();
