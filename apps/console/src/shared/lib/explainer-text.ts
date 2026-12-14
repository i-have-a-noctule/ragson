export function wrapWords(text: string, maxCharacters: number): string[] {
	const lines: string[] = [];
	let current = "";
	for (const word of text.split(" ")) {
		if (current && `${current} ${word}`.length > maxCharacters) {
			lines.push(current);
			current = word;
		} else {
			current = current ? `${current} ${word}` : word;
		}
	}
	if (current) lines.push(current);
	return lines;
}

export const clipText = (text: string, maxCharacters: number) =>
	text.length > maxCharacters ? `${text.slice(0, maxCharacters - 1)}…` : text;

export interface AnswerSegment {
	text: string;
	isCitation: boolean;
}

export interface AnswerLine {
	segments: AnswerSegment[];
	citedPaths: string[];
}

const ANSWER_TOKEN = /\[[^\]]+\][.,]?|[^\s[]+/g;
const CITED_PATH = /\[([^\]]+)\]/g;

// Wraps an answer whose [concept/paths] are citations, keeping each citation whole.
export function answerLines(
	answer: string,
	maxCharacters: number,
): AnswerLine[] {
	const tokens = answer.match(ANSWER_TOKEN) ?? [];
	const wrapped: string[][] = [];
	let current: string[] = [];
	let length = 0;
	for (const token of tokens) {
		const added = (current.length ? 1 : 0) + token.length;
		if (current.length && length + added > maxCharacters) {
			wrapped.push(current);
			current = [];
			length = 0;
		}
		length += (current.length ? 1 : 0) + token.length;
		current.push(token);
	}
	if (current.length) wrapped.push(current);
	return wrapped.map((line) => {
		const segments: AnswerSegment[] = [];
		line.forEach((token, index) => {
			const isCitation = token.startsWith("[");
			const text = (index ? " " : "") + token;
			const last = segments.at(-1);
			if (last && last.isCitation === isCitation) last.text += text;
			else segments.push({ text, isCitation });
		});
		const citedPaths = segments
			.filter((segment) => segment.isCitation)
			.flatMap((segment) =>
				[...segment.text.matchAll(CITED_PATH)].map((match) => match[1]),
			);
		return { segments, citedPaths };
	});
}
