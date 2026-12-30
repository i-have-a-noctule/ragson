/*
 * The browser side of the landing: the nav, the provider rows, the reveal on scroll, and the sections
 * of src/landing, which each bring their own scene.
 */
import { start } from "../landing/kit";
import { mount as answer } from "../landing/sections/answer";
import { mount as audit } from "../landing/sections/audit";
import { mount as data } from "../landing/sections/data";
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

/* ---------- Nav: the hat leaves the logo and hops to the link of the section in view ---------- */

const HAT_IN_LINK = 0.5625;
const HOP_MS = 520;
const HOP_LIFT = 16;
const HOP_FRAMES = 26;

/* How far a move from one moment of the hop to another has come, from 0 to 1. */
const part = (time, start, end) => Math.min(1, Math.max(0, (time - start) / (end - start)));
const eased = (value) => (value < 0.5 ? 2 * value * value : 1 - 2 * (1 - value) ** 2);

/* The hat rises, crosses above the words and only then comes down, so it never covers a link. */
const hopFrame = (from, to, time) => {
	const travel = eased(part(time, 0.14, 0.72));
	const rise = eased(part(time, 0, 0.2));
	const fall = eased(part(time, 0.6, 0.82));
	const squash = Math.sin(Math.PI * part(time, 0.76, 1));
	return {
		x: from.x + (to.x - from.x) * travel,
		y: (from.y + (-HOP_LIFT - from.y) * rise) * (1 - fall),
		scale: from.scale + (to.scale - from.scale) * travel,
		squash: 1 - 0.2 * squash,
		turn: (from.turn + (10 * Math.sign(to.x - from.x) - from.turn) * rise) * (1 - fall),
	};
};

const setupNav = () => {
	const nav = document.querySelector("[data-nav]");
	if (!nav) return;
	const find = (name) => nav.querySelector(`[${name}]`);
	const [row, home, hat, now, start, menu, linkRow] = ["data-nav-row", "data-hat-home", "data-hat", "data-nav-now", "data-nav-start", "data-menu", "data-nav-links"].map(find);
	const links = [...linkRow.children];
	const menuLinks = [...menu.querySelectorAll("[data-section-link]")];
	const sections = menuLinks.map((link) => ({ id: link.dataset.sectionLink, label: link.textContent.trim(), element: document.getElementById(link.dataset.sectionLink) }));
	const heroButton = document.querySelector(".hero .btn-primary");
	const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

	const sectionInView = () => {
		const { scrollHeight } = document.documentElement;
		if (scrollHeight - window.innerHeight - window.scrollY < 4) return sections.at(-1);
		const readingLine = Math.min(window.innerHeight * 0.4, 300);
		// A part behind another tab has no box, so it is never in view. The open one starts at the title over the tabs.
		return sections.findLast(({ element }) => element.offsetHeight > 0 && (element.closest("[data-parts]") ?? element).getBoundingClientRect().top <= readingLine);
	};
	const mark = (link, isCurrent) => (isCurrent ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current"));

	// The hat always stands on the text baseline, so only its left edge and its size change.
	const placeOf = (target) => {
		const left = (target ?? home).getBoundingClientRect().left - row.getBoundingClientRect().left;
		return { x: left + (target ? Number.parseFloat(getComputedStyle(target).getPropertyValue("--hat-inset")) : 0), scale: target ? HAT_IN_LINK : 1 };
	};
	const draw = ({ x, y = 0, scale, squash = 1, turn = 0 }) => `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale}, ${scale * squash})`;
	const drawnHat = () => {
		const { a, b, e, f } = new DOMMatrix(getComputedStyle(hat).transform);
		return { x: e, y: f, scale: Math.hypot(a, b), turn: (Math.atan2(b, a) * 180) / Math.PI };
	};

	let shown;
	let at = null;
	let hop = null;
	const moveHat = (target, key) => {
		const to = placeOf(target);
		const from = at;
		const changed = key !== shown;
		shown = key;
		at = to;
		if (from && !changed && from.x === to.x) return;
		// A hop that starts during a hop leaves from where the hat is drawn now.
		const drawn = drawnHat();
		hop?.cancel();
		hat.style.transform = draw(to);
		if (!from || !changed || calm.matches) return;
		hop = hat.animate(
			Array.from({ length: HOP_FRAMES + 1 }, (_, frame) => ({ transform: draw(hopFrame(drawn, to, frame / HOP_FRAMES)) })),
			{ duration: HOP_MS },
		);
	};

	const update = () => {
		nav.classList.toggle("is-scrolled", window.scrollY > 12);
		// The button takes the accent when the same button of the hero leaves the screen, so one is yellow at a time.
		const pastHero = heroButton.getBoundingClientRect().bottom < nav.offsetHeight;
		start.classList.toggle("btn-primary", pastHero);
		start.classList.toggle("btn-secondary", !pastHero);

		const section = sectionInView();
		const link = links.find((item) => item.dataset.sections.split(" ").includes(section?.id));
		for (const item of links) mark(item, item === link);
		for (const item of menuLinks) mark(item, item.dataset.sectionLink === section?.id);
		if (section) now.textContent = section.label;
		now.classList.toggle("is-visible", Boolean(section));

		// Small screens show the name of the section in place of the links.
		const isWide = linkRow.offsetWidth > 0;
		moveHat(section && (isWide ? link : now), section && (isWide ? link.dataset.sections : section.id));
		nav.classList.toggle("has-hat-away", Boolean(section));
	};
	let queued = false;
	const queue = () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			update();
		});
	};
	update();
	window.addEventListener("scroll", queue, { passive: true });
	window.addEventListener("resize", queue);
	document.fonts?.ready.then(queue);

	find("data-menu-open").addEventListener("click", () => menu.showModal());
	menu.addEventListener("click", (event) => {
		if (event.target === menu || event.target.closest("a, [data-menu-close]")) menu.close();
	});
	// The menu button is gone on a wide window, so a menu left open would have no way back.
	window.matchMedia("(min-width: 961px)").addEventListener("change", (event) => event.matches && menu.close());
};

