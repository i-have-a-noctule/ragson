/*
 * The interactive parts of the landing: the experiment builder, the verdict, the audit of one
 * answer, the agent chat and the install terminal. Ported from the landing kit of the design
 * artifact; icons are the Ragson drawings and every model and store shows its vendor mark.
 */
import { AGENT_PAIRS, setupHtml } from "../data/agent-pairs";
import { logoHtml } from "../data/logos";
import { iconSvg } from "../icons/render";

const icon = (name) => iconSvg(name);

const HAT =
	'<svg class="hat" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 15c0-5 1.6-9 5-9s5 4 5 9H7Z"/><rect fill="currentColor" x="2.5" y="15.5" width="19" height="2.4" rx="1.2"/></svg>';

const ASCII_LOGO = `     ▄▄████▄▄
    ▐████████▌
   ▀▀▀▀▀▀▀▀▀▀▀▀
┬─┐┌─┐┌─┐┌─┐┌─┐┌┐┌
├┬┘├─┤│ ┬└─┐│ ││││
┴└─┴ ┴└─┘└─┘└─┘┘└┘`;
const TAGLINE = "Compare RAG pipelines on one test set.";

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
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		const label = button.querySelector("[data-copy-label]");
		const before = label?.textContent;
		if (label) label.textContent = "Copied";
		button.setAttribute("aria-label", "Copied");
		setTimeout(() => {
			if (label) label.textContent = before;
			button.setAttribute("aria-label", "Copy");
		}, 1600);
	});
};

/* ---------- Terminal ---------- */

const INSTALL_COMMANDS = [
	"git clone https://github.com/i-have-a-noctule/ragson.git",
	"cd ragson",
	"cp .env.example .env",
	"make install",
	"make dev",
];

const INSTALL_OUTPUT = {
	0: ["Cloning into 'ragson'..."],
	3: ["uv sync + pnpm install ... done"],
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
			)}\n<span class="ok">${escapeHtml(ASCII_LOGO)}</span>\n${escapeHtml(TAGLINE)}\n\n<span class="out">  ➜  Console   http://localhost:5174</span>\n<span class="out">  ➜  API       http://localhost:8000</span>\n<span class="out">  ➜  MCP       http://localhost:8765/mcp</span>\n`;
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
	{ id: "agentic", label: "Agentic", stages: ["query", "index", "agent", "answer"] },
];

const CHUNKERS = ["recursive", "sentence", "semantic", "markdown_headings", "fixed_size"];
const MODELS = ["Claude Haiku 5.5", "GPT-5 mini", "Gemini 3 Flash", "Llama 4 70B (Ollama)"];
const EMBEDDINGS = ["text-embedding-3-small", "BGE-M3 (local)", "Qwen3 Embedding 0.6B (local)", "nomic-embed-text v1.5 (local)"];

// The vendor mark of each model and embedding option.
const OPTION_LOGOS = {
	"Claude Haiku 5.5": "claude",
	"GPT-5 mini": "openai",
	"Gemini 3 Flash": "gemini",
	"Llama 4 70B (Ollama)": "meta",
	"text-embedding-3-small": "openai",
	"BGE-M3 (local)": "baai",
	"Qwen3 Embedding 0.6B (local)": "qwen",
	"nomic-embed-text v1.5 (local)": "huggingFace",
};

const optionLabel = (value) => `${OPTION_LOGOS[value] ? logoHtml(OPTION_LOGOS[value]) : ""}<span class="option-text">${escapeHtml(String(value))}</span>`;

const STAGES = {
	query: { label: "Query", icon: "sparkles", llm: true, settings: ["rewriting", "expansion"] },
	index: { label: "Index", icon: "chunks", settings: ["chunker", "chunk_size", "embedding"] },
	retrieve: { label: "Retrieve", icon: "search", settings: ["candidates", "minimum_score"] },
	fuse: { label: "Fuse", icon: "merge", settings: ["fusion_k"] },
	rerank: { label: "Rerank", icon: "rank", settings: ["top_k"] },
	judge: { label: "Evidence judge", icon: "scale", llm: true, settings: ["top_k"] },
	graph: { label: "Graph expand", icon: "graph", settings: ["hops"] },
	agent: { label: "Agent turn", icon: "agent", llm: true, settings: ["max_searches"] },
	answer: { label: "Answer", icon: "answer", llm: true, settings: ["model"] },
};

