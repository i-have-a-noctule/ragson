/** The three real first screens in one window: the terminal, the admin account and the console. */
import * as DATA from "../../data/sample";
import { esc, icon, img, logo, range, stageHead } from "../kit";

const COMMANDS = DATA.INSTALL_COMMANDS;
const OUTPUT = DATA.INSTALL_OUTPUT;
const CONSOLE = "localhost:8080";
const MCP = `localhost:${DATA.MCP_PORT}`;
const HEAD = stageHead("09", "Verdict", "on your own documents");
const TITLE = "Get your own verdict.<br>Four commands away.";
const BODY = "You need Docker and a key for one model provider, such as OpenRouter or OpenAI. No documents ready? Ragson comes with a demo handbook and 40 test questions.";
/** What to do after the four commands, as the README says it. */
const NEXT = [
	["Open the setup link", "The terminal prints it. Create your account there."],
	["Add your model provider", "Paste its key on the Models screen."],
	["Run your first comparison", "Use the demo handbook, or your own documents."],
];
const intro = `<header class="rs-head"><div>${HEAD}<h2 class="h2">${TITLE}</h2></div><p class="body">${BODY}</p></header>`;
/** A command that breaks only after a slash or a space, never inside a name. */
const soft = (text) => esc(text).replace(/[^\s/]*\/+|[^\s/]+/g, (part) => `<span class="nb">${part}</span>${part.endsWith("/") ? "<wbr>" : ""}`);
const line = (i) => `<span class="prompt">$ </span>${soft(COMMANDS[i])}`;
const copyAll = `<button class="btn btn-secondary copy" type="button">${icon("copy")}<span class="said" aria-live="polite">Copy all four</span></button>`;
const github = `<a class="btn btn-text" href="${DATA.REPOSITORY}">${logo("github")}Clone Ragson on GitHub${icon("external-link")}</a>`;
/** The row that ends every option: copy, the repository, the README. */
const foot = (className = "", note = "Runs in Docker on your machine.") =>
	`<div class="foot ${className}">${copyAll}${github}<p class="footnote"><span>${note} The <a href="${DATA.README_URL}">README${icon("external-link")}</a> has every command.</span></p></div>`;
const setCopy = (k, onCopy = () => {}) => {
	for (const button of k.$$(".copy")) {
		const label = k.$(".said", button);
		const before = label?.textContent;
		k.on(button, "click", async (event) => {
			event.stopPropagation();
			onCopy(button);
			try {
				await navigator.clipboard.writeText(button.dataset.text ?? COMMANDS.join("\n"));
				button.classList.add("is-copied");
				if (label) label.textContent = "Copied";
			} catch {
				if (label) label.textContent = "Copy was blocked";
			}
			k.after(1800, () => {
				button.classList.remove("is-copied");
				if (label) label.textContent = before;
			});
		});
	}
};
/** Arrow keys in a tab list. */
const setTabKeys = (k, tabs, show) =>
	tabs.forEach((tab, i) =>
		k.on(tab, "keydown", (event) => {
			const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
			if (!move) return;
			event.preventDefault();
			const next = (i + move + tabs.length) % tabs.length;
			show(next);
			tabs[next].focus();
		}),
	);

