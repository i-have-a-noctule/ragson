const VISIBLE_EDGE_LENGTH = 4;
const MASK_CHARACTER = "•";

/** The token as the field shows it: the first 4 and last 4 characters, a dot for each one between. */
export function maskedToken(token: string): string {
	if (token.length <= VISIBLE_EDGE_LENGTH * 2)
		return MASK_CHARACTER.repeat(token.length);
	return `${token.slice(0, VISIBLE_EDGE_LENGTH)}${MASK_CHARACTER.repeat(
		token.length - VISIBLE_EDGE_LENGTH * 2,
	)}${token.slice(-VISIBLE_EDGE_LENGTH)}`;
}

export interface TokenEdit {
	token: string;
	caret: number;
}

/**
 * The real token after an edit of the masked field. The mask keeps one character per token
 * character, so the text after the caret is the unchanged end of the token, and the text before
 * the edit is its unchanged start: only what lies between came from the keyboard or a paste.
 */
export function editedToken(
	previousToken: string,
	nextDisplay: string,
	caret: number,
): TokenEdit {
	const previousDisplay = maskedToken(previousToken);
	const unchangedEnd = Math.min(
		nextDisplay.length - caret,
		previousToken.length,
	);
	const prefixLimit = Math.min(caret, previousToken.length - unchangedEnd);
	let unchangedStart = 0;
	while (
		unchangedStart < prefixLimit &&
		previousDisplay[unchangedStart] === nextDisplay[unchangedStart]
	)
		unchangedStart += 1;
	const typed = nextDisplay.slice(unchangedStart, caret);
	return {
		token: `${previousToken.slice(0, unchangedStart)}${typed}${previousToken.slice(
			previousToken.length - unchangedEnd,
		)}`,
		caret,
	};
}