const SETTINGS = {
	rewriting: { label: "Rewriting", kind: "toggle", default: false },
	expansion: { label: "Expansion", kind: "toggle", default: false },
	chunker: { label: "Chunker", kind: "select", options: CHUNKERS, default: "recursive" },
	chunk_size: { label: "Chunk size", kind: "number", default: 800, step: 200, min: 200, max: 2000 },
	embedding: { label: "Embedding", kind: "select", options: EMBEDDINGS, default: EMBEDDINGS[0] },
	candidates: { label: "Candidates", kind: "number", default: 20, step: 5, min: 5, max: 100 },
	minimum_score: { label: "Min score", kind: "number", default: 0.3, step: 0.1, min: 0, max: 0.9, decimals: 1 },
	fusion_k: { label: "Fusion k", kind: "number", default: 60, step: 10, min: 10, max: 120 },
	top_k: { label: "top_k", kind: "number", default: 5, step: 1, min: 1, max: 20 },
	hops: { label: "Hops", kind: "number", default: 1, step: 1, min: 1, max: 3 },
	max_searches: { label: "Max searches", kind: "number", default: 4, step: 1, min: 1, max: 10 },
	model: { label: "Model", kind: "select", options: MODELS, default: MODELS[0] },
};

const SHORT = {
	rewriting: "rewrite",
	expansion: "expand",
	chunker: "chunks",
	chunk_size: "size",
	embedding: "embed",
	candidates: "cand",
	minimum_score: "min",
	fusion_k: "k",
	top_k: "top_k",
	hops: "hops",
	max_searches: "searches",
	model: "model",
};

const defaultValues = () => Object.fromEntries(Object.entries(SETTINGS).map(([key, spec]) => [key, spec.default]));

const formatValue = (key, value) => {
	const spec = SETTINGS[key];
	if (spec.kind === "number") return spec.decimals ? value.toFixed(spec.decimals) : String(value);
	if (spec.kind === "toggle") return value ? "on" : "off";
	return String(value);
};

