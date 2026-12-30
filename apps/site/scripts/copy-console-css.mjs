/**
 * Copies the styles of the console that the results of the sample experiment use, so the landing shows the
 * real screens. Run it after a change to the results of the console or to src/landing/results:
 *
 *   node apps/site/scripts/copy-console-css.mjs
 *
 * It keeps each rule of apps/console/src/shared/styles whose classes the results use, in the order of
 * global.css, and nests all of them under the results window.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const SITE = new URL("../", import.meta.url);
const STYLES = new URL("../console/src/shared/styles/", SITE);
const RESULTS = new URL("src/landing/results/", SITE);
const OUTPUT = new URL("console.css", RESULTS);
const read = (url) => readFileSync(url, "utf8");
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The class names of the markup: every word of a class list, and each word with a hyphen in the modules. */
const markup = readdirSync(RESULTS)
	.filter((file) => file.endsWith(".js"))
	.map((file) => read(new URL(file, RESULTS)))
	.join("\n");
const listed = [...markup.matchAll(/(?:class=|className[:=] ?|scroll: )"([^"]*)"|"(btn [^"]*)"/g)].flatMap(([, list, button]) =>
	(list ?? button).split(/[^\w-]+/),
);
const used = new Set([...listed, ...(markup.match(/\b[a-z]+(?:-[a-z0-9]+)+\b/g) ?? [])]);

/** A style sheet as a list of { head, body } blocks; the body of an at-rule holds blocks too. */
const parse = (css) => {
	const blocks = [];
	let start = 0;
	let depth = 0;
	let open = 0;
	for (let i = 0; i < css.length; i++) {
		if (css[i] === ";" && depth === 0) start = i + 1;
		if (css[i] === "{" && depth++ === 0) open = i;
		if (css[i] === "}" && --depth === 0) {
			blocks.push({ head: css.slice(start, open).trim().replace(/\s+/g, " "), body: css.slice(open + 1, i).trim() });
			start = i + 1;
		}
	}
	return blocks;
};
const splitList = (list) => list.split(/,(?![^()]*\))/).map((item) => item.trim());
const GROUP = /:(is|where|has|not)\(([^()]*)\)/;
/** Whether the results can match a selector: all its classes are used, or one option of an :is() is. */
const matches = (selector) => {
	let rest = selector;
	for (let group = rest.match(GROUP); group; group = rest.match(GROUP))
		rest = rest.replace(group[0], group[1] === "not" || splitList(group[2]).some(matches) ? "" : ".not-used");
	return [...rest.matchAll(/\.([a-zA-Z][\w-]*)/g)].every(([, name]) => used.has(name));
};

const keyframes = new Map();
const keep = (blocks) =>
	blocks
		.map(({ head, body }) => {
			if (head.startsWith("@keyframes")) {
				keyframes.set(head.split(" ")[1], body);
				return "";
			}
			if (/^@(media|supports|container)/.test(head)) {
				const inside = keep(parse(body));
				return inside && `${head} {\n${inside}\n}`;
			}
			if (head.startsWith("@")) return "";
			const selectors = splitList(head).filter((selector) => /[.[]/.test(selector) && matches(selector));
			// The folds are native <details> here, so their open state is an attribute of its own.
			const native = selectors.map((selector) => selector.replace('.disclosure[data-state="open"]', ".disclosure[open]"));
			return native.length > 0 ? `${native.join(", ")} {\n${body}\n}` : "";
		})
		.filter(Boolean)
		.join("\n");

const files = [...read(new URL("global.css", STYLES)).matchAll(/@import "\.\/(.+?)"/g)].map(([, file]) => file).filter((file) => file !== "tokens.css");
const rules = files
	.map((file) => keep(parse(withoutComments(read(new URL(file, STYLES))))))
	.filter(Boolean)
	.join("\n");
const animations = [...keyframes].filter(([name]) => new RegExp(`animation[^;]*\\b${name}\\b`).test(rules));

/* The tokens that the rules read and landing.css does not define. */
const declarations = (css) =>
	new Map([...withoutComments(css).matchAll(/(--[\w-]+):\s*([^;{}]+);/g)].map(([, name, value]) => [name, value.replace(/\s+/g, " ")]));
const tokens = declarations(read(new URL("tokens.css", STYLES)));
const own = declarations(read(new URL("src/styles/landing.css", SITE)));
const needed = new Set();
const need = (css) => {
	for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
		if (needed.has(name) || own.has(name) || !tokens.has(name)) continue;
		needed.add(name);
		need(tokens.get(name));
	}
};
/* The part of base.css and index.css that the markup relies on. */
const BASE = `
font: var(--font-weight-regular) var(--text-body-sm) / var(--leading-body-sm) var(--font-ui);
letter-spacing: var(--tracking);
color: var(--text-body);
:is(h1, h2, h3, h4, h5, p, dl, dd, ol, ul) { margin: 0; font-weight: var(--font-weight-regular); }
:is(ol, ul) { padding: 0; list-style: none; }
:is(th, strong, b) { font-weight: var(--font-weight-medium); }
:is(button, input, select) { font: inherit; color: inherit; letter-spacing: inherit; }
button { padding: 0; border: 0; background: transparent; cursor: pointer; }
:is(code, pre) { font-family: var(--font-code); }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
`;
need(BASE + rules);
const values = [...tokens].filter(([name]) => needed.has(name)).map(([name, value]) => `${name}: ${value};`);

writeFileSync(
	OUTPUT,
	`/* Generated by scripts/copy-console-css.mjs from the styles of apps/console. Do not edit. */\n${animations.map(([name, body]) => `@keyframes ${name} {\n${body}\n}\n`).join("")}:where(.s-run) .result {\n${values.join("\n")}${BASE}${rules}\n}\n`,
);
