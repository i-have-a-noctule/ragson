export const CITATION_PATTERN = /\[([^\]\s]+\.md)\]/g;

const BOLD_PATTERN = /\*\*([^*\n]+)\*\*/g;
const BOLD_MARKER_LENGTH = 2;
const CITATION_BRACKET_LENGTH = 1;

export interface AnswerPiece {
	key: string;
	text: string;
	isCitation: boolean;
}

export interface AnswerSegment {
	key: string;
	isBold: boolean;
	pieces: AnswerPiece[];
}

interface MarkedSpan {
	offset: number;
	text: string;
	isMarked: boolean;
}

function markedSpans(
	text: string,
	pattern: RegExp,
	markerLength: number,
	startOffset: number,
): MarkedSpan[] {
	const spans: MarkedSpan[] = [];
	let cursor = startOffset;
	for (const [position, piece] of text
		.split(new RegExp(pattern.source))
		.entries()) {
		const isMarked = position % 2 === 1;
		if (piece || isMarked)
			spans.push({ offset: cursor, text: piece, isMarked });
		cursor += piece.length + (isMarked ? markerLength * 2 : 0);
	}
	return spans;
}

export function answerSegments(answer: string): AnswerSegment[] {
	return markedSpans(answer, BOLD_PATTERN, BOLD_MARKER_LENGTH, 0).map(
		(segment) => ({
			key: `segment-${segment.offset}`,
			isBold: segment.isMarked,
			pieces: markedSpans(
				segment.text,
				CITATION_PATTERN,
				CITATION_BRACKET_LENGTH,
				segment.offset + (segment.isMarked ? BOLD_MARKER_LENGTH : 0),
			).map((piece) => ({
				key: `piece-${piece.offset}`,
				text: piece.text,
				isCitation: piece.isMarked,
			})),
		}),
	);
}
