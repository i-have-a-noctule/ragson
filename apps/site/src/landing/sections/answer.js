/** Six roles in the middle, every provider at the sides. Drag a cable to choose the default of each role. */
import * as DATA from "../../data/sample";
import { icon, lerp, logo, stageHead } from "../kit";

const { PROVIDERS, PROVIDER_VENDORS } = DATA;
/** The six roles of the section. `needs` is the capability a provider must have for the role; `start` and `model` are the sample defaults. */
const ROLES = [
	{ label: "LLM", icon: "answer", needs: "L", start: "Anthropic", model: "Claude Haiku 5.5" },
	{ label: "Embedding", icon: "chunks", needs: "E", start: "OpenAI", model: "text-embedding-3-small" },
	{ label: "Rerank", icon: "rank", needs: "R", start: "Local", model: "BGE reranker v2 M3" },
	{ label: "Judge", icon: "scale", needs: "D", start: "Jev", model: "Jev" },
	{ label: "Enrichment LLM", icon: "sparkles", needs: "L", start: "Google AI Studio", model: "Gemini 3 Flash" },
	{ label: "Evidence judge LLM", icon: "shield", needs: "L", start: "OpenAI", model: "GPT-5 mini" },
];
/** What each provider can do, from the provider catalog of the server: LLM, embedding, rerank, decision. */
const CAN = {
	OpenRouter: "LERD",
	"ChatGPT subscription": "L",
	"OpenCode Go": "LED",
	"Ollama Cloud": "LD",
	"Vercel AI Gateway": "LER",
	OpenAI: "LED",
	Anthropic: "L",
	"Google AI Studio": "LE",
	xAI: "L",
	Cerebras: "L",
	Groq: "L",
	Mistral: "LE",
	DeepSeek: "L",
	"Z.ai": "L",
	"Together AI": "LER",
	"Fireworks AI": "LER",
	Cohere: "LER",
	"Jina AI": "ER",
	"Voyage AI": "ER",
	Jev: "D",
	"Azure OpenAI": "LE",
	"Azure AI Foundry": "LERD",
	"AWS Bedrock": "LER",
	"Google Vertex AI": "LER",
	Ollama: "LE",
	"OpenAI-compatible": "LERD",
	"Anthropic-compatible": "L",
	Local: "ER",
};
const N = PROVIDERS.length;
const can = (label, role) => CAN[label].includes(role.needs);
const ableOf = (role) => PROVIDERS.filter((provider) => can(provider.label, role));
const mark = (provider) => (provider.logo ? logo(provider.logo) : icon(provider.icon));
const TITLE = "Use the providers you already pay for.";
const BODY = `Connect ${PROVIDER_VENDORS} model providers, your ChatGPT, OpenCode Go or Ollama Cloud subscription, or your own endpoint. Keys stay encrypted on your machine.`;
const ROLE_LINE = "Choose a default model for each role. A contender can override any of them, except the judge: one judge scores every contender.";
const head = (stacked = false, body = BODY) =>
	`<header class="rs-head${stacked ? " is-stacked" : ""}"><div>${stageHead("06", "Answer", "with your own keys")}<h2 class="h2">${TITLE}</h2></div><p class="body">${body}</p></header>`;
/** A short demonstration: it plays a few steps, then rests. The first touch of the reader ends it. */
const tour = (k, ms, next, times = 3) => {
	let left = times;
	const stop = k.every(ms, () => {
		if (left <= 0) return stop();
		left -= 1;
		next();
	});
	return () => {
		left = 0;
	};
};

export const markup = () => {
	const side = (from, to, name) =>
		`<div class="side ${name}" role="group" aria-label="Providers">${PROVIDERS.slice(from, to)
			.map(
				(provider) =>
					`<button type="button" data-p="${provider.label}" title="${provider.label}"><span class="name">${provider.label}</span>${mark(provider)}<i></i></button>`,
			)
			.join("")}</div>`;
	return `<div class="sec wrap">${head()}
	<div class="panel">${side(0, N / 2, "left")}
		<div class="roles" role="group" aria-label="Roles">${ROLES.map((role, i) => `<button type="button" data-r="${i}" aria-pressed="false"><i class="l"></i><span><b>${role.label}</b><small></small></span><i class="r"></i></button>`).join("")}</div>
		${side(N / 2, N, "right")}<svg aria-hidden="true"></svg>
	</div>
	<div class="foot"><p class="body body-sm tell" aria-live="polite">Click a role, then a provider. Or drag a cable from the role.</p><p class="rs-caption">${ROLE_LINE}</p></div>
</div>`;
};

