/*
 * The browser side of the landing: the nav, the provider rows, the reveal on scroll, and the sections
 * of src/landing, which each bring their own scene.
 */
import { start } from "../landing/kit";
import { mount as answer } from "../landing/sections/answer";
import { mount as audit } from "../landing/sections/audit";
import { mount as documents } from "../landing/sections/documents";
import { mount as duel } from "../landing/sections/duel";
import { mount as enrich } from "../landing/sections/enrich";
import { mount as footer } from "../landing/sections/footer";
import { mount as indexStage } from "../landing/sections/index-stage";
import { mount as judge } from "../landing/sections/judge";
import { mount as rerank } from "../landing/sections/rerank";
import { mount as retrieve } from "../landing/sections/retrieve";
import { mount as run } from "../landing/sections/run";
import { mount as verdict } from "../landing/sections/verdict";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// A scroll check backs up the observer, because a background tab may never deliver its entries.
const whenVisible = (element, callback, threshold = 0.25) => {
	let done = false;
	const run = () => {
		if (done) return;
		done = true;
		observer?.disconnect();
		window.removeEventListener("scroll", check);
		callback();
	};
	const check = () => {
		const rect = element.getBoundingClientRect();
		if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) run();
	};
	const observer =
		"IntersectionObserver" in window ? new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && run(), { threshold }) : null;
	observer?.observe(element);
	window.addEventListener("scroll", check, { passive: true });
	check();
};

/* ---------- Reveal ---------- */

const setupReveal = () => {
	for (const node of document.querySelectorAll("[data-reveal]")) {
		if (reducedMotion) node.classList.add("is-in");
		else whenVisible(node, () => node.classList.add("is-in"), 0.12);
	}
};

// The provider rows move until the reader stops them with the Pause button, points at them or
// focuses inside them (WCAG 2.2.2).
const setupMarquee = () => {
	const band = document.querySelector("[data-marquee]");
	const toggle = band?.querySelector("[data-marquee-toggle]");
	if (!band || !toggle || reducedMotion) return;
	toggle.hidden = false;
	toggle.addEventListener("click", () => {
		const paused = band.classList.toggle("is-paused");
		toggle.querySelector("[data-marquee-label]").textContent = paused ? "Play" : "Pause";
		toggle.querySelector("[data-marquee-icon='pause']").hidden = paused;
		toggle.querySelector("[data-marquee-icon='play']").hidden = !paused;
	});
};

/* ---------- Nav: shrinks on scroll, and a pill follows the part of the page in view ---------- */

const setupNav = () => {
	const nav = document.querySelector("[data-nav]");
	if (!nav) return;
	const indicator = nav.querySelector(".nav-indicator");
	const links = [...nav.querySelectorAll("[data-nav-link]")];
	const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 12);
	onScroll();
	window.addEventListener("scroll", onScroll, { passive: true });

	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	let current = null;
	let motion = null;

	/* The indicator starts from where it is drawn now, so a jump during a jump stays smooth. */
	const drawnBox = (parent) => {
		const box = indicator.getBoundingClientRect();
		const scale = Number.parseFloat(getComputedStyle(indicator).scale) || 1;
		return { x: box.left - parent.getBoundingClientRect().left, w: box.width / scale };
	};

	const moveTo = (link) => {
		if (link === current) return;
		current = link;
		for (const item of links) item.classList.toggle("is-current", item === link);
		// Below 960px the links are hidden, so the indicator has no box to move.
		const parent = indicator?.offsetParent;
		if (!parent) return;
		if (!link) {
			indicator.classList.remove("is-visible");
			return;
		}
		const wasVisible = indicator.classList.contains("is-visible");
		const from = drawnBox(parent);
		motion?.cancel();
		const to = { x: link.offsetLeft, w: link.offsetWidth };
		indicator.style.setProperty("--x", `${to.x}px`);
		indicator.style.setProperty("--w", `${to.w}px`);
		indicator.classList.add("is-visible");
		if (!wasVisible || reducedMotion.matches) return;
		const left = Math.min(from.x, to.x);
		const right = Math.max(from.x + from.w, to.x + to.w);
		motion = indicator.animate(
			[
				{ translate: `${from.x}px 0`, width: `${from.w}px` },
				{ translate: `${left}px 0`, width: `${right - left}px`, offset: 0.42, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
				{ translate: `${to.x}px 0`, width: `${to.w}px` },
			],
			{ duration: Math.min(620, 360 + Math.abs(to.x - from.x) * 0.4), easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
		);
	};

	// Each link owns one or more parts of the page, named in its data-sections.
	const byId = new Map(links.flatMap((link) => link.dataset.sections.split(" ").map((id) => [id, link])));
	const sections = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				const link = byId.get(entry.target.id);
				if (link) moveTo(link);
			}
		},
		{ rootMargin: "-40% 0px -55% 0px" },
	);
	for (const section of sections) observer.observe(section);
	const hero = document.querySelector(".hero");
	if (hero) new IntersectionObserver(([entry]) => entry.isIntersecting && moveTo(null), { rootMargin: "0px 0px -60% 0px" }).observe(hero);
};

setupMarquee();
setupNav();
setupReveal();
for (const [id, mount] of Object.entries({ duel, run, documents, index: indexStage, enrich, retrieve, rerank, answer, judge, audit, verdict, footer }))
	start(id, mount);
