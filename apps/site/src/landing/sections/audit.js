/** Case 17 and case 23 leave together; one source falls off the line at Retrieve, and the scores part. */
import * as DATA from "../../data/sample";
import { esc, icon, logo, sampleChip, stageHead } from "../kit";

const QUESTION = DATA.ENRICHMENT_QUESTION;
const FAILED = DATA.FAILED_CASE;
const msOf = (step) => parseFloat(step.time) * (step.time.endsWith(" s") ? 1000 : 1);
/** A file path that may break after its folder, and nowhere else. */
const path = (text) => text.replace(/(?:finance|people)\/[\w-]+\.\w+/g, (file) => `<span class="path">${file.replace("/", "/<wbr>")}</span>`);
/** The three passages that the sample trace names, all with their place after the rerank. */
const PASSAGES = [
	{ rank: 1, file: "finance/lisbon-q3-expenses.md", score: 94, kept: true, cite: 1 },
	{ rank: 2, file: "finance/travel-approvals.md", score: 88, kept: true, cite: 2 },
	{ ...DATA.FAILED_PASSAGE, kept: false },
];
const ranked = `<span class="ranked">${PASSAGES.map((p) => `<span class="${p.kept ? "kept" : "gone"}"><i>#${p.rank}</i>${path(p.file)}<i>${p.score}%</i><em>${p.kept ? "kept" : "below the minimum score"}</em></span>`).join("")}</span>`;
const STEPS = DATA.TRACE.map((step) => ({ ...step, ms: msOf(step), detail: step.html ? ranked : esc(step.detail) }));
const mark = (step) => (step.logo ? logo(step.logo) : icon(step.icon));
const HEAD = stageHead("08", "Audit", "every execution");
const TITLE = "Open any answer and walk back up the pipeline.";
const BODY =
	'Ragson keeps the search queries, the ranked passages, what each stage dropped and why, the prompt, the answer and the time of every stage. You read it in the console; your agent reads it with <span class="mono violet">get_run_audit</span>.';
const heading = `<div>${HEAD}<h2 class="h2">${TITLE}</h2></div>`;
const intro = `<div class="rs-head">${heading}<p class="body">${BODY}</p></div>`;

export const markup = () => `<div class="wrap rs-section">${intro}
<div class="lanes"><div class="a open"><h3>Case 17</h3><p>Hybrid BM25 + rerank<br>${QUESTION}</p></div>${STEPS.map((step) => `<div class="a stn"><b>${mark(step)}${step.title}<time>${step.time}</time></b><div>${step.detail}</div></div>`).join("")}<div class="a outcome end v"><em>Correctness</em><b>97%</b><span>Right. Both sources reached the model, and the answer cites them.</span></div>
<div class="b open"><h3>Case ${FAILED.id}</h3><p>${FAILED.contender}<br>${FAILED.question}</p></div><div class="b stn cut"><b>${icon("search")}${FAILED.stage}</b><div>The model reads the first 5 passages.</div></div><div class="b hole"><svg viewBox="0 0 52 54" aria-hidden="true"><path pathLength="1" d="M6 0C6 30 14 48 52 48"/></svg><div class="lost">${icon("document")}finance/invoices-q3.csv<em>#14</em></div></div><div class="b off"></div><div class="b off"></div><div class="b stn off"><b>${icon("answer")}Answer</b><div>The model never read the expected source.</div></div><div class="b stn off"><b>${icon("scale")}Judge</b></div><div class="b outcome end"><em>Correctness</em><b>${FAILED.correct}%</b><span>Wrong. The expected source ranked #14, below top_k 5, so the answer model never read it.</span></div></div>
<div class="foot"><button class="btn btn-quiet" type="button">${icon("play")}Run both again</button><p class="case">${sampleChip}<span>two cases of the sample</span></p></div></div>`;

export const mount = (k) => {
	const lanes = ["a", "b"].map((name) => k.$$(`.lanes>.${name}`).filter((item) => item.matches(".open,.stn")));
	let turn = 0;
	const run = async () => {
		const mine = ++turn;
		for (const item of k.$$(".on")) item.classList.remove("on");
		const falls = k.$(".hole>svg path");
		const chip = k.$(".lost");
		if (!k.reduced) {
			falls.style.strokeDashoffset = 1;
			chip.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 760 });
		}
		await Promise.all(
			lanes.map(async (lane, n) => {
				for (const item of lane) {
					if (mine !== turn) return;
					item.classList.add("on");
					if (n === 1 && item.classList.contains("cut")) {
						k.tween({ from: 1, to: 0, ms: 700, step: (t) => mine === turn && (falls.style.strokeDashoffset = t) });
						chip.animate(
							[
								{ opacity: 0, transform: "translate(-30px,-22px)" },
								{ opacity: 1, transform: "none" },
							],
							{ duration: 900, delay: 160, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" },
						);
						await k.sleep(800);
					} else await k.sleep(300);
				}
			}),
		);
	};
	k.on(k.$(".foot .btn"), "click", run);
	k.visible(k.$(".lanes"), run, 0.25);
};
