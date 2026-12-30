import { STOP_WORDS } from "./stop-words";

// These formulas mirror ragson_sdk.evaluation, so every number of a scene is computed from its sample.

const TOKEN = /[\p{L}\p{N}_]+/gu;
const CITATION = /\[([^[\]]*?[^[\]\s]\.[A-Za-z][A-Za-z0-9]{0,7})\]/g;
const TIME = /\b\d{1,2}:\d{2}\b/g;
const IDENTIFIER = /\b(?=[\w.-]*\d)[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)+\b/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;
const THOUSANDS = /^\d{1,3}(?:[.,]\d{3})+$/;
const PROPER_NAME = /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)*/g;
const SENTENCE_START = /(?:^|[.!?:]\s+|\n\s*)$/;
const MINIMUM_SENTENCE_WORDS = 3;

export const stripCitations = (text: string) => text.replace(CITATION, " ");
export const citedPaths = (text: string) => [
	...new Set([...text.matchAll(CITATION)].map((match) => match[1].trim())),
];
export const wordsOf = (text: string) => text.toLowerCase().match(TOKEN) ?? [];
export const isStopWord = (word: string) => STOP_WORDS.has(word.toLowerCase());
export const contentWords = (text: string) =>
	wordsOf(text).filter((word) => !STOP_WORDS.has(word));
export const sentencesOf = (text: string) =>
	stripCitations(text)
		.split(/(?<=[.!?])\s+|\n+/)
		.map((sentence) => sentence.replace(/\s+/g, " ").trim())
		.filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));

const normalNumber = (raw: string) =>
	THOUSANDS.test(raw) ? raw.replace(/[.,]/g, "") : raw.replace(/,/g, ".");

export function figuresOf(text: string): Set<string> {
	let rest = stripCitations(text).replace(/^\s*\d+[.)]\s+/gm, "");
	const times = rest.match(TIME) ?? [];
	rest = rest.replace(TIME, " ");
	const identifiers = (rest.match(IDENTIFIER) ?? []).map((item) =>
		item.toLowerCase(),
	);
	rest = rest.replace(IDENTIFIER, " ");
	return new Set([
		...times,
		...identifiers,
		...(rest.match(NUMBER) ?? []).map(normalNumber),
	]);
}

export function properNamesOf(text: string): Set<string> {
	const plain = stripCitations(text);
	return new Set(
		[...plain.matchAll(PROPER_NAME)]
			.filter((match) => !SENTENCE_START.test(plain.slice(0, match.index)))
			.map((match) => match[0]),
	);
}

export function unsupportedFigures(
	answer: string,
	question: string,
	passages: readonly string[],
) {
	const support = `${question}\n${passages.join("\n")}`;
	const known = figuresOf(support);
	const lowered = support.toLowerCase();
	return [
		...[...figuresOf(answer)].filter((figure) => !known.has(figure)),
		...[...properNamesOf(answer)].filter(
			(name) => !lowered.includes(name.toLowerCase()),
		),
	].sort();
}

export function tokenRecall(answer: string, expected: string) {
	const wanted = [...new Set(contentWords(expected))];
	const given = new Set(contentWords(stripCitations(answer)));
	const found = wanted.filter((word) => given.has(word));
	return {
		wanted,
		found,
		value: wanted.length ? found.length / wanted.length : null,
	};
}

export interface SentenceScore {
	sentence: string;
	words: string[];
	supported: number;
	/** Null when the sentence has fewer than three content words, so it is skipped. */
	value: number | null;
}

export function sentenceSupport(answer: string, passages: readonly string[]) {
	const vocabulary = new Set(contentWords(passages.join("\n")));
	const sentences: SentenceScore[] = sentencesOf(answer).map((sentence) => {
		const words = contentWords(sentence);
		const supported = words.filter((word) => vocabulary.has(word)).length;
		return {
			sentence,
			words,
			supported,
			value:
				words.length < MINIMUM_SENTENCE_WORDS ? null : supported / words.length,
		};
	});
	return {
		vocabulary,
		sentences,
		value: meanOf(
			sentences.flatMap(({ value }) => (value === null ? [] : [value])),
		),
	};
}

export function overlapOf(
	first: ReadonlySet<string>,
	second: ReadonlySet<string>,
) {
	const all = new Set([...first, ...second]);
	const shared = [...first].filter((figure) => second.has(figure));
	return {
		all: [...all],
		shared,
		value: all.size ? shared.length / all.size : null,
	};
}

export const meanOf = (values: readonly number[]): number | null =>
	values.length
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: null;

/** Linear interpolation between the two nearest ranks, as `_percentile` in the server's aggregation module. */
export function percentileOf(values: readonly number[], fraction: number) {
	const sorted = [...values].sort((a, b) => a - b);
	const position = fraction * (sorted.length - 1);
	const low = Math.floor(position);
	const lowValue = sorted[low];
	return (
		lowValue +
		(sorted[Math.min(low + 1, sorted.length - 1)] - lowValue) * (position - low)
	);
}
