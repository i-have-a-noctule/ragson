/** Every point is a chunk. Close subjects sit together, so you see what an embedding model does. */
import * as DATA from "../../data/sample";
import { clamp, icon, lerp, logo, range, sampleChip, seeded, stageHead } from "../kit";

const HEAD = stageHead("02", "Chunk and index");
const TITLE = "Index it six ways, in the store you already run.";
const BODY =
	"Pick a chunker, an embedding model and a store. Embed with a provider you already pay, or with a local model and no key. One index can live in two stores, so the store is a contender too.";
const DOCKER = "Docker starts Qdrant, Memgraph and PostgreSQL locally. Point a connection at your cloud instance when you are ready.";
const STORES = DATA.STORES;
const ROLES = ["Vector", "Graph", "BM25"];
const PROVIDERS = DATA.EMBEDDING_PROVIDERS;
/** Every model of the picker, with the number of its provider. */
const MODELS = PROVIDERS.flatMap((provider, p) => provider.models.map((id) => ({ id, provider: p })));
/* The sample passage, in sentences. A heading starts a section; topic marks what a sentence is about. */
const PASSAGE = [
	{ text: "# Lisbon travel, Q3", heading: true, topic: 0 },
	{ text: "The Lisbon office spent its travel budget on client visits and two conferences.", topic: 0 },
	{ text: "Each trip has an expense report with its receipts.", topic: 0 },
	{ text: "# Approvals", heading: true, topic: 1 },
	{ text: "The regional finance lead approves each expense report.", topic: 1 },
	{ text: "A trip with no report waits until the next review.", topic: 1 },
	{ text: "Vendors send their invoices to the finance team.", topic: 2 },
	{ text: "A vendor is paid once for each invoice.", topic: 2 },
];
/** The passage as words, each with its sentence. */
const WORDS = PASSAGE.flatMap((part, sentence) =>
	part.text.split(" ").map((word, i, all) => ({ word, sentence, first: i === 0, last: i === all.length - 1, ...part })),
);
/** Each chunker returns the word numbers where a new chunk starts. */
const starts = (test) => WORDS.flatMap((word, i) => (i > 0 && test(word, i) ? [i] : []));
const CHUNKERS = [
	{ name: "Whole document", how: "Keeps the document in one chunk.", cut: () => [] },
	{ name: "Fixed size", how: "Cuts at every so many words, even inside a sentence.", sized: true, cut: (size) => starts((_, i) => i % size === 0) },
	{
		name: "Recursive",
		how: "Fills a chunk up to the size, but cuts at a heading or a sentence.",
		sized: true,
		cut: (size) => {
			let from = 0;
			return starts((word, i) => {
				if (!word.first) return false;
				const length = WORDS.filter((other) => other.sentence === word.sentence).length;
				if (!word.heading && i - from + length <= size) return false;
				if (WORDS[i - 1].heading) return false;
				from = i;
				return true;
			});
		},
	},
	{ name: "Sentence", how: "Makes one chunk of each sentence.", cut: () => starts((word) => word.first) },
	{ name: "Markdown headings", how: "Starts a chunk at each heading.", cut: () => starts((word) => word.first && word.heading) },
	{ name: "Semantic", how: "Cuts where the subject of the text changes.", cut: () => starts((word, i) => word.first && word.topic !== WORDS[i - 1].topic) },
];
const NAMES = CHUNKERS.map((chunker) => chunker.name);
const stacked = `<header class="rs-head is-stacked"><div>${HEAD}<h3 class="h2">${TITLE}</h3></div><p class="body">${BODY}</p></header>`;
/* The facts of the section as one quiet spec sheet. An option leaves out the rows its scene already shows. */
const items = (list) => `<ul>${list.map(([key, label]) => `<li>${logo(key)}<span>${label}</span></li>`).join("")}</ul>`;
const facts = (...rows) => {
	const all = {
		chunkers: ["Chunkers", `<p>${NAMES.join(", ")}</p>`],
		...Object.fromEntries(
			ROLES.map((role) => [role, [`${role} stores`, items(STORES.filter((store) => store.role === role).map((store) => [store.key, store.label]))]]),
		),
		local: [
			"On your machine",
			`<p>11 embedding models run locally, beside the hosted ones: ${DATA.EMBEDDING_PROVIDER_COUNT} connection types serve embeddings. ${DOCKER}</p>`,
		],
	};
	return `<dl class="facts">${rows.map((row) => `<div><dt>${all[row][0]}</dt><dd>${all[row][1]}</dd></div>`).join("")}</dl>`;
};
const choice = (kind, i, label) => `<button class="rs-tab" type="button" data-${kind}="${i}" aria-pressed="${!i}">${label}</button>`;
const modelsOf = (p) =>
	MODELS.map((model, i) => (model.provider === p ? choice("model", i, `<span class="mono">${model.id}</span>${icon("check")}`) : "")).join("");