export const markup = () => {
	const glyph = (inner) =>
		`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
	const paths = (...list) => glyph(list.map((d) => `<path d="${d}"/>`).join(""));
	const G = {
		rocket: paths(
			"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z",
			"m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z",
			"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0",
			"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
		),
		lock: glyph('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
		user: glyph('<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>'),
		userPlus: glyph('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
		chevron: paths("m9 18 6-6-6-6"),
		plug: paths("M9 3v4", "M15 3v4", "M6 7h12v3.5a6 6 0 0 1-12 0Z", "M12 16.5v2a2.5 2.5 0 0 0 2.5 2.5H19"),
		server: paths(
			"M4.5 3.5h15a1.5 1.5 0 0 1 1.5 1.5v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 7.5V5a1.5 1.5 0 0 1 1.5-1.5Z",
			"M4.5 11h15a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15v-2.5A1.5 1.5 0 0 1 4.5 11Z",
			"M7 6.25h.01",
			"M7 13.75h.01",
			"M3 19c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
		),
		layers: paths(
			"M3 8.5c.6 1.3 2 2 4 2.3h10c2-.3 3.4-1 4-2.3-.6-1.3-2-2-4-2.3H7c-2 .3-3.4 1-4 2.3Z",
			"M3 13c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			"M3 17.5c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
		),
		sliders: paths("M3 7h18", "M3 13h18", "M3 19h18", "M12.5 7a2.5 2.5 0 0 1 5 0Z", "M5.5 13a2.5 2.5 0 0 1 5 0Z", "M10.5 19a2.5 2.5 0 0 1 5 0Z"),
	};
	// The startup banner prints the hat in quadrant glyphs: four small cells per character.
	const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";
	const cells = DATA.BANNER_HAT.flatMap((text, y) =>
		[...text].flatMap((char, x) =>
			range(4)
				.filter((b) => QUADRANTS.indexOf(char) & (1 << b))
				.map((b) => `<rect x="${x * 2 + (b % 2)}" y="${y * 2 + (b >> 1)}" width="1.03" height="1.03"/>`),
		),
	);
	const banner = `<svg viewBox="0 0 40 12" preserveAspectRatio="none" shape-rendering="crispEdges" fill="currentColor" role="img" aria-label="The Ragson hat">${cells.join("")}</svg>`;
	const item = (mark, name, text, now = "") => `<div class="item ${now}">${mark}<span>${name}<small>${text}</small></span></div>`;
	const field = (mark, label, value = "", hint = "", end = "") =>
		`<div class="field"><span>${mark}${label}</span><div class="input"><span>${value}</span>${end}</div>${hint ? `<em>${hint}</em>` : ""}</div>`;
	const steps = [
		"Connect your AI agent",
		"Configure your AI providers",
		"Create a knowledge base",
		"Build an index",
		"Create a test set",
		"Run your first experiment",
	];
	return `<div class="wrap rs-section">${intro}<div class="run" id="install"><div class="rs-tabs" role="tablist" aria-label="First screens">${[
		[icon("terminal"), "Terminal"],
		[G.user, "Admin account"],
		[icon("flask"), "Console"],
	]
		.map(([glyph, name], i) => `<button class="rs-tab" type="button" role="tab" aria-selected="${i === 0}">${glyph}<i>${i + 1}</i>${name}</button>`)
		.join("")}</div>
<div class="app">
<div class="view on" role="tabpanel" aria-label="Terminal"><div class="first"><div class="term">${COMMANDS.map((_, i) => `<p>${line(i)}</p>${i ? "" : `<p class="out">${esc(OUTPUT[0][0])}</p>`}`).join("")}<div class="banner">${banner}<div><p><b>ragson</b></p><p>Compare RAG pipelines on one test set.</p></div></div><dl class="pairs"><dt>Console</dt><dd>http://${CONSOLE}</dd><dt>MCP</dt><dd>http://${MCP}/mcp</dd></dl><p class="out">Open this link to create the admin:</p><button class="setup-link" type="button">http://${CONSOLE}/setup#token=...</button></div><ol class="next">${NEXT.map(([name, text]) => `<li><b>${name}</b>${text}</li>`).join("")}</ol></div></div>
<div class="view" role="tabpanel" aria-label="Admin account"><div class="auth"><div class="photo"><img src="${img("object-verdict")}" alt=""></div><div class="auth-main"><div class="auth-column"><div class="auth-brand"><img src="/brand/ragson-logo-horizontal-on-dark.svg" alt="Ragson"><span class="led-text"><i class="dot"></i>Backend connected</span></div><div><h3>Create the admin account</h3><p>Choose a username and a password.</p></div>${field(G.user, "Username", "admin")}${field(G.lock, "Password", "", "8 to 72 characters.", icon("eye"))}${field(G.lock, "Repeat the password", "", "", icon("eye"))}<div class="tick"><i>${icon("check")}</i>Remember this device</div><button class="btn btn-secondary create" type="button">${G.userPlus.replace("<svg", '<svg width="16" height="16"')}Create admin account</button></div></div></div></div>
<div class="view" role="tabpanel" aria-label="Console"><div class="console"><div class="rail" tabindex="0" aria-label="Sidebar"><h4>Run</h4>${item(icon("flask"), "Experiments", "Compare architectures", "now")}<h4>Data</h4>${item(G.layers, "Knowledge bases", "Indexed documents")}${item(icon("database"), "Test sets", "Test cases to score")}<h4>Configure</h4>${item(G.sliders, "Architectures", "RAG pipelines to tune")}${item(G.plug, "Models", "LLMs &amp; embeddings")}${item(G.server, "Storage", "Vector, lexical &amp; graph stores")}${item(icon("scale"), "Evals", "Metrics that score answers")}<h4>Agents</h4>${item(icon("agent"), "MCP", "Connect coding agents")}<div class="start"><h4>${G.rocket}Get started<span>1 of 6</span></h4><div class="meter best"><i style="--value:16.7%"></i></div><ol>${steps.map((label, i) => `<li class="${i === 1 ? "is-done" : i ? "" : "is-now"}"><b>${i === 1 ? icon("check") : i + 1}</b>${label}${i ? "" : icon("arrow-right")}</li>`).join("")}</ol></div></div>
<div class="work"><div class="crumb">${icon("flask")}<span>Run</span><span class="chev">${G.chevron.replace("<svg", '<svg width="14" height="14"')}</span><b>Experiments</b><span class="led-text">API<i class="dot"></i></span></div><div class="page"><div class="page-head"><span class="tile">${icon("flask", 20)}</span><div><h3>Experiments</h3><p>Run several configurations on one test set and compare their answers, speed and cost.</p></div></div><dl class="tiles">${[
		["flask", "Experiments"],
		["refresh", "In progress"],
		["check", "Completed"],
	]
		.map(([name, label]) => `<div><dt>${icon(name)}${label}</dt><dd>0</dd></div>`)
		.join(
			"",
		)}</dl><div class="void"><span class="tile">${icon("flask")}</span><h4>No experiments yet</h4><p>An experiment runs several configurations on one test set and compares their answers.</p></div></div></div></div></div>
</div></div>${foot()}</div>`;
};

export const mount = (k) => {
	setCopy(k);
	const tabs = k.$$(".rs-tab");
	const views = k.$$(".view");
	const rail = k.$(".rail");
	const show = (index) => {
		tabs.forEach((tab, i) => {
			tab.setAttribute("aria-selected", String(i === index));
			tab.tabIndex = i === index ? 0 : -1;
		});
		views.forEach((view, i) => view.classList.toggle("on", i === index));
		// The rail rests on Get started, with a whole group at its top edge.
		if (index === 2) rail.scrollTop = k.$$("h4", rail)[2].offsetTop - rail.offsetTop - 14;
	};
	tabs.forEach((tab, i) => k.on(tab, "click", () => show(i)));
	setTabKeys(k, tabs, show);
	k.on(k.$(".setup-link"), "click", () => show(1));
	k.on(k.$(".create"), "click", () => show(2));
	show(0);
};
