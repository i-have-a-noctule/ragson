/** The result of the sample experiment inside the window of the run. It loads when the run ends, so the page stays light. */
import { SAMPLE_CASES, SAMPLE_KNOWLEDGE_BASE } from "../../data/sample";
import { BASELINE } from "../../data/sample-results";
import { icon, sampleChip } from "../kit";
import { auditPage, firstStageOf } from "./audit";
import { ALL } from "./parts";
import { compareAnswers, VIEWS } from "./views";
import "./console.css";
import "./results.css";

const FACTS = [`Knowledge base: ${SAMPLE_KNOWLEDGE_BASE}`, "Test set: Finance questions", `${SAMPLE_CASES} questions`, `${ALL.length} contenders`].join(" · ");
const pageHead = `<header class="page-head"><span class="page-head-icon" aria-hidden="true">${icon("flask")}</span><div class="page-head-text"><h2 class="display">Finance questions, four pipelines</h2><p class="subhead"><span class="experiment-summary-line"><span class="status-pill" data-status="done">${icon("check")}Completed</span><span>${FACTS}</span></span></p></div></header>`;
const tabRow = (view) =>
	`<div class="result-tabs-row"><div class="view-tabs view-tabs-line" role="tablist" aria-label="Experiment results">${VIEWS.map(({ id, label, icon: mark }) => `<button type="button" role="tab" class="view-tab" id="result-tab-${id}" aria-controls="result-panel" aria-selected="${id === view}" tabindex="${id === view ? 0 : -1}" data-key="view-${id}" data-set='{"view":"${id}"}'>${icon(mark, 14)}${label}</button>`).join("")}</div></div>`;
const drawer = `<dialog class="drawer drawer-wide" aria-labelledby="compare-title"><div class="drawer-panel" tabindex="-1" autofocus><header class="drawer-head"><div class="drawer-heading"><h2 class="drawer-title" id="compare-title">Compare answers</h2><p class="hint">The question and its expected answer, then the answer of each contender</p></div><button type="button" class="drawer-close" aria-label="Close" data-set='{"compare":null}'>${icon("x")}</button></header><div class="drawer-body scroll-visible"></div></div></dialog>`;

const FRESH = {
	view: "overview",
	axis: "cost",
	tie: "latency",
	tieIndex: 0,
	metric: "right",
	turned: false,
	cell: null,
	filter: "all",
	order: "testset",
	open: BASELINE,
	compare: null,
	audit: null,
	stage: 0,
	tab: "output",
	focused: null,
};

/** Shows the results in `root`. `onBack` returns to the run. Returns a function that opens them again from the start. */
export const mountResults = (root, onBack) => {
	root.innerHTML = `<div class="result-bar"><button type="button" class="result-back"></button>${sampleChip}</div><div class="result-screen"></div>${drawer}`;
	const [bar, screen, dialog] = [".result-back", ".result-screen", "dialog"].map((selector) => root.querySelector(selector));
	let state = FRESH;

	const paint = () => {
		// Each change writes the screen again, so the focus, the open folds and the table positions are put back.
		const key = document.activeElement?.closest("[data-key],[data-set],[data-name]");
		const isInside = key && screen.contains(key);
		const selector =
			isInside &&
			(key.dataset.key
				? `[data-key="${CSS.escape(key.dataset.key)}"]`
				: key.dataset.name
					? `[data-name="${key.dataset.name}"]`
					: `[data-set="${CSS.escape(key.dataset.set)}"]`);
		const open = new Set([...screen.querySelectorAll("details[open]")].map((fold) => fold.dataset.keep));
		const scrolls = [...screen.querySelectorAll(".table-scroll,.view-tabs")].map((area) => area.scrollLeft);
		bar.innerHTML = `${icon("arrow-left", 14)}${state.audit ? "Experiment" : "Back to the run"}`;
		screen.innerHTML = state.audit
			? auditPage(state)
			: `${pageHead}<div class="models-tabs">${tabRow(state.view)}<div class="models-tab" role="tabpanel" id="result-panel" aria-labelledby="result-tab-${state.view}">${VIEWS.find((view) => view.id === state.view).markup(state)}</div></div>`;
		for (const fold of screen.querySelectorAll("details")) fold.open = open.has(fold.dataset.keep);
		screen.querySelectorAll(".table-scroll,.view-tabs").forEach((area, i) => {
			area.scrollLeft = scrolls[i] ?? 0;
		});
		// Moves only the tab row, never the page, so a phone shows which tab is open.
		for (const list of screen.querySelectorAll('[role="tablist"]')) {
			const tab = list.querySelector('[aria-selected="true"]');
			list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
		}
		if (selector) screen.querySelector(selector)?.focus({ preventScroll: true });
	};

	const showTop = (target) => {
		if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
		target?.focus({ preventScroll: true });
	};

	const set = (change) => {
		const before = state;
		state = { ...state, ...change };
		if (change.audit) state = { ...state, stage: firstStageOf(change.audit.contender, change.audit.id), tab: "output", focused: null };
		if ("compare" in change) {
			if (change.compare) {
				dialog.querySelector(".drawer-body").innerHTML = compareAnswers(change.compare);
				dialog.showModal();
				dialog.querySelector(".drawer-body").scrollTop = 0;
			} else dialog.close();
			if (Object.keys(change).length === 1) return;
		}
		paint();
		if (state.audit && !before.audit) showTop(screen.querySelector("h2"));
		else if (state.view !== before.view) showTop(screen.querySelector(`[data-key="view-${state.view}"]`));
	};

	const change = (target) => set(JSON.parse(target.dataset.set));
	root.addEventListener("click", (event) => {
		if (event.target === dialog) return set({ compare: null });
		const target = event.target.closest("button[data-set]");
		if (target) change(target);
	});
	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		set({ compare: null });
	});
	root.addEventListener("change", ({ target }) => {
		if (target.matches("input[data-set]")) change(target);
		else if (target.dataset.name === "auditContender") set({ audit: { ...state.audit, contender: Number(target.value) } });
		else if (target.dataset.name) set({ [target.dataset.name]: target.value });
	});
	root.addEventListener("keydown", (event) => {
		const item = event.target.closest('[role="tab"],[role="option"]');
		if (!item) return;
		const [next, previous] = item.role === "option" ? ["ArrowDown", "ArrowUp"] : ["ArrowRight", "ArrowLeft"];
		const move = { [next]: 1, [previous]: -1 }[event.key];
		if (!move) return;
		event.preventDefault();
		const all = [...item.closest('[role="tablist"],[role="listbox"]').querySelectorAll(`[role="${item.role}"]`)];
		const target = all[(all.indexOf(item) + move + all.length) % all.length];
		target.focus({ preventScroll: true });
		change(target);
	});
	bar.addEventListener("click", () => {
		if (!state.audit) return onBack();
		const { id } = state.audit;
		set({ audit: null });
		screen.querySelector(`[data-set*='"id":${id},']`)?.focus({ preventScroll: true });
	});

	return () => {
		state = FRESH;
		paint();
		screen.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
	};
};
