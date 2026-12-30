/** Each part of a pipeline that runs at a service sends one beam from the machine to the cloud. Bring them all home and the line goes dark. */
import { ALWAYS_HERE, FIRST_SERVICES, FLOW_PARTS } from "../../data/data-flow";
import { clamp, ease, icon, img, lerp, logo } from "../kit";

export const TITLE = "Ragson runs on your machine.<br>You choose what leaves it.";
const BODY = "Only a part that runs at a service sends something out. Every port of Ragson opens only on <code>127.0.0.1</code>.";

const markOf = (place) => (place.logo ? logo(place.logo) : icon("server"));
const placeOf = (part, out) => (out ? part.service : part.here);
const noteOf = (part, out) => (out ? part.sends : (part.here.needs ?? "Sends nothing out"));
const homeOf = (out) => (out.size ? `${icon("shield")}<span>Keep everything here</span>` : `${icon("cloud")}<span>Use hosted models</span>`);
const summaryOf = (out) => {
	if (!out.size) return "Nothing leaves your machine. Every part runs here.";
	if (out.size === FLOW_PARTS.length) return "Every part runs at a service. Test sets, results and saved keys still stay here.";
	return `${out.size} of ${FLOW_PARTS.length} parts ${out.size === 1 ? "sends" : "send"} text out. The rest runs here.`;
};
const itemHtml = (place) => `<li>${markOf(place)}<span>${place.label}</span></li>`;
const hereHtml = (out) => FLOW_PARTS.filter((part) => !out.has(part.id)).map((part) => itemHtml(part.here)).join("");
const thereHtml = (out) => FLOW_PARTS.filter((part) => out.has(part.id)).map((part) => itemHtml(part.service)).join("") || '<li class="none">Nothing sent</li>';
const partHtml = (part, out) =>
	`<button type="button" class="part-switch" role="switch" aria-checked="${out}" aria-label="${part.name} at a service" data-part="${part.id}"><span class="part-name">${icon(part.icon)}${part.name}<small>${out ? "At a service" : "Here"}</small><i class="track"></i></span><span class="place">${markOf(placeOf(part, out))}${placeOf(part, out).label}</span><span class="sends">${noteOf(part, out)}</span></button>`;

const FIRST = new Set(FIRST_SERVICES);

export const markup = () => `
<div class="wrap top"><h2 class="h2" id="data-title">${TITLE}</h2><p class="body">${BODY}</p></div>
<div class="set"><div class="scene">
	<img class="photo" src="${img("machine-cloud")}" alt="" loading="lazy" decoding="async"><i class="night" aria-hidden="true"></i>
	<canvas aria-hidden="true"></canvas>
	<div class="tags" aria-hidden="true">${FLOW_PARTS.map((part) => `<span class="tag${FIRST.has(part.id) ? " on" : ""}" data-tag="${part.id}">${part.short}</span>`).join("")}</div>
	<p class="ends" aria-hidden="true"><span>Your machine</span><span>Services</span></p>
	<div class="side here"><h3 class="rs-caption">On your machine</h3><ul>${ALWAYS_HERE.map((item) => `<li class="always">${icon(item.icon)}<span>${item.label}</span></li>`).join("")}</ul><ul data-here>${hereHtml(FIRST)}</ul></div>
	<div class="side there"><h3 class="rs-caption">At a service</h3><ul data-there>${thereHtml(FIRST)}</ul></div>
</div></div>
<div class="wrap low"><div class="say"><p data-say>${summaryOf(FIRST)}</p><button type="button" class="btn btn-secondary" data-home>${homeOf(FIRST)}</button></div>
<div class="parts-grid" role="group" aria-label="Where each part runs">${FLOW_PARTS.map((part) => partHtml(part, FIRST.has(part.id))).join("")}</div></div>`;