const picker = `<div class="pick"><h3 class="rs-label">Embedding model</h3>
<div class="providers" role="group" aria-label="Embedding providers">${PROVIDERS.map((provider, p) => choice("provider", p, logo(provider.logo) + provider.label)).join("")}</div>
<div class="models" role="group" aria-label="Embedding models" data-models>${modelsOf(0)}</div>
<p class="rs-caption" data-note>${PROVIDERS[0].note}</p></div>`;

export const markup = () => `
<div class="space"><canvas tabindex="0" role="img" aria-label="Sample chunks as points in a space. Chunks about one subject sit close together. Arrow keys turn it."></canvas>
<div class="wrap lay"><div class="side">${stacked}
${picker}
<p class="rs-caption tip"><span data-tip></span>${sampleChip}</p></div></div></div>
<div class="wrap low">${facts("chunkers", "Vector", "Graph", "BM25", "local")}</div>`;

export const mount = (k) => {
	const topics = ["Travel", "Approvals", "Invoices", "People", "Legal", "Engineering"];
	const random = seeded(11);
	const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(6.2832 * random());
	// Each model puts the subjects at other places of a sphere, but never on top of each other.
	const centres = MODELS.map((_, m) =>
		topics.map((_, t) => {
			const slot = (t * (m % 2 ? 5 : 1) + m) % 6;
			const y = 1 - ((slot + 0.5) / 6) * 2;
			const a = slot * 2.4 + m * 1.1;
			const r = Math.sqrt(1 - y * y);
			return [Math.cos(a) * r, y * 0.82, Math.sin(a) * r];
		}),
	);
	// A subject is a few small groups of chunks around one centre.
	const groups = topics.map(() => range(5).map(() => [gauss() * 0.17, gauss() * 0.17, gauss() * 0.17]));
	const points = range(4200).map((i) => {
		const topic = i % 6;
		const group = groups[topic][Math.floor(random() * 5)];
		const spread = random() < 0.1 ? 0.2 : 0.1;
		const off = group.map((v) => v + gauss() * spread);
		return { topic, off, at: centres[0][topic].map((v, n) => v + off[n]), size: 0.75 + random() * 0.8, x: 0, y: 0, near: 1 };
	});
	let model = 0;
	let yaw = 0.5;
	let pitch = 0.22;
	let turn = { yaw: 0, pitch: 0 };
	let drag = null;
	let mouse = null;
	let focus = points[0];
	let close = [];
	const home = (p, n) => centres[model][p.topic][n] + p.off[n];
	const tip = k.$("[data-tip]");
	const look = (point) => {
		focus = point;
		const here = [0, 1, 2].map((n) => home(point, n));
		close = points
			.filter((p) => p !== point)
			.map((p) => ({ p, d: (home(p, 0) - here[0]) ** 2 + (home(p, 1) - here[1]) ** 2 + (home(p, 2) - here[2]) ** 2 }))
			.sort((a, b) => a.d - b.d)
			.slice(0, 5)
			.map((item) => item.p);
		tip.textContent = `${topics[point.topic]}: one chunk and its 5 nearest`;
	};
	/** A point near the edge of a subject that faces the reader: its lines have some length, and its neighbours are real ones. */
	const front = (topic) =>
		points.filter((p) => p.topic === topic && Math.hypot(...p.off) > 0.26 && Math.hypot(...p.off) < 0.4).sort((a, b) => b.near - a.near)[0] ?? points[topic];
	const press = (kind, index) => {
		for (const button of k.$$(`[data-${kind}]`)) button.setAttribute("aria-pressed", String(Number(button.dataset[kind]) === index));
	};
	/** Embeds the sample chunks with another model, so every point moves to its new place. */
	const embed = (index) => {
		const { provider } = MODELS[index];
		if (provider !== MODELS[model].provider) {
			k.$("[data-models]").innerHTML = modelsOf(provider);
			k.$("[data-note]").textContent = PROVIDERS[provider].note;
			press("provider", provider);
		}
		model = index;
		press("model", index);
		look(focus);
	};
	const firstOf = (provider) => MODELS.findIndex((item) => item.provider === provider);
	// Shows each provider once, then rests on the first. The first choice of the reader ends it.
	let left = PROVIDERS.length;
	const stop = k.every(4500, () => {
		embed(firstOf((MODELS[model].provider + 1) % PROVIDERS.length));
		left -= 1;
		if (!left) stop();
	});
	k.on(k.$(".pick"), "click", (event) => {
		const button = event.target.closest("button");
		if (!button) return;
		stop();
		embed(button.dataset.model ? Number(button.dataset.model) : firstOf(Number(button.dataset.provider)));
	});
	let shown = 1;
	look(front(2));
	k.every(4200, () => !mouse && look(front((shown = (shown + 1) % 6))));
	const canvas = k.$("canvas");
	const side = k.$(".side");
	k.canvas(canvas, (c, w, h, time, delta) => {
		if (!drag) yaw += 0.045 * delta;
		yaw += turn.yaw * 0.1;
		pitch = clamp(pitch + turn.pitch * 0.1, -0.8, 0.8);
		turn = { yaw: turn.yaw * 0.9, pitch: turn.pitch * 0.9 };
		const wide = innerWidth > 1000;
		const cx = w * (wide ? 0.7 : 0.5);
		const cy = h * (wide ? 0.52 : 0.5);
		const scale = wide ? Math.min(w * 0.19, h * 0.35) : Math.min(w, h) * 0.33;
		c.clearRect(0, 0, w, h);
		// On a wide screen the text stands left of the space, so a point that drifts over it fades out.
		const edge = wide ? side.getBoundingClientRect().right - canvas.getBoundingClientRect().left : -1e4;
		const [sy, oy, sp, op] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
		const project = (x, y, z) => {
			const x1 = x * oy + z * sy;
			const z1 = z * oy - x * sy;
			const z2 = z1 * op + y * sp;
			const near = 3.6 / (3.6 + z2);
			return [cx + x1 * scale * near, cy + (y * op - z1 * sp) * scale * near, near];
		};
		// Three fine circles give the space its shape.
		c.lineWidth = 1;
		c.strokeStyle = "rgb(255 255 255/.07)";
		for (const axis of range(3)) {
			c.beginPath();
			for (let i = 0; i <= 72; i += 1) {
				const a = (i / 72) * 6.2832;
				const [u, v] = [Math.cos(a) * 1.3, Math.sin(a) * 1.3];
				const [x, y] = project(
					...[
						[u, 0, v],
						[u, v, 0],
						[0, u, v],
					][axis],
				);
				i ? c.lineTo(x, y) : c.moveTo(x, y);
			}
			c.stroke();
		}
		const settle = k.reduced ? 1 : 1 - 0.02 ** delta;
		for (const p of points) {
			for (const n of [0, 1, 2]) p.at[n] = lerp(p.at[n], home(p, n), settle * 0.55 || (k.reduced ? 1 : 0));
			[p.x, p.y, p.near] = project(p.at[0], p.at[1], p.at[2]);
		}
		if (mouse && !drag) {
			let best = null;
			let far = 26 ** 2;
			for (const p of points) {
				const d = (p.x - mouse.x) ** 2 + (p.y - mouse.y) ** 2;
				if (d < far) [far, best] = [d, p];
			}
			if (best && best !== focus) look(best);
		}
		for (const pass of [0, 1]) {
			c.fillStyle = pass ? "#b6abff" : "#cfcfd3";
			for (const p of points) {
				if ((p.topic === focus.topic) !== Boolean(pass)) continue;
				const clear = clamp((p.x - edge) / 80);
				if (!clear) continue;
				c.globalAlpha = clamp((p.near - 0.66) * (pass ? 2.2 : 1.5), 0.14, 1) * clear;
				const size = p.size * p.near * 1.25;
				c.fillRect(p.x - size / 2, p.y - size / 2, size, size);
			}
		}
		c.globalAlpha = 1;
		c.strokeStyle = "#00cbaa";
		for (const p of close) {
			c.beginPath();
			c.moveTo(focus.x, focus.y);
			c.lineTo(p.x, p.y);
			c.stroke();
		}
		c.fillStyle = "#fff";
		for (const p of [focus, ...close]) {
			c.beginPath();
			c.arc(p.x, p.y, p === focus ? 4 : 2.5, 0, 7);
			c.fill();
		}
		c.font = '500 13px "Inter",sans-serif';
		c.textAlign = "center";
		c.lineJoin = "round";
		c.lineWidth = 6;
		c.strokeStyle = "rgb(0 0 0/.82)";
		// The current subject is named first; a name that would touch another one waits.
		const named = [];
		for (const t of [focus.topic, ...range(6).filter((n) => n !== focus.topic)]) {
			const topic = topics[t];
			const [x, y, near] = project(...[0, 1, 2].map((n) => points.slice(0, 600).reduce((sum, p) => (p.topic === t ? sum + p.at[n] : sum), 0) / 100));
			const top = y - scale * 0.42 * near;
			if (named.some((other) => Math.abs(other[0] - x) < 84 && Math.abs(other[1] - top) < 20)) continue;
			named.push([x, top]);
			c.strokeText(topic, x, top);
			c.fillStyle = t === focus.topic ? "#fff" : "#a1a1aa";
			c.fillText(topic, x, top);
		}
	});
	const local = (event) => {
		const box = canvas.getBoundingClientRect();
		return { x: event.clientX - box.left, y: event.clientY - box.top };
	};
	k.on(canvas, "pointerdown", (event) => {
		drag = local(event);
		canvas.setPointerCapture(event.pointerId);
	});
	k.on(canvas, "pointermove", (event) => {
		mouse = local(event);
		if (!drag) return;
		turn = { yaw: (mouse.x - drag.x) * 0.012 + turn.yaw * 0.4, pitch: (mouse.y - drag.y) * 0.008 + turn.pitch * 0.4 };
		drag = mouse;
	});
	for (const type of ["pointerup", "pointercancel"]) k.on(canvas, type, () => (drag = null));
	k.on(canvas, "pointerleave", () => (mouse = null));
	k.on(canvas, "keydown", (event) => {
		const move = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[event.key];
		if (!move) return;
		event.preventDefault();
		turn = { yaw: move[0], pitch: move[1] };
	});
};
