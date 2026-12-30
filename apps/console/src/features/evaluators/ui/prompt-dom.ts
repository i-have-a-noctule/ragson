import { type PromptSegment, variableLabel } from "../model/prompt-variables";

export const VARIABLE_CLASS = "prompt-variable";

export interface TextRange {
	start: number;
	end: number;
}

function variableNode(segment: Extract<PromptSegment, { kind: "variable" }>) {
	const node = document.createElement("span");
	node.className = VARIABLE_CLASS;
	node.contentEditable = "false";
	node.dataset.raw = segment.raw;
	if (!segment.isKnown) node.dataset.unknown = "";
	node.textContent = variableLabel(segment.name);
	return node;
}

/** Draws a prompt in the editor: text nodes, and one solid chip for each variable. */
export function drawPrompt(
	root: HTMLElement,
	segments: readonly PromptSegment[],
) {
	const last = segments.at(-1);
	// The caret needs a place after a chip or an empty last line; the browser gives none by itself.
	const needsEnd = last?.kind === "variable" || last?.text.endsWith("\n");
	root.replaceChildren(
		...segments.map((segment) =>
			segment.kind === "text"
				? document.createTextNode(segment.text)
				: variableNode(segment),
		),
		...(needsEnd ? [document.createElement("br")] : []),
	);
}

/** The prompt that the editor shows, with each chip as its raw text. */
export function promptOf(node: Node): string {
	if (node instanceof Text) return node.data;
	if (node instanceof HTMLElement && node.dataset.raw !== undefined)
		return node.dataset.raw;
	if (node instanceof HTMLBRElement) return node.nextSibling ? "\n" : "";
	return Array.from(node.childNodes, promptOf).join("");
}

function offsetOf(root: HTMLElement, node: Node, offset: number): number {
	const range = document.createRange();
	range.setStart(root, 0);
	range.setEnd(node, offset);
	const before = document.createElement("div");
	// The end mark keeps a line break before the caret from reading as the last one.
	before.append(range.cloneContents(), "|");
	return promptOf(before).length - 1;
}

/** The selection as positions in the prompt text, or null when it is outside the editor. */
export function selectedRange(root: HTMLElement): TextRange | null {
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return null;
	const range = selection.getRangeAt(0);
	if (
		!root.contains(range.startContainer) ||
		!root.contains(range.endContainer)
	)
		return null;
	return {
		start: offsetOf(root, range.startContainer, range.startOffset),
		end: offsetOf(root, range.endContainer, range.endOffset),
	};
}

export function placeCaret(root: HTMLElement, position: number) {
	const range = document.createRange();
	let left = position;
	const target = Array.from(root.childNodes).find((node) => {
		const length = promptOf(node).length;
		if (node instanceof Text ? left <= length : left === 0) return true;
		left -= length;
		return false;
	});
	if (target instanceof Text) range.setStart(target, left);
	else if (target) range.setStartBefore(target);
	else {
		range.selectNodeContents(root);
		range.collapse(false);
	}
	range.collapse(true);
	const selection = window.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
}