export const mount = (k) => {
	const canvas = k.$("canvas");
	const out = new Set(FIRST);
	const parts = FLOW_PARTS.map((part) => ({ ...part, tag: k.$(`[data-tag="${part.id}"]`), button: k.$(`[data-part="${part.id}"]`), light: 0 }));
	const say = k.$("[data-say]");
	const home = k.$("[data-home]");
	let shown = k.reduced;

	const paint = () => {
		for (const part of parts) {
			const isOut = out.has(part.id);
			const place = placeOf(part, isOut);
			part.button.setAttribute("aria-checked", String(isOut));
			part.button.children[1].innerHTML = `${markOf(place)}${place.label}`;
			part.button.children[2].textContent = noteOf(part, isOut);
			k.$("small", part.button).textContent = isOut ? "At a service" : "Here";
			part.tag.classList.toggle("on", isOut && shown);
		}
		k.$("[data-here]").innerHTML = hereHtml(out);
		k.$("[data-there]").innerHTML = thereHtml(out);
		k.root.classList.toggle("is-dark", out.size === 0);
		say.textContent = summaryOf(out);
		home.innerHTML = homeOf(out);
		if (k.reduced) k.redraw?.();
	};
	for (const part of parts)
		k.on(part.button, "click", () => {
			if (!out.delete(part.id)) out.add(part.id);
			say.setAttribute("aria-live", "polite");
			paint();
		});
	k.on(home, "click", () => {
		const next = out.size ? [] : FIRST_SERVICES;
		out.clear();
		for (const id of next) out.add(id);
		say.setAttribute("aria-live", "polite");
		paint();
	});
	// The beams light when the reader arrives.
	if (!shown) for (const part of parts) part.tag.classList.remove("on");
	k.visible(k.$(".scene"), () => {
		shown = true;
		paint();
	}, 0.35);

	k.canvas(canvas, (c, w, h, time, delta) => {
		c.clearRect(0, 0, w, h);
		c.globalCompositeOperation = "lighter";
		c.lineCap = "round";
		const x0 = w * 0.3585;
		const x1 = w * 0.668;
		parts.forEach((part, i) => {
			const goal = shown && out.has(part.id) ? 1 : 0;
			part.light = k.reduced ? goal : clamp(part.light + (goal ? delta / 0.9 : -delta / 0.35));
			if (!part.light) return;
			const reach = goal ? ease.inOut(part.light) : 1;
			const alpha = goal ? 1 : part.light;
			const y0 = h * lerp(0.232, 0.56, i / 5);
			const y1 = h * lerp(0.395, 0.475, i / 5);
			const bend = lerp(x0, x1, 0.68);
			const path = new Path2D();
			path.moveTo(x0, y0);
			path.lineTo(bend, y0);
			path.bezierCurveTo(lerp(bend, x1, 0.45), y0, lerp(bend, x1, 0.55), y1, x1, y1);
			c.save();
			c.beginPath();
			c.rect(0, 0, lerp(x0, x1 + 4, reach), h);
			c.clip();
			const color = c.createLinearGradient(x0, 0, x1, 0);
			color.addColorStop(0, "#00cbaa");
			color.addColorStop(0.62, "#5fe6cf");
			color.addColorStop(1, "#b6abff");
			c.strokeStyle = color;
			for (const [size, glow] of [[9, 0.05], [4, 0.13], [1.4, 0.9]]) {
				c.globalAlpha = alpha * glow;
				c.lineWidth = size;
				c.stroke(path);
			}
			// The text on its way out, one packet after the other.
			if (!k.reduced && part.light === 1) {
				const length = x1 - x0 + Math.abs(y1 - y0) * 0.5;
				c.setLineDash([18, length]);
				c.lineDashOffset = -(((time * 0.24 + i * 0.37) % 1) * (length + 18)) + 18;
				c.strokeStyle = "#eafffb";
				c.globalAlpha = 0.95;
				c.lineWidth = 2.4;
				c.stroke(path);
				c.setLineDash([]);
			}
			c.restore();
			c.globalAlpha = alpha;
			c.fillStyle = "#5fe6cf";
			c.beginPath();
			c.arc(x0, y0, 2.6, 0, 7);
			c.fill();
		});
		c.globalAlpha = 1;
		c.globalCompositeOperation = "source-over";
	});
	paint();
};
