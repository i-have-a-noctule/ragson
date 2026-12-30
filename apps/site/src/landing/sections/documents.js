/** One window holds the terminal and the real console on one time ruler; the activity pill says what the agent does. */
import * as DATA from "../../data/sample";
import { clamp, esc, hat, icon, lerp, logo, range, sampleChip, stageHead } from "../kit";

const HOSTS = DATA.MCP_HOSTS;
const HEAD = stageHead("01", "Documents", "and the agent that brings them");
const TITLE = "Let your coding agent feed the pipeline.";
const BODY =
	"Ragson ships an MCP server. Your agent uploads documents, builds indexes, writes a test set and starts the experiment from the editor or the terminal you already use, with the model provider you already use.";
const FOOT = `<p class="rs-caption foot"><span class="mono">docker compose up</span> serves MCP on port <span class="mono">${DATA.MCP_PORT}</span>. Change it in the command if you moved the server.</p>`;
const PROMPT = DATA.CHAT[0].text;
/** One job for each part of the request, with the tool calls of the sample chat. */
const JOBS = DATA.CHAT.filter((message) => message.tools).map((message, i) => ({
	// The word joiner keeps "BGE-M3" on one line.
	text: message.text.replace("BGE-M3", "BGE-\u2060M3"),
	tools: message.tools,
	icon: ["document", "chunks", "database", "flask"][i],
	done: ["24 files, published", "Index ready", "40 cases", "2 contenders, 40 cases each"][i],
}));
const RESULT_TEXT = "Hybrid BM25 + rerank answers best: 32 of 40 right, one more than Agentic, and about twice as fast.";
const head = (tag = "") => `<header class="rs-head ${tag}"><div>${HEAD}<h3 class="h2">${TITLE}</h3></div><p class="body">${BODY}</p></header>`;
/** The command as a reader sees it: a long command folds at its flags, the JSON keeps short lists on a line. */
const folded = ({ setup }) => {
	if (setup.kind === "command") return `<span class="sign">$ </span>${esc(setup.code.replace(/ (?=--transport|--url|(?<!--url )http:)/g, " \\\n    "))}`;
	const text = setup.code.replace(/\[\s*"-y",\s*"mcp-remote",\s*/, '["-y", "mcp-remote",\n               ').replace(/"\s*\]/, '"]');
	return esc(text).replace(/&quot;([^&]*)&quot;(:?)/g, (_, word, colon) => (colon ? `<span class="key">"${word}"</span>:` : `"${word}"`));
};
const whereOf = ({ setup }) =>
	setup.kind === "command" ? "Run it in a terminal" : `<span title="${esc(setup.file)}">${esc(setup.file).replaceAll("/", "/<wbr>")}</span>`;
const copyButton = (rung = "btn-quiet") =>
	`<button class="btn ${rung} copy" type="button" data-copy>${icon("copy")}<span aria-live="polite">Copy</span></button>`;
/** The command box: the agents, the place where the command goes, the command and Copy. It never changes its height. */
const commandBox = `<div class="rs-surface cmd"><div class="cmd-in">
<div class="cmd-tabs" role="tablist" aria-label="Agents that connect to the Ragson MCP server">${HOSTS.map(({ host }, i) => `<button class="rs-tab" type="button" role="tab" data-host="${i}" title="${host.label}">${logo(host.logo)}<span>${host.label}</span></button>`).join("")}</div>
<div class="cmd-main" role="tabpanel" aria-label="Setup command"><div class="cmd-head"><p><b data-label></b><span data-where></span></p>${copyButton()}</div><pre class="rs-code" data-code tabindex="0"></pre></div>
</div></div>`;
const connectRow = `<div class="connect"><div><p class="rs-lead">Connect the agent you use once. Then one request runs the whole job.</p>${FOOT}</div>${commandBox}</div>`;
/** The agent the reader picked, its command and Copy. A press or the arrow keys change it. */
const connect = (k, { onPick } = {}) => {
	let index = 0;
	const tabs = k.$$("[data-host]");
	const show = (next) => {
		index = (next + HOSTS.length) % HOSTS.length;
		const pair = HOSTS[index];
		tabs.forEach((tab, i) => {
			const own = Number(tab.dataset.host) === index;
			tab.setAttribute(tab.getAttribute("role") === "tab" ? "aria-selected" : "aria-pressed", String(own));
			tab.tabIndex = own ? 0 : -1;
		});
		for (const node of k.$$("[data-mark]")) node.innerHTML = logo(pair.host.logo);
		for (const node of k.$$("[data-label]")) node.textContent = pair.host.label;
		for (const node of k.$$("[data-where]")) node.innerHTML = whereOf(pair);
		for (const node of k.$$("[data-code]")) {
			node.innerHTML = folded(pair);
			node.scrollTo(0, 0);
		}
		onPick?.(index, pair);
	};
	k.on(k.root, "click", async (event) => {
		const host = event.target.closest("[data-host]");
		if (host) show(Number(host.dataset.host));
		const copy = event.target.closest("[data-copy]");
		if (!copy) return;
		const label = k.$("span", copy);
		const mark = k.$(".icon", copy);
		try {
			await navigator.clipboard.writeText(HOSTS[index].setup.code);
			label.textContent = "Copied";
			mark.outerHTML = icon("check");
			copy.classList.add("is-done");
		} catch {
			// Without clipboard access the command is selected, so one key copies it.
			getSelection().selectAllChildren(k.$("[data-code],.face.front .rs-code"));
			label.textContent = "Selected";
		}
		k.after(1800, () => {
			label.textContent = "Copy";
			k.$(".icon", copy).outerHTML = icon("copy");
			copy.classList.remove("is-done");
		});
	});
	k.on(k.root, "keydown", (event) => {
		if (!event.target.closest("[data-host]")) return;
		const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
		if (!move) return;
		event.preventDefault();
		show(index + move);
		tabs.find((tab) => Number(tab.dataset.host) === index)?.focus();
	});
	show(0);
	return {
		show,
		get index() {
			return index;
		},
	};
};

export const markup = () => {
	/** The knowledge base icon of the console, from its icon-drawings.ts. */
	const layers = (size) =>
		`<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"${size > 19 ? ' data-signal="on"' : ""}><path class="icon-signal icon-signal-shape" d="M3 8.5c.6 1.3 2 2 4 2.3h10c2-.3 3.4-1 4-2.3-.6-1.3-2-2-4-2.3H7c-2 .3-3.4 1-4 2.3Z"/><path d="M3 13c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3"/><path d="M3 17.5c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3"/></svg>`;
	const nav = (name, label, tag = "") => `<li class="${tag}" title="${label}">${name === "layers" ? layers(18) : icon(name, 18)}<i></i></li>`;
	const chevron = '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.500 10.500 8 6 12.500"/></svg>';
	const offer = (title) =>
		`<tr><td><b>${title}${chevron}</b><span class="sub">Official benchmark</span></td><td><span class="pill11">${icon("clock")}Not installed</span></td><td></td><td></td><td></td><td class="act"><span class="link">${icon("download")}Install</span></td></tr>`;
	return `
<div class="rs-section"><div class="wrap">
${head()}
<div class="rs-surface win">
<div class="panes">
<div class="term"><div class="rs-bar"><span class="who">${logo("claudeCode")}Claude Code</span>${sampleChip}</div>
	<div class="tty"><p class="ask"><i class="sign">&gt;</i>${PROMPT}</p>
	${JOBS.map((job, i) => `<div class="say" data-step="${i}"><p>${job.text}</p>${job.tools.map(([name, args]) => `<span class="use"><b>ragson</b> ${name} <i>${esc(args)}</i></span>`).join("")}<span class="ret">${job.done}</span></div>`).join("")}
	<div class="say end" data-step="4"><p>${RESULT_TEXT}</p></div></div>
</div>
<div class="app" aria-label="The Ragson console, Knowledge bases">
	<aside>${hat("brand")}<ul>${nav("flask", "Experiments", "ex")}${nav("layers", "Knowledge bases", "kb now")}${nav("database", "Test sets", "ts")}${nav("agent", "MCP", "mcp")}</ul></aside>
	<div class="page"><p class="crumb">Data${chevron}<b>Knowledge bases</b></p>
		<div class="pagehead"><span class="tile">${layers(20)}</span><div><b>Knowledge bases</b><span>The documents that experiments search.</span></div></div>
		<div class="grid"><table><thead><tr><th>Knowledge base</th><th>Status</th><th class="n">Documents</th><th class="n">Indexes</th><th>Default index</th><th></th></tr></thead><tbody>
			<tr class="mine"><td><b>${DATA.SAMPLE_KNOWLEDGE_BASE}${chevron}</b><span class="sub" data-note></span><span class="bar11"><i></i></span></td><td><span class="pill11" data-status></span></td><td class="n">24</td><td class="n" data-indexes></td><td data-index></td><td class="act"><span class="link" data-act></span></td></tr>
			${offer("FRAMES")}${offer("MultiHop-RAG")}
		</tbody></table></div>
	</div>
	<div class="agentpill" tabindex="0"><span class="edge"><i></i></span>${logo("claudeCode")}<span><b data-headline></b><em data-action></em></span>
		<div class="card11" role="tooltip"><p>${icon("agent")}<span data-headline></span></p><ul data-log></ul></div></div>
</div>
</div>
<div class="ruler"><div class="spans" aria-hidden="true"></div><input class="rs-range" type="range" min="0" max="1000" value="1000" aria-label="Moment of the session"></div>
</div>
${connectRow}
</div></div>`;
};

export const mount = (k) => {
	connect(k);
	const SPANS = [
		{ from: 30, to: 230 },
		{ from: 260, to: 480 },
		{ from: 510, to: 710 },
		{ from: 740, to: 960 },
	];
	const kb = DATA.SAMPLE_KNOWLEDGE_BASE;
	/** The words of the pill, as the console writes them for each tool call. */
	const DOING = [
		`Uploading documents to ${kb}`,
		`Waiting for the index build of ${kb}`,
		`Waiting for the test set of ${kb}`,
		"Waiting for the results of an experiment",
	];
	const DID = [`Uploaded documents to ${kb}`, `Built an index of ${kb}`, `Wrote a test set for ${kb}`, "Ran an experiment"];
	const input = k.$(".ruler input");
	k.$(".spans").innerHTML = SPANS.map(
		(span, i) =>
			`<button type="button" tabindex="-1" data-jump="${i}" style="left:${span.from / 10}%;width:${(span.to - span.from) / 10}%">${JOBS[i].tools[0][0]}</button>`,
	).join("");
	const spans = k.$$(".spans button");
	const says = k.$$(".say");
	const row = k.$(".mine");
	const pill = k.$(".agentpill");
	const put = (selector, html) => {
		for (const node of k.$$(selector)) if (node.innerHTML !== html) node.innerHTML = html;
	};
	const rail = (name, busy) => k.$(`.${name}`).classList.toggle("busy", busy);
	let statusNow = "";
	const show = (t) => {
		input.value = t;
		input.style.setProperty("--value", `${t / 10}%`);
		const step = SPANS.findIndex((span) => t < span.to);
		const at = step < 0 ? 4 : step;
		const open = step >= 0 && t >= SPANS[step].from;
		input.setAttribute("aria-valuetext", at === 4 ? "Finished" : JOBS[at].tools[0][0]);
		spans.forEach((span, i) => span.classList.toggle("on", open && i === at));
		says.forEach((say, i) => {
			say.classList.toggle("on", i < at || (i === at && (open || at === 4)));
			say.classList.toggle("live", open && i === at);
		});
		const built = clamp((t - SPANS[1].from) / (SPANS[1].to - SPANS[1].from));
		const building = at === 1 && open;
		const ready = at > 1;
		row.classList.toggle("none", at === 0);
		row.style.setProperty("--p", built);
		k.$(".bar11").hidden = !building;
		k.$(".bar11").style.display = building ? "" : "none";
		put("[data-note]", building ? (built < 0.25 ? "Chunking concepts" : "Embedding chunks") : ready ? "" : "Published, no index yet");
		const status = building ? "run" : ready ? "ok" : "";
		if (status !== statusNow || !k.$("[data-status]").innerHTML) {
			statusNow = status;
			k.$("[data-status]").className = `pill11 ${status}`;
			put("[data-status]", building ? `${icon("refresh")}Building` : ready ? `${icon("check")}Ready` : `${icon("clock")}Not indexed`);
		}
		put("[data-indexes]", at === 0 ? "" : building || ready ? "1" : "0");
		put("[data-index]", ready ? 'Recursive<span class="sub">BGE-M3</span>' : "");
		put("[data-act]", ready ? `${icon("plus")}Build index` : building ? "" : `Continue setup${icon("arrow-right")}`);
		rail("ts", at === 2 && open);
		rail("ex", at === 3 && open);
		rail("mcp", open);
		rail("kb", building);
		pill.classList.toggle("gone", t < SPANS[0].from);
		pill.classList.toggle("live", open);
		put("[data-headline]", at === 4 ? "Claude Code finished" : "Claude Code is working");
		put("[data-action]", open ? DOING[at] : DID[Math.max(0, at - 1)]);
		put(
			"[data-log]",
			[
				open && `<li>${icon("refresh")}${DOING[at]}</li>`,
				...range(at)
					.reverse()
					.slice(0, 3)
					.map((i) => `<li>${icon("check")}${DID[i]}</li>`),
			]
				.filter(Boolean)
				.join(""),
		);
	};
	let playing = false;
	k.on(input, "input", () => {
		playing = false;
		show(Number(input.value));
	});
	k.on(k.root, "click", (event) => {
		const jump = event.target.closest("[data-jump]");
		if (!jump) return;
		playing = false;
		const span = SPANS[jump.dataset.jump];
		show(lerp(span.from, span.to, 0.55));
	});
	show(1000);
	if (k.reduced) return;
	k.visible(
		k.$(".win"),
		() => {
			playing = true;
			let t = 0;
			const stop = k.loop((_, delta) => {
				if (!playing) return stop();
				t = Math.min(1000, t + delta * 78);
				show(t);
				if (t === 1000) stop();
			});
		},
		0.35,
	);
};
