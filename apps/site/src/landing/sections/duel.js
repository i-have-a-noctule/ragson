/** The duel of the hero: two contenders answer the same questions, and each answer lights one bar of the run wall. */
import { isRight, SAMPLE_CASES, SAMPLE_CONTENDERS, SAMPLE_KNOWLEDGE_BASE } from "../../data/sample";
import { icon, img, range } from "../kit";

/* The baseline against the simplest architecture, by their place in SAMPLE_CONTENDERS. */
const SIDES = [
	{ side: "left", contender: 1, wins: true },
	{ side: "right", contender: 3, wins: false },
];
const QUESTIONS = range(SAMPLE_CASES);
const right = SIDES.map(({ contender }) => QUESTIONS.map((q) => isRight(contender, q + 1)));
/* How far each bar moves after the run, so the right answers stand together at the middle. */
const moves = right.map((answers) => {
	const order = [...QUESTIONS.filter((q) => answers[q]), ...QUESTIONS.filter((q) => !answers[q])];
	return QUESTIONS.map((q) => order.indexOf(q) - q);
});
const nameOf = (s) => SAMPLE_CONTENDERS[SIDES[s].contender].name;
const shareOf = (answers) => (answers.filter(Boolean).length / Math.max(1, answers.length)) * 100;
/** The score after some questions. It drifts from the share of right bars to the Correct score of the sample, a mean of the judge that the whole page shows. */
const scoreAfter = (s, count) =>
	Math.round(shareOf(right[s].slice(0, count)) + (SAMPLE_CONTENDERS[SIDES[s].contender].correct - shareOf(right[s])) * (count / SAMPLE_CASES));
const VERDICT = `${nameOf(0)} gets more questions right`;
const resultOf = (q) => {
	const [first, second] = right.map((answers) => answers[q]);
	if (first === second) return first ? "both right" : "both wrong";
	return `only ${nameOf(first ? 0 : 1)} is right`;
};

/* The page arrives with the last frame, so it is complete without JavaScript. */
export const markup = () => `<div class="wall is-done" aria-hidden="true">
	${SIDES.map(
		({ side, wins }, s) => `<div class="side is-${side}">
		${wins ? '<i class="halo"></i>' : ""}<img src="${img(`hat-${side}`)}" alt="" width="442" height="232" fetchpriority="high" decoding="async">
		<div class="face"><span class="top"><b data-score>${scoreAfter(s, SAMPLE_CASES)}%</b>${wins ? `<span class="won chip chip-brand">${icon("trophy")}Verdict</span>` : ""}</span><span class="who">${nameOf(s)}</span></div>
	</div>`,
	).join("")}
	${SIDES.map(
		({ side }, s) =>
			`<div class="bars is-${side}">${QUESTIONS.map((q) => `<i class="cell" data-q="${q}" data-phase="${right[s][q] ? "right" : "wrong"}" style="--move:${moves[s][q]}"></i>`).join("")}</div>`,
	).join("")}
	<div class="under"><span>${icon("database")}${SAMPLE_KNOWLEDGE_BASE} · ${SAMPLE_CASES} cases</span><b data-status>${VERDICT}</b><span class="key"><i class="cell" data-phase="right"></i>Right<i class="cell" data-phase="wrong"></i>Wrong</span></div>
</div>`;

export const mount = (k) => {
	k.root.classList.add("is-ready");
	const wall = k.$(".wall");
	const bars = k.$$(".bars").map((row) => k.$$(".cell", row));
	const scores = k.$$("[data-score]");
	const status = k.$("[data-status]");
	let done = true;

	const show = (count) => {
		bars.forEach((row, s) =>
			row.forEach((bar, q) => {
				bar.dataset.phase = q < count ? (right[s][q] ? "right" : "wrong") : q === count ? "running" : "queued";
			}),
		);
		scores.forEach((score, s) => {
			score.textContent = `${scoreAfter(s, count)}%`;
		});
		status.textContent = count === SAMPLE_CASES ? "Every answer is scored" : `Question ${count + 1} of ${SAMPLE_CASES}`;
	};
	const sort = (sorted) => bars.forEach((row, s) => row.forEach((bar, q) => bar.style.setProperty("--move", sorted ? moves[s][q] : 0)));
	/** Marks one question on both sides, and says who got it right. */
	const point = (question) => {
		for (const row of bars) row.forEach((bar, q) => bar.classList.toggle("is-at", q === question));
		if (!done) return;
		status.textContent = question === null ? VERDICT : `Question ${question + 1}: ${resultOf(question)}`;
	};
	k.on(wall, "pointerover", ({ target }) => {
		if (!done) return;
		if (target.dataset.q) point(Number(target.dataset.q));
		// Between two bars the last one stays marked, so the line under the wall does not flicker.
		else if (!target.closest(".bars")) point(null);
	});
	// A finger that lifts also leaves, and its answer has to stay on screen.
	k.on(wall, "pointerleave", ({ pointerType }) => done && pointerType !== "touch" && point(null));
	if (k.reduced) return;

	const play = async () => {
		await new Promise((resolve) => k.visible(wall, resolve));
		done = false;
		point(null);
		wall.classList.remove("is-done");
		sort(false);
		show(0);
		await k.sleep(900);
		for (const q of QUESTIONS) {
			await k.sleep(130);
			show(q + 1);
		}
		await k.sleep(700);
		sort(true);
		await k.sleep(900);
		wall.classList.add("is-done");
		done = true;
		point(null);
		await k.sleep(10_000);
		// The next run waits while the reader compares the bars.
		while (wall.matches(":hover")) await k.sleep(1000);
		play();
	};
	play();
};
