/** Six parts, two places. A local part lights up inside the machine; a hosted one sends its text over the edge to the cloud. */
import { ALWAYS_HERE, FLOW_PARTS, WAYS } from "../../data/data-flow";
import { clamp, ease, icon, img, lerp, logo, stageHead } from "../kit";

const TITLE = "Run your models locally,<br>or bring your API keys.";
const BODY = "Ragson itself always runs on your machine. For the models, use Ollama, downloaded models, any OpenAI-compatible server or a hosted API. You can even compare local and hosted in one experiment.";
const SIDES = ["local", "hosted"];

const markOf = (place) => (place.logo ? logo(place.logo) : icon("server"));
const sideOf = (part, hosted) => (hosted.has(part.id) ? "hosted" : "local");
/** No hosted part is the local way, every hosted model is the hosted way, and all the rest is a mix. */
const wayOf = (hosted) => {
	const [local, mix, allHosted] = WAYS;
	if (!hosted.size) return local;
	return allHosted.hosted.every((id) => hosted.has(id)) ? allHosted : mix;
};
const lineHtml = (part, side) => (side === "local" ? `${markOf(part.local)}${part.local.line}` : part.hosted.line);
const thereHtml = (hosted) =>
	FLOW_PARTS.filter((part) => hosted.has(part.id))
		.map(({ hosted: place }) => `<li>${markOf(place)}<span>${place.label}</span></li>`)
		.join("") || '<li class="none">Nothing sent</li>';

const START = new Set(WAYS[0].hosted);
const ways = `<div class="ways" role="group" aria-label="Where your models run">${WAYS.map((way) => `<button type="button" class="way" data-way="${way.id}" aria-pressed="${wayOf(START) === way}">${icon(way.icon, 20)}<span><b>${way.label}</b>${way.text}</span></button>`).join("")}</div>`;
const partHtml = (part) => {
	const side = sideOf(part, START);
	return `<fieldset class="part-choice" data-part="${part.id}"><legend>${icon(part.icon)}${part.name}${part.kind ? `<small>${part.kind}</small>` : ""}</legend><div class="pair">${SIDES.map((key) => `<label><input type="radio" name="runs-${part.id}" value="${key}"${key === side ? " checked" : ""}><span>${markOf(part[key])}<span>${part[key].label}<small>${key === "local" ? "Local" : "Hosted"}</small></span></span></label>`).join("")}</div><p data-note>${part[side].note}</p></fieldset>`;
};

export const markup = () => `
<div class="wrap top"><header class="rs-head"><div>${stageHead("", "Your models", "local or hosted")}<h2 class="h2" id="data-title">${TITLE}</h2></div><p class="body">${BODY}</p></header></div>
<div class="set"><div class="scene">
	<img class="photo" src="${img("machine-cloud")}" alt="" loading="lazy" decoding="async"><i class="night" aria-hidden="true"></i>
	<canvas aria-hidden="true"></canvas>
	<p class="edge" aria-hidden="true"><span>Edge of your machine</span></p>
	<div class="tags" aria-hidden="true">${FLOW_PARTS.map((part) => `<span class="tag on" data-tag="${part.id}">${lineHtml(part, sideOf(part, START))}</span>`).join("")}</div>
	<p class="ends" aria-hidden="true"><span>Your machine</span><span>Hosted services</span></p>
	<div class="side here"><h3 class="rs-caption">Always here</h3><ul>${ALWAYS_HERE.map((item) => `<li>${icon(item.icon)}<span>${item.label}</span></li>`).join("")}</ul></div>
	<div class="side there"><h3 class="rs-caption">Hosted services</h3><ul data-there>${thereHtml(START)}</ul></div>
</div></div>
<div class="wrap low">${ways}<div class="choices">${FLOW_PARTS.map(partHtml).join("")}</div></div>`;