const renderBuilder = (node) => {
	const baseline = { architecture: "hybrid_bm25_rerank", values: defaultValues() };
	const contenders = [
		{ id: 1, architecture: "hybrid_bm25_rerank", values: defaultValues() },
		{ id: 2, architecture: "hybrid_bm25_rerank", values: { ...defaultValues(), top_k: 10, rewriting: true } },
	];
	let open = 0;
	let nextId = 3;
	const cases = Number(node.dataset.cases ?? 40);

	const changedKeys = (contender) =>
		Object.keys(SETTINGS).filter((key) => contender.values[key] !== baseline.values[key]);

	const nameOf = (contender, index) => {
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		if (index === 0) return `${arch.label}`;
		const changes = changedKeys(contender).map((key) => `${SHORT[key]} ${formatValue(key, contender.values[key])}`);
		const archPart = contender.architecture === baseline.architecture ? "" : arch.label;
		return [archPart, ...changes].filter(Boolean).join(" · ") || `${arch.label} copy`;
	};

	const changeCount = (contender, index) =>
		index === 0 ? 0 : changedKeys(contender).length + (contender.architecture === baseline.architecture ? 0 : 1);

	const llmCallsPerCase = (contender) => {
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		let calls = 1;
		if (contender.values.rewriting) calls += 1;
		if (contender.values.expansion) calls += 1;
		if (arch.stages.includes("judge")) calls += 1;
		if (arch.stages.includes("agent")) calls += contender.values.max_searches;
		return calls + 1;
	};

	const settingHtml = (contender, key, index) => {
		const spec = SETTINGS[key];
		const value = contender.values[key];
		const changed = index > 0 && value !== baseline.values[key];
		let control;
		if (spec.kind === "number") {
			control = `<button class="setting-step" data-act="dec" data-key="${key}" aria-label="Decrease ${spec.label}">${icon("minus")}</button><span>${formatValue(key, value)}</span><button class="setting-step" data-act="inc" data-key="${key}" aria-label="Increase ${spec.label}">${icon("plus")}</button>`;
		} else if (spec.kind === "toggle") {
			control = `<button class="setting-toggle" role="switch" aria-checked="${value}" aria-label="${spec.label}" data-act="toggle" data-key="${key}"></button>`;
		} else {
			control = `<button class="setting-select" data-act="cycle" data-key="${key}" title="Change ${spec.label}">${optionLabel(value)}</button>`;
		}
		return `<div class="setting${changed ? " is-changed" : ""}"><span>${spec.label}</span><span class="setting-value">${control}</span></div>`;
	};

	const render = () => {
		const contender = contenders[open];
		const arch = ARCHITECTURES.find((item) => item.id === contender.architecture);
		const totalCalls = contenders.reduce((sum, item) => sum + llmCallsPerCase(item) * cases, 0);
		node.innerHTML = `
        <div class="canvas builder">
          <div class="canvas-head">${icon("flask")}<span>New experiment</span><span class="meta">${cases} cases · sample test set</span></div>
          <div class="builder-tabs" role="tablist" aria-label="Contenders">
            ${contenders
						.map(
							(item, index) => `<button class="builder-tab" role="tab" aria-selected="${index === open}" data-act="open" data-index="${index}" style="color:${index === 0 ? "var(--accent-brand)" : ""}">${HAT}<span class="mono" style="font-size:12px">${escapeHtml(nameOf(item, index))}</span>${index === 0 ? '<span class="changed">baseline</span>' : `<span class="changed">${changeCount(item, index)} changed</span>`}</button>`,
						)
						.join("")}
            <button class="builder-tab builder-add" data-act="add">${icon("plus")}Add contender</button>
            <button class="builder-tab builder-add" data-act="sweep">${icon("split")}Sweep top_k</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 22px 0;font-size:13px;color:var(--text-muted)">
            <span>Architecture</span>
            <button class="setting-select chip" data-act="arch" style="height:28px">${escapeHtml(arch.label)} ${icon("refresh")}</button>
            ${open > 0 ? `<button class="btn btn-text btn-sm" data-act="remove" style="margin-left:auto">${icon("x")}Remove contender</button>` : ""}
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
            <span style="margin-left:auto" class="subtle">Every contender runs on the same cases, judged by JEV.</span>
          </div>
        </div>`;
	};

	node.addEventListener("click", (event) => {
		const button = event.target.closest("[data-act]");
		if (!button) return;
		const contender = contenders[open];
		const key = button.dataset.key;
		switch (button.dataset.act) {
			case "open":
				open = Number(button.dataset.index);
				break;
			case "add": {
				const copy = { id: nextId++, architecture: contenders.at(-1).architecture, values: { ...contenders.at(-1).values } };
				contenders.push(copy);
				open = contenders.length - 1;
				break;
			}
			case "sweep": {
				const source = contenders[open];
				for (const value of [3, 8, 12]) {
					if (contenders.length >= 7) break;
					contenders.push({ id: nextId++, architecture: source.architecture, values: { ...source.values, top_k: value } });
				}
				open = contenders.length - 1;
				break;
			}
			case "remove":
				contenders.splice(open, 1);
				open = Math.max(0, open - 1);
				break;
			case "arch": {
				const index = ARCHITECTURES.findIndex((item) => item.id === contender.architecture);
				contender.architecture = ARCHITECTURES[(index + 1) % ARCHITECTURES.length].id;
				if (open === 0) baseline.architecture = contender.architecture;
				break;
			}
			case "toggle":
				contender.values[key] = !contender.values[key];
				break;
			case "cycle": {
				const options = SETTINGS[key].options;
				contender.values[key] = options[(options.indexOf(contender.values[key]) + 1) % options.length];
				break;
			}
			case "inc":
			case "dec": {
				const spec = SETTINGS[key];
				const delta = button.dataset.act === "inc" ? spec.step : -spec.step;
				const next = Math.min(spec.max, Math.max(spec.min, contender.values[key] + delta));
				contender.values[key] = Number(next.toFixed(spec.decimals ?? 0));
				break;
			}
		}
		if (open === 0) baseline.values = { ...contenders[0].values };
		render();
		const again = node.querySelector(
			button.dataset.act === "open" || button.dataset.act === "add" || button.dataset.act === "sweep"
				? '[aria-selected="true"]'
				: `[data-act="${button.dataset.act}"]${key ? `[data-key="${key}"]` : ""}`,
		);
		again?.focus();
	});

	render();
};

/* ---------- Verdict ---------- */

