/*
 * What every section of the landing is built with. A section file exports markup(), which index.astro
 * renders on the server, and mount(k), which brings it to life in the browser. k holds the timers,
 * the frame loop and the scroll progress of one section: they rest while the section is off screen,
 * and under reduced motion each scene shows its last state.
 */
import { logoHtml } from "../data/logos";
import { REPOSITORY } from "../data/sample";
import { iconSvg } from "../icons/render";

export const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const range = (n) => Array.from({ length: n }, (_, i) => i);
/** Seeded random numbers, so a scene looks the same on every visit. */
export const seeded = (seed) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const ease = {
	/** The house curve: fast start, long soft landing, no overshoot. */
	out: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
	inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

export const icon = (name, size) => iconSvg(name, size ? { size } : {});
export const logo = (key) => logoHtml(key);
/** The one way to start with Ragson: every start button of the page is this link, and it opens the repository. It never scrolls the page. */
export const startLink = (className = "btn-primary", attributes = "") =>
	`<a class="btn ${className}" href="${REPOSITORY}"${attributes && ` ${attributes}`}>${logo("github")}Get started on GitHub${icon("external-link")}</a>`;
/** The official Ragson mark, in the colour of the text around it. Never draw another hat. */
export const hat = (className = "") =>
	`<svg class="hat ${className}" viewBox="0 0 256 158" aria-hidden="true"><path fill="currentColor" d="M124 -0.05C117.17 -0.06 113.83 0.7 109 1.66C104.17 2.63 99.33 4.07 95 5.76C90.67 7.46 87 9.21 83 11.84C79 14.47 74.38 18.19 71 21.55C67.62 24.91 65.12 28.26 62.72 32C60.32 35.74 58.79 37.33 56.6 44C54.4 50.67 48.3 67.56 49.54 72C50.77 76.44 58.59 70.71 64 70.66C69.41 70.61 75 70.85 82 71.7C89 72.54 97.5 73.88 106 75.71C114.5 77.54 122.33 79.33 133 82.67C143.67 86.02 158 91.04 170 95.78C182 100.53 196.67 107.82 205 111.14C213.33 114.46 216 114.15 220 115.72C224 117.29 227.1 119.35 229 120.56C230.9 121.78 231.04 122.36 231.37 123C231.71 123.64 232.73 124.13 231 124.38C229.27 124.63 224.33 124.86 221 124.51C217.67 124.16 224.67 127.23 211 122.3C197.33 117.37 159 101.7 139 94.94C119 88.19 103 84.47 91 81.76C79 79.05 73.83 78.86 67 78.69C60.17 78.51 54.83 80.89 50 80.72C45.17 80.55 41.67 78.31 38 77.68C34.33 77.04 31.5 76.74 28 76.9C24.5 77.06 20.17 77.71 17 78.64C13.83 79.57 11.02 81.26 9 82.49C6.98 83.71 6.26 84.25 4.87 86C3.49 87.75 1.58 90.67 0.7 93C-0.19 95.33 -0.41 97.83 -0.43 100C-0.45 102.17 -0.29 103.67 0.59 106C1.47 108.33 3.44 111.96 4.84 114C6.25 116.04 5.97 116.37 9 118.21C12.03 120.06 19.67 123.79 23 125.08C26.33 126.37 27.9 125.97 29 125.96C30.1 125.94 30.6 125.92 29.6 125C28.6 124.08 25 122.27 23 120.44C21 118.61 18.86 115.91 17.63 114C16.4 112.09 15.96 110.67 15.62 109C15.29 107.33 15.23 105.39 15.62 104C16.02 102.61 16.94 101.58 18 100.68C19.06 99.79 19.5 99.13 22 98.65C24.5 98.17 28.83 97.45 33 97.8C37.17 98.15 41.83 99.09 47 100.76C52.17 102.43 54.33 102.74 64 107.82C73.67 112.9 94.33 125.49 105 131.24C115.67 137 118.83 138.85 128 142.35C137.17 145.84 150.17 149.89 160 152.23C169.83 154.56 178 155.67 187 156.35C196 157.04 206 157.05 214 156.34C222 155.63 229.5 153.8 235 152.1C240.5 150.39 243.79 148.61 247 146.1C250.21 143.58 252.87 139.68 254.28 137C255.68 134.32 255.45 132.17 255.44 130C255.42 127.83 255.14 126 254.19 124C253.23 122 251.57 119.69 249.7 118C247.84 116.31 245.78 114.95 243 113.86C240.22 112.76 236.84 111.9 233 111.43C229.16 110.95 221.56 114.9 219.95 111C218.33 107.1 222.92 95.17 223.3 88C223.67 80.83 223.36 74.5 222.19 68C221.03 61.5 218.95 54.83 216.3 49C213.65 43.17 210.49 38.05 206.27 33C202.06 27.95 196.88 22.9 191 18.7C185.12 14.49 177.83 10.62 171 7.79C164.17 4.96 157.83 3.03 150 1.73C142.17 0.42 130.83 -0.04 124 -0.05Z"/></svg>`;
export const img = (name) => `/img/${name}.webp`;

/** The label over a stage title: number, bold name, rest. */
export const stageHead = (number, name, rest = "") => `<div class="stage-head">${number} <b>${name}</b>${rest ? ` ${rest}` : ""}</div>`;
export const sampleChip = '<span class="chip chip-sample">Sample data</span>';

const REDUCED = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const createKit = (root) => {
	let onScreen = false;
	const watchers = new Set();
	const k = {
		root,
		reduced: REDUCED,
		$: (selector, from = root) => from.querySelector(selector),
		$$: (selector, from = root) => [...from.querySelectorAll(selector)],
		on: (target, type, listener, options) => target.addEventListener(type, listener, options),
		/** Runs once, when the element enters the view. */
		visible(element, callback, threshold = 0.2) {
			const observer = new IntersectionObserver(
				(entries) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					observer.disconnect();
					callback();
				},
				{ threshold },
			);
			observer.observe(element);
		},
		/** Repeats while the section is on screen. Never runs under reduced motion. Returns a stop function. */
		every(ms, callback) {
			if (REDUCED) return () => {};
			const timer = setInterval(() => onScreen && !document.hidden && callback(), ms);
			return () => clearInterval(timer);
		},
		/** A frame loop: callback(seconds since start, seconds since last frame). One still frame under reduced motion. */
		loop(callback) {
			if (REDUCED) {
				requestAnimationFrame(() => callback(4, 0));
				return () => {};
			}
			let frame = 0;
			let last = 0;
			let time = 0;
			let running = true;
			const tick = (now) => {
				const delta = clamp((now - last) / 1000, 0, 0.05);
				last = now;
				time += delta;
				callback(time, delta);
				frame = running && onScreen ? requestAnimationFrame(tick) : 0;
			};
			const start = () => {
				if (frame || !running || !onScreen) return;
				last = performance.now();
				frame = requestAnimationFrame(tick);
			};
			watchers.add(start);
			start();
			return () => {
				running = false;
				cancelAnimationFrame(frame);
				watchers.delete(start);
			};
		},
		/**
		 * Scroll progress of an element. mode "pin": 0 when its top reaches the nav, 1 when its bottom
		 * reaches the bottom of the window (for a tall element with a sticky child). mode "pass": 0 when
		 * it enters from below, 1 when it has left at the top.
		 */
		progress(element, callback, mode = "pin") {
			let queued = false;
			const read = () => {
				queued = false;
				const rect = element.getBoundingClientRect();
				const pin = mode === "pin" ? parseFloat(getComputedStyle(root).getPropertyValue("--pin")) || 0 : 0;
				callback(
					clamp(mode === "pin" ? (pin - rect.top) / Math.max(1, rect.height - (innerHeight - pin)) : (innerHeight - rect.top) / (innerHeight + rect.height)),
				);
			};
			const queue = () => {
				if (queued) return;
				queued = true;
				requestAnimationFrame(read);
			};
			addEventListener("scroll", queue, { passive: true });
			addEventListener("resize", queue);
			queue();
		},
		/** A canvas that keeps its size and pixel ratio. draw(context, width, height, time, delta) runs in CSS pixels. */
		canvas(element, draw) {
			const context = element.getContext("2d");
			let width = 0;
			let height = 0;
			const fit = () => {
				const ratio = Math.min(2, devicePixelRatio || 1);
				width = element.clientWidth;
				height = element.clientHeight;
				element.width = Math.round(width * ratio);
				element.height = Math.round(height * ratio);
				context.setTransform(ratio, 0, 0, ratio, 0, 0);
				if (REDUCED) k.redraw();
			};
			/** Draws one frame now. Under reduced motion nothing else does. */
			k.redraw = () => width && draw(context, width, height, 4, 0);
			new ResizeObserver(fit).observe(element);
			fit();
			return k.loop((time, delta) => width && height && draw(context, width, height, time, delta));
		},
		/** Eases a number. Resolves when done. */
		tween({ from = 0, to = 1, ms = 600, curve = ease.out, step }) {
			if (REDUCED) {
				step(to);
				return Promise.resolve();
			}
			return new Promise((resolve) => {
				const begin = performance.now();
				const tick = (now) => {
					const t = clamp((now - begin) / ms);
					step(lerp(from, to, curve(t)));
					if (t < 1) requestAnimationFrame(tick);
					else resolve();
				};
				requestAnimationFrame(tick);
			});
		},
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, REDUCED ? 0 : ms)),
	};
	new IntersectionObserver((entries) => {
		onScreen = entries.at(-1).isIntersecting;
		if (onScreen) for (const start of [...watchers]) start();
	}).observe(root);
	return k;
};

/** Starts one section. A section that is not on the page is skipped. */
export const start = (id, mount) => {
	const root = document.querySelector(`[data-section="${id}"]`);
	if (root) mount(createKit(root));
};
