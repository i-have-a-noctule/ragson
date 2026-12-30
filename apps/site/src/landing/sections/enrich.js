/** The question enters the glass as one beam and leaves as the exact searches the techniques that are on send to retrieval. */
import * as DATA from "../../data/sample";
import { clamp, ease, icon, img, lerp, logo, stageHead } from "../kit";

const HEAD = stageHead("03", "Query enrichment");
const TITLE = "Turn a technique on. See if it earns its call.";
const BODY =
	"Routing to root folders, rewriting, decomposition, expansion and hypothetical answer change only what retrieval searches. The answer and the judge keep the original question, so the comparison stays honest.";
const QUESTION = DATA.ENRICHMENT_QUESTION;
const LIST = DATA.ENRICHMENT;
const MODEL_LOGO = { decision: "jev", enrichment: "gemini" };
const outputOf = (id) => LIST.find((technique) => technique.id === id).output;
const FOLDERS = outputOf("routing").folders;
const TERMS = outputOf("expansion").terms;
const DRAFT = outputOf("hypothetical_answer").draft;
/** The draft has one sentence for each part of the question. */
const DRAFTS = DRAFT.match(/[^.]+\./g).map((sentence) => sentence.trim());

/** What the server searches with these techniques on: each one reads the plan of the one before. */
const planOf = (on) => {
	const split = on.has("decomposition");
	const queries = split ? outputOf("decomposition").searches : on.has("rewriting") ? outputOf("rewriting").searches : [QUESTION];
	const drafts = !on.has("hypothetical_answer") ? [] : split ? DRAFTS : [DRAFT];
	return { queries, drafts, folder: on.has("routing") ? FOLDERS.find((folder) => folder.kept).path : null, terms: on.has("expansion") ? TERMS : [] };
};

/** The plan as the lines beside the rays: { text, off, kind }. Routing or expansion alone shows its whole output. */
const linesOf = (on) => {
	const { queries, drafts, folder, terms } = planOf(on);
	if (on.size === 1 && folder) return FOLDERS.map((item) => ({ text: item.path, off: !item.kept, kind: "folder" }));
	if (on.size === 1 && terms.length) return terms.map((text) => ({ text, kind: "term" }));
	return [
		...drafts.map((text) => ({ text, kind: "draft" })),
		...queries.map((text) => ({ text, kind: "search" })),
		...(terms.length ? [{ text: `${terms.length} related terms in each search`, kind: "term" }] : []),
		...(folder ? [{ text: folder, kind: "folder" }] : []),
	];
};
const LINE_ICON = { search: "search", term: "plus", draft: "answer" };
const lineHtml = (line, i) =>
	`<li class="${line.kind}${line.off ? " off" : ""}" style="--i:${i}">${icon(line.kind === "folder" ? (line.off ? "x" : "check") : LINE_ICON[line.kind])}<span>${line.text}</span></li>`;

const resultOf = (on) => {
	if (!on.size) return "The question, as you wrote it";
	const { queries, drafts, folder, terms } = planOf(on);
	const count = queries.length + drafts.length;
	return `${count} ${count === 1 ? "search" : "searches"}${folder ? `, only inside ${folder}` : ""}${terms.length ? `, with ${terms.length} related terms` : ""}`;
};
/** One call for each technique that is on, by the model that takes it. */
const callsOf = (on) => {
	const rows = Object.entries(DATA.ENRICHMENT_MODELS)
		.map(([key, model]) => ({ key, model, count: LIST.filter((technique) => technique.model === key && on.has(technique.id)).length }))
		.filter(({ count }) => count);
	if (!rows.length) return "None";
	return rows.map(({ key, model, count }) => `<span class="model"><span class="mono">${count}</span>${logo(MODEL_LOGO[key])}${model.name}</span>`).join("");
};
const detailOf = (id) => LIST.find((technique) => technique.id === id).detail;