export const mount = (k) => {
	const hosted = new Set(START);
	const parts = FLOW_PARTS.map((part) => ({ ...part, tag: k.$(`[data-tag="${part.id}"]`), box: k.$(`[data-part="${part.id}"]`), side: sideOf(part, hosted), light: 0 }));
	const wayButtons = k.$$("[data-way]");
	let shown = k.reduced;

	const paint = () => {
		const way = wayOf(hosted);
		for (const button of wayButtons) button.setAttribute("aria-pressed", String(button.dataset.way === way.id));
		for (const part of parts) {
			const side = sideOf(part, hosted);
			k.$(`[value="${side}"]`, part.box).checked = true;
			k.$("[data-note]", part.box).textContent = part[side].note;
			part.tag.classList.toggle("on", shown);
			if (side === part.side) continue;
			part.side = side;
			part.light = 0;
			part.tag.innerHTML = lineHtml(part, side);
		}
		k.$("[data-there]").innerHTML = thereHtml(hosted);
		k.root.classList.toggle("is-dark", hosted.size === 0);
		if (k.reduced) k.redraw?.();
	};
	for (const button of wayButtons)
		k.on(button, "click", () => {
			hosted.clear();
			for (const id of WAYS.find((way) => way.id === button.dataset.way).hosted) hosted.add(id);
			paint();
		});
	for (const part of parts)
		k.on(part.box, "change", (event) => {
			if (event.target.value === "hosted") hosted.add(part.id);
			else hosted.delete(part.id);
			paint();
		});
	// The lines light when the reader arrives.
	if (!shown) for (const part of parts) part.tag.classList.remove("on");
	k.visible(k.$(".scene"), () => {
		shown = true;
		paint();
	}, 0.35);

	k.canvas(k.$("canvas"), (c, w, h, time, delta) => {
		c.clearRect(0, 0, w, h);
		c.globalCompositeOperation = "lighter";
		c.lineCap = "round";
		const x0 = w * 0.3585;
		const edge = w * 0.578;
		const x1 = w * 0.668;
		parts.forEach((part, i) => {
			const local = part.side === "local";
			part.light = k.reduced ? 1 : shown ? clamp(part.light + delta / (local ? 0.6 : 0.9)) : 0;
			if (!part.light) return;
			const y0 = h * lerp(0.232, 0.56, i / 5);
			const y1 = h * lerp(0.395, 0.475, i / 5);
			const end = local ? edge - w * 0.018 : x1;
			const path = new Path2D();
			path.moveTo(x0, y0);
			if (local) path.lineTo(end, y0);
			else {
				path.lineTo(edge, y0);
				path.bezierCurveTo(lerp(edge, x1, 0.45), y0, lerp(edge, x1, 0.55), y1, x1, y1);
			}
			c.save();
			c.beginPath();
			c.rect(0, 0, lerp(x0, end + 4, ease.inOut(part.light)), h);
			c.clip();
			let color = "#b6abff";
			if (!local) {
				color = c.createLinearGradient(x0, 0, x1, 0);
				color.addColorStop(0, "#00cbaa");
				color.addColorStop(0.62, "#5fe6cf");
				color.addColorStop(1, "#b6abff");
			}
			c.strokeStyle = color;
			for (const [size, glow] of [[9, 0.06], [4, 0.15], [1.4, 0.9]]) {
				c.globalAlpha = glow;
				c.lineWidth = size;
				c.stroke(path);
			}
			// Hosted: the text leaves, one packet after the other. Local: it goes to the model and comes back.
			if (!k.reduced && part.light === 1) {
				const length = local ? end - x0 : x1 - x0 + Math.abs(y1 - y0) * 0.5;
				const turn = (time * (local ? 0.3 : 0.24) + i * 0.37) % 1;
				const at = local ? 1 - Math.abs(turn * 2 - 1) : turn;
				c.setLineDash([18, length + 40]);
				c.lineDashOffset = -at * (length - (local ? 18 : -18)) + (local ? 0 : 18);
				c.strokeStyle = local ? "#fff" : "#eafffb";
				c.globalAlpha = 0.95;
				c.lineWidth = 2.4;
				c.stroke(path);
				c.setLineDash([]);
			}
			c.restore();
			c.globalAlpha = 1;
			c.fillStyle = local ? "#b6abff" : "#5fe6cf";
			for (const x of local && part.light === 1 ? [x0, end] : [x0]) {
				c.beginPath();
				c.arc(x, y0, x === end ? 4 : 2.6, 0, 7);
				c.fill();
			}
		});
		c.globalAlpha = 1;
		c.globalCompositeOperation = "source-over";
	});
	paint();
};