const VERDICT = [
	{ name: "Hybrid BM25 + rerank · top_k 10", score: 0.86 },
	{ name: "Hybrid BM25 + rerank", score: 0.81, baseline: true },
	{ name: "Agentic · searches 4", score: 0.78 },
	{ name: "Simple · chunks semantic", score: 0.69 },
];

const renderVerdict = (node) => {
	const rows = VERDICT.map(
		(row, index) =>
			`<div class="verdict-row"><span style="color:${index === 0 ? "var(--accent-brand)" : "var(--text-subtle)"}">${index === 0 ? icon("trophy") : `<span class="mono" style="font-size:12px">${index + 1}</span>`}</span><span class="verdict-name">${escapeHtml(row.name)}${row.baseline ? ' <span class="subtle" style="font-family:var(--font-ui);font-weight:400">baseline</span>' : ""}</span><span class="meter${index === 0 ? " best" : ""}"><i style="--value:0%" data-value="${row.score * 100}%"></i></span><span class="score${index === 0 ? " best" : ""}">${Math.round(row.score * 100)}%</span></div>`,
	).join("");
	node.innerHTML = `<div class="canvas"><div class="canvas-head">${icon("gauge")}<span>Verdict</span><span class="chip" style="height:22px;margin-left:8px">Sample data</span><span class="meta">correct · 40 cases</span></div><div class="canvas-body" style="padding-block:6px">${rows}</div><div class="builder-foot"><span>${icon("trophy")} Best: <strong>top_k 10</strong> by <strong>5 pts</strong> over the baseline</span><span>${icon("clock")} Fastest: <strong>Simple</strong></span><span>${icon("coins")} Cheapest: <strong>Simple</strong></span></div></div>`;
	const fill = () => {
		for (const bar of node.querySelectorAll("[data-value]")) bar.style.setProperty("--value", bar.dataset.value);
	};
	if (reducedMotion) fill();
	else whenVisible(node, () => requestAnimationFrame(fill));
};

/* ---------- Audit trace ---------- */

const TRACE = [
	{ icon: "sparkles", llm: true, title: "Query rewriting", detail: '"refund window for annual plans" → "annual plan refund policy days"', time: "412 ms" },
	{ icon: "search", logo: "qdrant", title: "Vector search", detail: "20 candidates · cosine · Qdrant", time: "38 ms" },
	{ icon: "document", logo: "sqlite", title: "Lexical search", detail: "20 candidates · BM25 · SQLite FTS5", time: "9 ms" },
	{ icon: "merge", title: "Reciprocal rank fusion", detail: "31 unique passages", time: "1 ms" },
	{ icon: "rank", logo: "baai", title: "Rerank · BGE reranker v2 M3", detail: '<span class="kept">#1 billing/refunds.md 0.94 kept</span> · <span class="kept">#2 plans/annual.md 0.88 kept</span> · <span class="dropped">#9 faq/legacy.md 0.21</span> below min score', time: "164 ms", html: true },
	{ icon: "answer", logo: "claude", llm: true, title: "Answer generation · Claude Haiku 5.5", detail: "5 passages in the prompt · 1,284 prompt tokens · cites [1] [2]", time: "1.9 s" },
	{ icon: "scale", llm: true, title: "Judge · JEV by TypeSafe", detail: "correct 0.97 · complete 0.84", time: "0.2 s" },
];