export const mount = (k) => {
	const panel = k.$(".panel");
	const svg = k.$(".panel>svg");
	const roleButtons = k.$$("[data-r]");
	const sockets = k.$$("[data-p]");
	const cables = ROLES.map((role) => ({ to: role.start, end: null, hold: null }));
	svg.innerHTML = cables.map(() => "<g><path/><circle r='4'/><circle r='4'/></g>").join("");
	const groups = k.$$("g", svg);
	let spots = null;
	const measure = () => {
		const base = panel.getBoundingClientRect();
		const center = (element) => {
			const box = element.getBoundingClientRect();
			return [box.left + box.width / 2 - base.left, box.top + box.height / 2 - base.top];
		};
		spots = {
			jacks: Object.fromEntries(sockets.map((button) => [button.dataset.p, center(button.querySelector("i"))])),
			roles: roleButtons.map((button) => ({ left: center(button.querySelector(".l")), right: center(button.querySelector(".r")), middle: base.width / 2 })),
		};
	};
	const watch = new ResizeObserver(measure);
	watch.observe(panel);
	measure();
	let active = -1;
	const mode = (role) => {
		active = role;
		roleButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === role)));
		for (const button of sockets) {
			const off = role >= 0 && !can(button.dataset.p, ROLES[role]);
			button.classList.toggle("off", off);
			button.setAttribute("aria-disabled", String(off));
		}
		if (role >= 0) k.$(".tell").textContent = `${ableOf(ROLES[role]).length} providers can serve the ${ROLES[role].label} role.`;
	};
	const label = () =>
		roleButtons.forEach((button, i) => {
			button.querySelector("small").textContent = cables[i].to;
		});
	label();
	const plug = (role, name) => {
		if (!can(name, ROLES[role])) {
			k.$(".tell").textContent = `${name} has no model for the ${ROLES[role].label} role.`;
			return;
		}
		cables[role].to = name;
		groups.forEach((group, i) => group.classList.toggle("last", i === role));
		svg.append(groups[role]);
		mode(-1);
		k.$(".tell").textContent = `${ROLES[role].label} now uses ${name} by default.`;
		label();
	};
	const demo = [
		[2, "Cohere"],
		[0, "Mistral"],
		[1, "Voyage AI"],
	];
	const stop = tour(k, 2400, () => plug(...demo.shift()), demo.length);
	let drag = null;
	k.on(panel, "pointerdown", (event) => {
		stop();
		const button = event.target.closest("[data-r]");
		if (!button) return;
		drag = { role: Number(button.dataset.r), moved: false, x: event.clientX, y: event.clientY };
		button.setPointerCapture(event.pointerId);
	});
	k.on(panel, "pointermove", (event) => {
		if (!drag) return;
		if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) {
			drag.moved = true;
			mode(drag.role);
		}
		if (!drag.moved) return;
		const base = panel.getBoundingClientRect();
		cables[drag.role].hold = [event.clientX - base.left, event.clientY - base.top];
		const under = k.root.getRootNode().elementFromPoint(event.clientX, event.clientY)?.closest("[data-p]:not(.off)");
		for (const button of sockets) button.classList.toggle("aim", button === under);
		drag.name = under?.dataset.p;
	});
	const drop = () => {
		if (!drag) return;
		const { role, moved, name } = drag;
		drag = null;
		cables[role].hold = null;
		for (const button of sockets) button.classList.remove("aim");
		if (moved && name) plug(role, name);
		else if (moved) mode(-1);
		else mode(active === role ? -1 : role);
	};
	k.on(panel, "pointerup", drop);
	k.on(panel, "pointercancel", drop);
	k.on(panel, "keydown", (event) => {
		const button = event.target.closest("[data-r]");
		if (!button || (event.key !== "Enter" && event.key !== " ")) return;
		event.preventDefault();
		stop();
		mode(active === Number(button.dataset.r) ? -1 : Number(button.dataset.r));
	});
	for (const button of sockets) k.on(button, "click", () => active >= 0 && plug(active, button.dataset.p));
	k.loop((_, delta) => {
		cables.forEach((cable, i) => {
			const goal = cable.hold ?? spots.jacks[cable.to];
			const far = cable.end ? Math.hypot(goal[0] - cable.end[0], goal[1] - cable.end[1]) : 0;
			cable.end = cable.end && delta && far > 0.3 ? cable.end.map((value, n) => lerp(value, goal[n], 1 - Math.exp(-delta * (cable.hold ? 40 : 9)))) : goal;
			const [ax, ay] = cable.end;
			const [bx, by] = spots.roles[i][ax < spots.roles[i].middle ? "left" : "right"];
			const bend = (bx - ax) * 0.5;
			const [path, one, two] = groups[i].children;
			path.setAttribute("d", `M${ax} ${ay}C${ax + bend} ${ay + 6} ${bx - bend} ${by + 6} ${bx} ${by}`);
			one.setAttribute("cx", ax);
			one.setAttribute("cy", ay);
			two.setAttribute("cx", bx);
			two.setAttribute("cy", by);
		});
	});
	return () => watch.disconnect();
};
