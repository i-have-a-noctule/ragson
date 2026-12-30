/** The page ends at the brim of a giant hat, and one light passes behind its edge like an eclipse. */
import * as DATA from "../../data/sample";
import { clamp, icon, img, lerp, logo } from "../kit";

const TAGLINE = "Start comparing RAG pipelines now.";
/** How much of a closing scene is in view, from 0 to 1. It reaches 1 at the end of any page. */
const shown = (element, p) => clamp((p * (innerHeight + element.clientHeight)) / element.clientHeight / 0.75 - 0.33);
const mark = '<img class="mark" src="/brand/ragson-logo-horizontal-on-dark.svg" alt="Ragson" width="103" height="26">';
const github = `<a class="gh" href="${DATA.REPOSITORY}">${logo("github")}GitHub${icon("external-link")}</a>`;
const license = `<p class="license">Ragson is free software under the <a href="${DATA.LICENSE_URL}">GNU AGPL-3.0</a>. It runs on your machine. Your text goes only to the services you connect.</p>`;
const base = `<div class="wrap"><div class="base">${mark}${license}${github}</div></div>`;
/** Follows a goal smoothly, whatever the frame rate. */
const follow = (value, goal, speed, delta) => goal + (value - goal) * Math.exp(-speed * delta);
/* The edge of the dome in img/eclipse, measured every 2% of its width from 6% to 94%, as a part of its height. */
const RIM = [
	0.881, 0.835, 0.795, 0.76, 0.731, 0.704, 0.679, 0.658, 0.638, 0.621, 0.605, 0.591, 0.578, 0.567, 0.557, 0.548, 0.54, 0.533, 0.528, 0.524, 0.521, 0.518, 0.518,
	0.518, 0.519, 0.522, 0.527, 0.531, 0.537, 0.543, 0.551, 0.561, 0.571, 0.585, 0.598, 0.615, 0.632, 0.652, 0.674, 0.699, 0.729, 0.762, 0.802, 0.847, 0.902,
];
const rimAt = (u) => {
	const at = clamp(u * 50 - 3, 0, RIM.length - 1.001);
	return lerp(RIM[Math.floor(at)], RIM[Math.floor(at) + 1], at % 1);
};

export const markup = () =>
	`<footer><div class="sky" aria-hidden="true"><div class="dome"><div class="behind"><i class="sun"></i></div><img src="${img("eclipse")}" alt="" loading="lazy"><img class="lit" src="${img("eclipse")}" alt="" loading="lazy"></div></div><div class="wrap top"><p class="h2">${TAGLINE}</p><a class="btn btn-primary" href="${DATA.REPOSITORY}">${logo("github")}Get started on GitHub${icon("external-link")}</a></div>${base}</footer>`;

export const mount = (k) => {
	const dome = k.$(".dome");
	const sun = k.$(".sun");
	const lit = k.$(".lit");
	const footer = k.$("footer");
	let pointer = null;
	let goal = 0;
	let x = 0.2;
	k.progress(footer, (p) => (goal = shown(footer, p)), "pass");
	k.on(footer, "pointermove", (event) => {
		const box = dome.getBoundingClientRect();
		pointer = clamp((event.clientX - box.left) / box.width, 0.1, 0.9);
	});
	k.on(footer, "pointerleave", () => (pointer = null));
	k.loop((t, dt) => {
		x = k.reduced ? 0.66 : follow(x, pointer ?? lerp(0.24, 0.66, goal), pointer === null ? 1.4 : 5, dt);
		const y = rimAt(x);
		sun.style.transform = `translate(${x * dome.clientWidth}px,${(y + 0.004) * dome.clientHeight}px)`;
		lit.style.setProperty("--x", `${x * 100}%`);
		lit.style.setProperty("--y", `${y * 100}%`);
	});
};
