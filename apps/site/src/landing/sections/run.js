/** The live run screen of the console: every question of four contenders fills in while you scroll. */
import * as DATA from "../../data/sample";
import { clamp, icon, lerp, range, sampleChip } from "../kit";
import { QUESTIONS } from "../../data/sample-questions";

const SHAPES = [
	'<circle cx="6" cy="6" r="5"/>',
	'<path d="M6 1 11.4 10.6H.6Z"/>',
	'<rect x="1.4" y="1.4" width="9.2" height="9.2" rx="1"/>',
	'<path d="M6 .4 11.6 6 6 11.6.4 6Z"/>',
];
const marker = (i) => `<svg class="marker" viewBox="0 0 12 12" aria-hidden="true">${SHAPES[i]}</svg>`;

/** Moves the choice in a row of buttons with the arrow keys. */
const arrows = (k, buttons, choose) =>
	buttons.forEach((button, i) =>
		k.on(button, "keydown", (event) => {
			const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
			if (!move) return;
			event.preventDefault();
			const next = (i + move + buttons.length) % buttons.length;
			choose(next);
			buttons[next].focus();
		}),
	);

export const markup = () => {
	const tile = (name, label, key) => `<div class="tile"><span>${icon(name)}${label}</span><b data-k="${key}"></b><small data-n="${key}"></small></div>`;
	return `
	<div class="track"><div class="pin">
		<div class="window rs-surface" role="group" aria-label="A sample experiment in the Ragson console"><div class="live">
			<header><i class="glyph">${icon("flask", 20)}</i><div><b class="title"></b><p class="standing"></p></div>${sampleChip}</header>
			<ol class="ruler">${DATA.STAGES.map((stage) => `<li><span>${stage.label}</span></li>`).join("")}<i></i></ol>
			<div class="tiles">${tile("activity", "Runs finished", "runs")}${tile("coins", "Cost so far", "cost")}${tile("shield", "Failed runs", "failed")}
				<ul class="legend">${[
					["queued", "Waiting"],
					["running", "Answering"],
					["right", "Right"],
					["wrong", "Wrong"],
				]
					.map(([phase, label]) => `<li><i class="cell" data-phase="${phase}"></i>${label}</li>`)
					.join("")}</ul></div>
			<div class="scroller"><div class="board">
				${DATA.SAMPLE_CONTENDERS.map(
					(contender, i) =>
						`<div class="line"><strong title="${contender.name}">${marker(i)}<span>${contender.name}</span></strong><div class="cells">${range(
							DATA.SAMPLE_CASES,
						)
							.map(() => '<i class="cell" data-phase="queued"></i>')
							.join("")}</div><span class="tally"></span></div>`,
				).join("")}
				<div class="columns">${range(DATA.SAMPLE_CASES)
					.map((i) => `<button type="button" tabindex="-1" aria-label="Question ${i + 1}"></button>`)
					.join("")}</div>
				<div class="axis"><span>First question</span><span>Last question</span></div>
			</div></div>
			<div class="detail"><p class="kick"></p><h3></h3><ul>${DATA.SAMPLE_CONTENDERS.map((contender, i) => `<li><strong>${marker(i)}<span>${contender.name}</span></strong><em></em><span class="mono">${DATA.formatSeconds(DATA.totalSeconds(contender))}</span></li>`).join("")}</ul></div>
			<button type="button" class="btn btn-primary open">See results${icon("arrow-right")}</button>
		</div><div class="result" hidden></div></div>
	</div></div>`;
};

