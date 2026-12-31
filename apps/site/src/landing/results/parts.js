/** The parts every result view shares. Each one writes the markup of the console component it is named after. */
import { SAMPLE_CONTENDERS } from "../../data/sample";
import { QUESTIONS } from "../../data/sample-questions";
import * as R from "../../data/sample-results";
import { logoHtml as logo } from "../../data/logos";
import { esc, icon } from "../kit";

const MARKERS = ["●", "▲", "■", "◆"];
export const ALL = R.CONTENDER_INDEXES;
export const nameOf = (contender) => `${MARKERS[contender]} ${SAMPLE_CONTENDERS[contender].name}`;
/** The name of a contender over a narrow column: a phone shows only its marker. */
export const columnName = (contender) => `${MARKERS[contender]}<span class="long-name"> ${SAMPLE_CONTENDERS[contender].name}</span>`;
export const isBaseline = (contender) => contender === R.BASELINE;
export const questionOf = (id) => QUESTIONS[id - 1];

export const formatPercent = (share) => `${Math.round(share * 100)}%`;
export const formatSeconds = (milliseconds) => `${(milliseconds / 1000).toFixed(2)} s`;
export const formatStageTime = (milliseconds) => (milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : formatSeconds(milliseconds));
export const formatCost = (cost) => `$${cost.toFixed(4)}`;
export const formatCostPer100 = (cost) => `$${(cost * 100).toFixed(2)}`;
export const counted = (count, [one, many]) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
export const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** A control that changes the state of the results. The mount reads `data-set` on a click or a change. */
export const sets = (change) => `data-set="${esc(JSON.stringify(change))}"`;
export const button = (variant, change, label, attributes = "") =>
	`<button type="button" class="${{ text: "text-btn", quiet: "btn btn-quiet" }[variant]}" ${sets(change)} ${attributes}>${label}</button>`;
export const segmented = (label, name, options, isChecked) =>
	`<div class="segmented segmented-compact" role="radiogroup" aria-label="${label}">${options.map((option) => `<label><input type="radio" name="result_${name}" ${sets({ [name]: option.id })}${isChecked(option.id) ? " checked" : ""}>${option.icon ? icon(option.icon, 14) : ""}${option.label}</label>`).join("")}</div>`;
export const select = (id, name, options, value) =>
	`<span class="select-wrap"><select id="${id}" class="select-input select-trigger" data-name="${name}">${options.map((option) => `<option value="${option.id}"${option.id === value ? " selected" : ""}>${esc(option.label)}</option>`).join("")}</select>${icon("chevron-down", 16)}</span>`;

export const panel = (mark, title, aside, body, className = "") =>
	`<section class="mc-panel ${className}"><header class="mc-panel-head"><h3 class="mc-panel-title">${icon(mark)}${title}</h3>${aside}</header>${body}</section>`;
export const section = (mark, title, body, aside = "") =>
	`<section class="page-section"><header class="page-section-head"><h3 class="page-section-title">${icon(mark)}${title}</h3>${aside}</header>${body}</section>`;
export const meter = (fraction, isBest) =>
	`<span class="meter"${isBest ? " data-best" : ""} aria-hidden="true"><i style="width:${Math.round(fraction * 100)}%"></i></span>`;
export const head = (label, mark = "", attributes = 'scope="col"') =>
	`<th ${attributes}>${mark ? `<span class="th-label">${icon(mark)}${label}</span>` : label}</th>`;
export const table = (caption, heads, rows, { className = "scoreboard", scroll = "" } = {}) =>
	`<div class="table-scroll scroll-visible ${scroll}" tabindex="0" role="region" aria-label="${caption}"><table class="${className}"><caption class="sr-only">${caption}</caption><thead>${heads}</thead><tbody>${rows}</tbody></table></div>`;
export const collapsible = (label, body, key) =>
	`<details class="disclosure" data-keep="${key}"><summary class="disclosure-trigger">${label}</summary><div data-slot="collapsible-content">${body}</div></details>`;
export const statTile = (mark, label, value, note = "") =>
	`<div class="stat-tile"><span class="stat-tile-label">${icon(mark)}${label}</span><span class="stat-tile-value">${value}</span>${note ? `<span class="stat-tile-note">${note}</span>` : ""}</div>`;

export const changeTag = (contender) => {
	if (isBaseline(contender)) return '<span class="tag">Baseline</span>';
	return `<span class="tag tag-changed">${R.changedCountOf(contender)} changed</span>`;
};
const settingOf = (id, contender) => R.SETUP.flatMap((group) => group.rows).find((row) => row.id === id)?.values[contender] ?? "";
export const facts = (contender) => {
	if (!settingOf("embedding", contender)) return '<span class="contender-identity-facts">Reads the files, no index</span>';
	return `<span class="contender-identity-facts"><span class="model-name">${logo("baai", "brand-logo")}<span class="model-name-id">${settingOf("embedding", contender)}</span></span><span class="logo-option">${logo("qdrant", "brand-logo")}${settingOf("store", contender)}</span><span class="index-name"><span class="index-name-text">${contender === 3 ? "Semantic p95" : "Default index"}</span></span></span>`;
};
export const identity = (contender) =>
	`<span class="contender-identity"><span class="contender-identity-name"><span class="contender-identity-title">${nameOf(contender)}</span>${changeTag(contender)}</span>${facts(contender)}</span>`;

export const verdictTag = (right) =>
	`<span class="tag answer-verdict" data-verdict="${right ? "correct" : "wrong"}">${icon(right ? "check" : "x", 12)}${right ? "Correct" : "Wrong"}</span>`;
/** An answer with its bold parts, then each source it cites as a chip. */
export const answerText = (text, sources = []) =>
	`<div class="markdown inspector-answer"><p>${esc(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}${sources.map((file) => ` <span class="answer-citation" title="${file}">${icon("document", 12)}${file.split("/").at(-1)}</span>`).join("")}</p></div>`;
