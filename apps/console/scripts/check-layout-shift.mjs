// Fails when a hover, focus, selected or changed style sets a property that moves other elements.
import { globSync, readFileSync } from "node:fs";

const STATE =
	/:(hover|focus(-visible|-within)?|active)\b|:has\(input:(checked|focus-visible)\)|\[(aria-(checked|pressed|selected|current)|data-(changed|selected|active|chosen))[^\]]*\]/g;
const MOVES_LAYOUT =
	/^(border(-(top|right|bottom|left|inline|block)(-(start|end))?)?(-width)?|padding(-.+)?|margin(-.+)?|(min-|max-)?(width|height)|font(-size|-weight)?|letter-spacing|gap)$/;
// Each one draws inside a fixed box or outside the flow, so it moves nothing.
const ALLOWED = new Set([
	'.step-tabs:has(li:nth-child(3)) .step-tab:not([aria-current="step"]) .step-tab-text',
	".step-dot[data-current] .step-dot-fill",
]);

const withoutComments = (css) =>
	css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
const lineAt = (css, position) => css.slice(0, position).split("\n").length;
const selectorsOf = (rule) =>
	rule
		.split(/,(?![^(]*\))/)
		.map((selector) => selector.trim().replace(/\s+/g, " "));
const movingPropertiesOf = (declarations) =>
	declarations
		.split(";")
		.map((declaration) => declaration.split(":")[0].trim())
		.filter((property) => MOVES_LAYOUT.test(property));

const movesNeighbours = (selector, selectors) => {
	const atRest = selector.replace(STATE, "");
	const isState = atRest !== selector;
	const isOutOfFlow = /::(before|after)$/.test(selector);
	const isSameAtRest = selectors.includes(atRest);
	return isState && !isOutOfFlow && !isSameAtRest && !ALLOWED.has(selector);
};

const problemsIn = (file) => {
	const css = withoutComments(readFileSync(file, "utf8"));
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((rule) => {
		const [, rawSelectors, declarations] = rule;
		const properties = movingPropertiesOf(declarations);
		if (properties.length === 0) return [];
		const selectors = selectorsOf(rawSelectors);
		const line = lineAt(css, rule.index + rawSelectors.search(/\S/));
		return selectors
			.filter((selector) => movesNeighbours(selector, selectors))
			.map(
				(selector) =>
					`${file}:${line} ${selector} sets ${properties.join(", ")}`,
			);
	});
};

const problems = globSync("src/shared/styles/**/*.css").flatMap(problemsIn);
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
	console.error(
		"A state must not move the layout (DESIGN.md section 4): use box-shadow or outline.",
	);
	process.exit(1);
}