const renderTrace = (node) => {
	node.innerHTML = `<div class="canvas"><div class="canvas-head">${icon("eye")}<span>Audit of one answer</span><span class="chip" style="height:22px;margin-left:8px">Sample data</span><span class="meta">case 17 · Hybrid BM25 + rerank</span></div><div class="canvas-body trace" style="padding-block:4px">${TRACE.map(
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
// apps/agent-interface/src/ragson_agent/ui_urls.py), with a sample id and the port as a placeholder.
const RESULTS_URL = "http://localhost:<PORT>/experiments/3f9c2a71d84e4b0f9a6c15e2b7d0c843?view=overview";

// One request, the whole process: knowledge base, index, test set, experiment, then the result.
const CHAT = [
	{
		who: "you",
		text: "Turn the PDFs in my inbox into a knowledge base, index it, write a test set and compare Hybrid BM25 + rerank with Agentic. Send me the results.",
	},
	{ who: "agent", text: "Creating the knowledge base from the 24 files in your inbox.", tools: [["create_knowledge_base_draft", "files: 24"], ["publish_knowledge_base_draft", "name: support-docs"]] },
	{ who: "agent", text: "Building the index with recursive chunks and BGE-M3 embeddings.", tools: [["build_index", "chunker: recursive · embedding: BGE-M3"]] },
	{ who: "agent", text: "Writing a test set of 40 questions from the documents.", tools: [["generate_testset", "cases: 40"]] },
	{ who: "agent", text: "Running both contenders on the same 40 cases, judged by JEV.", tools: [["create_experiment", "contenders: 2 · judge: JEV"]] },
	{ who: "agent", summary: true },
];

const SUMMARY = `<p>Done. <b class="strong">Hybrid BM25 + rerank</b> answers best: 81% correct, 3 points over Agentic, and about twice as fast. Agentic does better on the questions with two parts.</p>
<ul class="chat-results"><li><span>Hybrid BM25 + rerank</span><span class="mono">81% · 1.9 s</span></li><li><span>Agentic</span><span class="mono">78% · 4.2 s</span></li></ul>
<p class="chat-report">Here is the results report of this experiment:</p>
<a class="chat-link" href="#verdict">${icon("external-link")}<span class="mono">${escapeHtml(RESULTS_URL)}</span></a>`;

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
// the chat on the right (its head and each agent avatar), and the current host in the host row.
const PAIR_INTERVAL_MS = 7000;

const setupAgentPairs = () => {
	const connect = document.querySelector("[data-mcp-connect]");
	const cycle = document.querySelector("[data-provider-cycle]");
	if (!connect || !cycle) return;
	const name = document.querySelector("[data-provider-name]");
	const hostMark = connect.querySelector("[data-host-mark]");
	const hostLabel = connect.querySelector("[data-host-label]");
	const setup = connect.querySelector("[data-host-setup]");
	const hosts = [...document.querySelectorAll("[data-host-index]")];
	let index = 0;

	const swapIn = (element, html) => {
		element.innerHTML = html;
		element.classList.remove("is-swapping");
		void element.offsetWidth;
		element.classList.add("is-swapping");
	};

	const show = () => {
		const pair = AGENT_PAIRS[index];
		const mark = `${logoHtml(pair.provider.logo)}<span class="sr-only">${pair.provider.name}</span>`;
		for (const element of document.querySelectorAll("[data-provider-cycle], [data-provider-mark]")) swapIn(element, mark);
		if (name) name.textContent = `Any AI provider · ${pair.provider.name}`;
		swapIn(hostMark, logoHtml(pair.host.logo));
		hostLabel.textContent = `Connect ${pair.host.label}`;
		swapIn(setup, setupHtml(pair));
		connect.dataset.copyText = pair.setup.code;
		for (const host of hosts) host.classList.toggle("is-current", Number(host.dataset.hostIndex) === index);
	};

	show();
	if (reducedMotion) return;
	setInterval(() => {
		index = (index + 1) % AGENT_PAIRS.length;
		show();
	}, PAIR_INTERVAL_MS);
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

/* ---------- Nav: shrinks on scroll, and a pill follows the stage in view ---------- */

const setupNav = () => {
	const nav = document.querySelector("[data-nav]");
	if (!nav) return;
	const indicator = nav.querySelector(".nav-indicator");
	const links = [...nav.querySelectorAll("[data-nav-link]")];
	const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 12);
	onScroll();
	window.addEventListener("scroll", onScroll, { passive: true });

	const moveTo = (link) => {
		for (const item of links) item.classList.toggle("is-current", item === link);
		if (!indicator) return;
		if (!link) {
			indicator.style.opacity = "0";
			return;
		}
		indicator.style.opacity = "1";
		indicator.style.setProperty("--x", `${link.offsetLeft}px`);
		indicator.style.setProperty("--w", `${link.offsetWidth}px`);
	};

	const byId = new Map(links.map((link) => [link.getAttribute("href").slice(1), link]));
	const sections = [...document.querySelectorAll("section.stage[id]")];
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
	for (const node of document.querySelectorAll("[data-verdict]")) renderVerdict(node);
	for (const node of document.querySelectorAll("[data-trace]")) renderTrace(node);
	for (const node of document.querySelectorAll("[data-chat]")) renderChat(node);
	setupAgentPairs();
	setupEnrichment();
	setupNav();
	setupReveal();
	setupCopy();
};

boot();