const FIRST = new Set(["decomposition"]);
/** The switches that the ghost pointer turns, again and again, until the reader takes over. It ends where it began. */
const TOUR = ["routing", "expansion", "hypothetical_answer", "hypothetical_answer", "expansion", "routing"];
const ghost =
	'<span class="ghost" aria-hidden="true"><i class="ring"></i><svg viewBox="0 0 20 20"><path d="M3 2.2 17 8.6l-6 2.1-2.4 6z"/></svg><b>Try me</b></span>';

const switches = `<div class="switches" role="group" aria-label="Query enrichment techniques">${LIST.map((technique) => `<button type="button" class="technique" role="switch" data-technique="${technique.id}" aria-checked="${FIRST.has(technique.id)}">${icon(technique.icon)}<span>${technique.label}</span><i class="track"></i></button>`).join("")}${ghost}</div>`;
const facts = `<dl class="facts"><div><dt>Retrieval gets</dt><dd data-result>${resultOf(FIRST)}</dd></div><div><dt>The answer and the judge get</dt><dd>The original question</dd></div><div><dt>Extra calls for each question</dt><dd data-calls>${callsOf(FIRST)}</dd></div></dl>`;

export const markup = () => `
<div class="set"><div class="scene">
	<div class="photo" aria-hidden="true"><img src="${img("prism")}" alt="" loading="lazy" decoding="async"><i class="veil"></i></div>
	<canvas aria-hidden="true"></canvas>
	<div class="ask"><span class="rs-caption">The question</span><p>${QUESTION}</p></div>
	<div class="outs"><span class="rs-caption">What retrieval searches</span><ul class="lines" data-outs>${linesOf(FIRST).map(lineHtml).join("")}</ul></div>
</div><div class="wrap over">${HEAD}<h3 class="h2">${TITLE}</h3></div></div>
<div class="wrap low"><div class="pickbar">${switches}<p data-detail>${detailOf("decomposition")}</p></div><div class="two"><p class="body">${BODY}</p>${facts}</div></div>`;

