/**
 * The small Markdown subset answers use: paragraphs, bullet and numbered lists, bold text and
 * bracketed source citations. Anything else stays plain text, so no answer renders as markup.
 */
export type InlineSegment =
	| { kind: "text"; text: string }
	| { kind: "bold"; text: string }
	| { kind: "citation"; text: string };

export type AnswerBlock =
	| { kind: "paragraph"; segments: InlineSegment[] }
	| { kind: "list"; ordered: boolean; items: InlineSegment[][] };

const INLINE_PATTERN = /\*\*([^*]+)\*\*|\[([^\]\s][^\]]*\.[a-z0-9]+)\]/gi;
const BULLET_PATTERN = /^\s*[-*]\s+(.*)$/;
const NUMBERED_PATTERN = /^\s*\d+[.)]\s+(.*)$/;

export function inlineSegments(line: string): InlineSegment[] {
	const segments: InlineSegment[] = [];
	let cursor = 0;
	for (const match of line.matchAll(INLINE_PATTERN)) {
		const start = match.index ?? 0;
		if (start > cursor)
			segments.push({ kind: "text", text: line.slice(cursor, start) });
		if (match[1] !== undefined) segments.push({ kind: "bold", text: match[1] });
		else segments.push({ kind: "citation", text: match[2] ?? "" });
		cursor = start + match[0].length;
	}
	if (cursor < line.length)
		segments.push({ kind: "text", text: line.slice(cursor) });
	return segments;
}

export function answerBlocks(markdown: string): AnswerBlock[] {
	const blocks: AnswerBlock[] = [];
	let paragraph: string[] = [];
	const closeParagraph = () => {
		if (paragraph.length === 0) return;
		blocks.push({
			kind: "paragraph",
			segments: inlineSegments(paragraph.join(" ")),
		});
		paragraph = [];
	};
	for (const line of markdown.split("\n")) {
		const bullet = BULLET_PATTERN.exec(line);
		const numbered = bullet ? null : NUMBERED_PATTERN.exec(line);
		const item = bullet?.[1] ?? numbered?.[1];
		if (item !== undefined) {
			closeParagraph();
			const ordered = numbered !== null;
			const last = blocks.at(-1);
			if (last?.kind === "list" && last.ordered === ordered)
				last.items.push(inlineSegments(item));
			else
				blocks.push({ kind: "list", ordered, items: [inlineSegments(item)] });
			continue;
		}
		if (line.trim() === "") closeParagraph();
		else paragraph.push(line.trim());
	}
	closeParagraph();
	return blocks;
}