/* ---------- Parts: one tab each. A link to a part opens its tab first ---------- */

const setupParts = (mounts) => {
	const tabs = [...document.querySelector("[data-parts-tabs]").children];
	const parts = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
	const mounted = new Set();
	const open = (index) => {
		tabs.forEach((tab, i) => {
			tab.setAttribute("aria-selected", String(i === index));
			tab.tabIndex = i === index ? 0 : -1;
			parts[i].classList.toggle("is-open", i === index);
		});
		// A scene measures its own box, so it starts when it first shows.
		const { id } = parts[index];
		if (!mounted.has(id)) {
			mounted.add(id);
			start(id, mounts[id]);
		}
		// The nav reads the section in view on scroll.
		window.dispatchEvent(new Event("scroll"));
	};
	const openHash = (hash) => {
		const index = parts.findIndex((part) => `#${part.id}` === hash);
		if (index >= 0) open(index);
		return parts[index];
	};
	tabs.forEach((tab, i) => {
		tab.addEventListener("click", () => open(i));
		tab.addEventListener("keydown", (event) => {
			const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
			if (next === undefined) return;
			event.preventDefault();
			const target = (next + tabs.length) % tabs.length;
			open(target);
			tabs[target].focus();
		});
	});
	// The part is on the page before the browser follows the link, so the browser scrolls to it.
	document.addEventListener("click", (event) => openHash(event.target.closest("a[href^='#']")?.hash));
	window.addEventListener("hashchange", () => openHash(location.hash)?.scrollIntoView());
	const linked = openHash(location.hash);
	if (linked) linked.scrollIntoView({ behavior: "instant" });
	else open(0);
};

setupMarquee();
setupNav();
setupReveal();
for (const [id, mount] of Object.entries({ duel, run, data, verdict, footer })) start(id, mount);
setupParts({ documents, index: indexStage, enrich, retrieve, rerank, answer, judge, audit });