export const mount = (k) => {
	const canvas = k.$("canvas");
	const photo = k.$(".photo");
	const outs = k.$("[data-outs]");
	const buttons = k.$$("[data-technique]");
	const on = new Set(FIRST);
	let burst = 9;
	let rays = [];

	const flip = (id) => {
		if (on.has(id)) on.delete(id);
		else on.add(id);
		for (const button of buttons) button.setAttribute("aria-checked", String(on.has(button.dataset.technique)));
		k.$("[data-result]").textContent = resultOf(on);
		k.$("[data-calls]").innerHTML = callsOf(on);
		k.$("[data-detail]").textContent = on.size
			? detailOf(on.has(id) ? id : [...on].at(-1))
			: "Every technique is off, so retrieval searches the question itself.";
		outs.innerHTML = linesOf(on).map(lineHtml).join("");
		burst = 0;
		if (k.reduced) k.redraw();
	};
	/* The ghost pointer shows that the switches work: it moves to one, presses it and goes on to the next. */
	const pointer = k.$(".ghost");
	const point = (id) => {
		const track = k.$(`[data-technique="${id}"] .track`);
		const [to, from] = [track.getBoundingClientRect(), pointer.parentElement.getBoundingClientRect()];
		pointer.style.transform = `translate(${to.left - from.left + to.width * 0.55}px, ${to.top - from.top + to.height * 0.55}px)`;
	};
	let turn = 0;
	let beat = 0;
	point(TOUR[0]);
	const stop = k.every(1400, () => {
		beat += 1;
		if (beat % 2) {
			point(TOUR[turn]);
			pointer.classList.remove("press");
			return;
		}
		pointer.classList.add("press");
		flip(TOUR[turn]);
		turn = (turn + 1) % TOUR.length;
	});
	/** The reader is here: the ghost leaves for good, and from now on a change is announced. */
	const handOver = () => {
		stop();
		pointer.classList.add("gone");
		k.$("[data-detail]").setAttribute("aria-live", "polite");
	};
	const group = k.$(".switches");
	k.on(group, "pointerover", handOver, { once: true });
	k.on(group, "focusin", handOver, { once: true });
	for (const button of buttons) k.on(button, "click", () => flip(button.dataset.technique));

	k.canvas(canvas, (c, w, h, time, delta) => {
		// The canvas and the render share one frame; on a phone the render moves, so the canvas follows it.
		if (canvas.offsetTop !== photo.offsetTop) canvas.style.top = `${photo.offsetTop}px`;
		const frame = canvas.getBoundingClientRect();
		burst += delta;
		const y = h * 0.4175;
		const inX = w * 0.462;
		const outX = w * 0.553;
		const outY = h * 0.4235;
		const wide = innerWidth > 900;
		const rows = [...outs.children].map((row) => {
			const r = row.getBoundingClientRect();
			return { x: outs.getBoundingClientRect().left - frame.left - 14, y: r.top - frame.top + r.height / 2, off: row.classList.contains("off") };
		});
		const goal = rows.map((row, i) => (wide ? row : { x: w, y: h * (0.4 + (i - (rows.length - 1) / 2) * 0.075), off: row.off }));
		rays = goal.map((to, i) => {
			const from = rays[i] ?? { y: outY };
			return { x: to.x, y: lerp(from.y, to.y, k.reduced ? 1 : 0.1), off: to.off };
		});
		c.clearRect(0, 0, w, h);
		c.globalCompositeOperation = "lighter";
		const beam = (x0, y0, x1, y1, color, width, alpha) => {
			for (const [size, glow] of [
				[width * 5, 0.07],
				[width * 2.4, 0.16],
				[width, 0.95],
			]) {
				c.globalAlpha = alpha * glow;
				c.strokeStyle = color;
				c.lineWidth = size;
				c.beginPath();
				c.moveTo(x0, y0);
				c.lineTo(x1, y1);
				c.stroke();
			}
		};
		const fade = c.createLinearGradient(0, 0, inX, 0);
		fade.addColorStop(0, "transparent");
		fade.addColorStop(0.3, "#00cbaa");
		fade.addColorStop(1, "#5fe6cf");
		beam(0, y, inX, y, fade, 1.6, 0.9);
		// Inside the glass the light opens towards the far face.
		const inside = c.createLinearGradient(inX, 0, outX, 0);
		inside.addColorStop(0, "rgb(0 203 170/.5)");
		inside.addColorStop(1, "rgb(182 171 255/.6)");
		c.globalAlpha = 0.55;
		c.fillStyle = inside;
		c.beginPath();
		c.moveTo(inX, y - 1);
		c.lineTo(outX, outY - 5 - rays.length);
		c.lineTo(outX + 4, outY + 5 + rays.length);
		c.lineTo(inX, y + 1);
		c.fill();
		const reach = k.reduced ? 1 : ease.out(clamp(burst / 0.9));
		rays.forEach((ray, i) => {
			const y0 = outY + (i - (rays.length - 1) / 2) * 3;
			const x = lerp(outX, ray.x, reach);
			const yy = lerp(y0, ray.y, reach);
			if (ray.off) {
				c.setLineDash([2, 6]);
				beam(outX, y0, x, yy, "#8d8d96", 1, 0.55);
				c.setLineDash([]);
			} else beam(outX, y0, x, yy, "#b6abff", 1.6, 1);
		});
		// One soft pulse from the question to the searches, every few seconds.
		const t = (time % 5.2) / 2.6;
		const head = ease.inOut(clamp(t)) * 1.3;
		if (!k.reduced && head < 1) {
			const x = head * inX;
			const tail = c.createLinearGradient(x - w * 0.12, 0, x, 0);
			tail.addColorStop(0, "transparent");
			tail.addColorStop(1, "#dffff9");
			c.globalAlpha = Math.sin(Math.PI * t) * 0.8;
			c.strokeStyle = tail;
			c.lineWidth = 2;
			c.beginPath();
			c.moveTo(Math.max(0, x - w * 0.12), y);
			c.lineTo(x, y);
			c.stroke();
		}
		c.globalAlpha = 1;
		c.globalCompositeOperation = "source-over";
	});
};