export const mount = (k) => {
	const COUNT = DATA.SAMPLE_CASES;
	const failing = DATA.FAILED_CASE.id - 1;
	const lag = [1, 0, 4, 0];
	const lines = k.$$(".line");
	const cells = lines.map((line) => k.$$(".cell", line));
	const columns = k.$$(".columns button");
	const answers = k.$$(".detail li");
	const right = (c, q) => DATA.isRight(c, q + 1);
	const costs = DATA.SAMPLE_CONTENDERS.map((contender) => contender.cost);
	const names = DATA.SAMPLE_CONTENDERS.map((contender) => contender.name);
	const ranked = range(COUNT).sort((a, b) => names.filter((_, c) => right(c, a)).length - names.filter((_, c) => right(c, b)).length || a - b);
	let done = [];
	let sorted = false;
	let picked = null;
	let shared = 0;
	const live = k.$(".live");
	const detail = () => {
		const shown = picked ?? (sorted ? ranked[0] : shared > failing ? failing : Math.max(0, shared - 1));
		const place = sorted ? ranked.indexOf(shown) : shown;
		columns.forEach((column, i) => {
			column.setAttribute("aria-pressed", String(i === place));
			column.tabIndex = i === place ? 0 : -1;
		});
		cells.forEach((row) => row.forEach((cell, i) => cell.classList.toggle("is-at", i === shown)));
		k.$(".kick").textContent =
			picked !== null
				? "The question you selected"
				: sorted
					? "The hardest question"
					: shown === failing
						? "A question where the contenders disagree"
						: "The newest question that every contender finished";
		k.$(".detail h3").textContent = QUESTIONS[shown].question;
		answers.forEach((answer, c) => {
			const phase = shown < done[c] ? (right(c, shown) ? "right" : "wrong") : "queued";
			const word = k.$("em", answer);
			word.dataset.phase = phase;
			word.textContent = { right: "Right", wrong: "Wrong", queued: "Waiting" }[phase];
		});
	};
	// The run ends well before the scene does, so the finished wall and its button stay on screen.
	const RUN_END = 0.7;
	const SORT_AT = 0.75;
	const paint = (p) => {
		const q = lerp(9, COUNT + 4.5, clamp(p / RUN_END));
		const next = lag.map((late) => clamp(Math.floor(q - late), 0, COUNT));
		if (next.join() === done.join() && sorted === p > SORT_AT) return;
		done = next;
		shared = Math.min(...done);
		sorted = p > SORT_AT;
		live.classList.toggle("is-done", sorted);
		const ended = shared === COUNT;
		cells.forEach((row, c) =>
			row.forEach((cell, i) => {
				cell.dataset.phase = i < done[c] ? (right(c, i) ? "right" : "wrong") : i === done[c] ? "running" : "queued";
				cell.style.setProperty("--move", sorted ? ranked.indexOf(i) - i : 0);
			}),
		);
		const score = names.map((_, c) => range(shared).filter((i) => right(c, i)).length);
		lines.forEach((line, c) => {
			const count = range(done[c]).filter((i) => right(c, i)).length;
			k.$(".tally", line).innerHTML = `<b>${count}</b> right of ${done[c]}`;
		});
		const busy = done.filter((count) => count < COUNT).map((count) => count + 1);
		const [from, to] = [Math.min(...busy), Math.max(...busy)];
		const most = Math.max(...score);
		const leaders = names.filter((_, c) => score[c] === most);
		k.$(".title").textContent = ended
			? "Every answer is scored"
			: from === to
				? `Answering question ${from} of ${COUNT}`
				: `Answering questions ${from} to ${to} of ${COUNT}`;
		k.$(".standing").textContent = sorted
			? "The wall is now in order, with the hardest questions first."
			: leaders.length > 1
				? `${leaders.length} contenders share the lead with ${most} of ${shared} right.${ended ? "" : " This can still change."}`
				: `${leaders[0]} is ahead ${ended ? "" : "so far "}with ${most} of ${shared} right.${ended ? "" : " This can still change."}`;
		const total = done.reduce((a, b) => a + b, 0);
		k.$('[data-k="runs"]').textContent = `${total} / ${COUNT * names.length}`;
		k.$('[data-n="runs"]').textContent = `${Math.round((total / (COUNT * names.length)) * 100)}% done`;
		k.$('[data-k="cost"]').textContent = DATA.formatCost(costs.reduce((sum, cost, c) => sum + (cost * done[c]) / COUNT, 0));
		k.$('[data-n="cost"]').textContent = "Answers of all contenders";
		k.$('[data-k="failed"]').textContent = "0";
		k.$('[data-n="failed"]').textContent = "All good";
		// After the sort the axis names the groups, as the console does: how many contenders got a question right.
		const groups = range(names.length + 1)
			.map((n) => [n, ranked.filter((i) => names.filter((_, c) => right(c, i)).length === n).length])
			.filter(([, count]) => count);
		k.$(".axis").innerHTML = sorted
			? groups.map(([n, count]) => `<span class="group" style="flex:${count} 1 0">${count >= 8 ? `${n} right: ${count} questions` : n}</span>`).join("")
			: "<span>First question</span><span>Last question</span>";
		stage();
		detail();
	};
	/* The ruler: documents and index are ready before the run; each question then goes from enrichment to the judge. */
	const steps = k.$$(".ruler li");
	let beat = 3;
	const stage = () => {
		const at = sorted ? 8 : shared === COUNT ? 7 : beat;
		k.$(".ruler").style.setProperty("--at", at);
		steps.forEach((step, i) => {
			step.classList.toggle("here", i === at);
			step.classList.toggle("done", i < 2 || i < at);
		});
	};
	k.every(1500, () => {
		beat = beat === 6 ? 2 : beat + 1;
		stage();
	});
	const pick = (place) => {
		picked = sorted ? ranked[place] : place;
		detail();
	};
	columns.forEach((column, i) => k.on(column, "click", () => pick(i)));
	arrows(k, columns, pick);
	const pin = k.$(".pin");
	const fit = () => {
		// A window shorter than the scene pins it by its lower edge, so the wall is always in view.
		const bar = parseFloat(getComputedStyle(k.root).getPropertyValue("--pin")) || 0;
		pin.style.setProperty("--stick", `${Math.min(bar, innerHeight - pin.offsetHeight)}px`);
	};
	fit();
	k.on(window, "resize", fit);

	/* See results turns the window into the result of the run, as Open the result does in the console. */
	const frame = k.$(".window");
	const track = k.$(".track");
	const result = k.$(".result");
	const narrow = innerWidth <= 860;
	let isOpen = false;
	let restart;
	let left = 0;
	/** Opens or closes the results. The window stays where it is on the screen, while the track below it changes its length. */
	const toggle = () => {
		const top = frame.getBoundingClientRect().top;
		isOpen = !isOpen;
		if (isOpen) left = scrollY;
		track.classList.toggle("is-open", isOpen);
		live.hidden = isOpen;
		result.hidden = !isOpen;
		if (isOpen) restart();
		else fit();
		const move = isOpen ? frame.getBoundingClientRect().top - (narrow ? Math.max(top, 72) : top) : left - scrollY;
		scrollBy({ top: move, behavior: "instant" });
		if (!isOpen) k.$(".open").focus({ preventScroll: true });
	};
	const load = () => import("../results/index.js");
	k.on(k.$(".open"), "pointerenter", load, { once: true });
	k.on(k.$(".open"), "click", async () => {
		const { mountResults } = await load();
		restart ??= mountResults(result, toggle);
		if (!isOpen) toggle();
	});
	paint(0);
	k.progress(k.$(narrow ? ".window" : ".track"), (p) => !isOpen && paint(k.reduced ? 1 : narrow ? clamp((p - 0.2) / 0.4) : p), narrow ? "pass" : "pin");
};
