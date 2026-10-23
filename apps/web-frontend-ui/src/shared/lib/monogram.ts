const MONOGRAM_LENGTH = 2;

export function monogramOf(name: string): string {
	const letters = name.replace(/[^\p{L}\p{N}]/gu, "");
	if (!letters) return "?";
	return `${letters[0].toUpperCase()}${letters.slice(1, MONOGRAM_LENGTH).toLowerCase()}`;
}
