/**
 * Answers cite each source as a bracketed path (the answer contract). Before an answer renders
 * as Markdown, each citation becomes a `citation:` link, which the answer view draws as a chip.
 */
const CITATION_PATTERN = /\[([^\]\s][^\]]*\.[a-z0-9]+)\](?!\()/gi;
const CODE_PATTERN = /(```[\s\S]*?```|`[^`\n]*`)/;
const CITATION_PROTOCOL = "citation:";

const linkedCitations = (prose: string) =>
	prose.replace(
		CITATION_PATTERN,
		(_citation, path: string) =>
			`[${path}](${CITATION_PROTOCOL}${encodeURIComponent(path)})`,
	);

/** Code keeps its brackets: the split puts every code span and fence at an odd position. */
export function withCitationLinks(text: string): string {
	return text
		.replaceAll("\r\n", "\n")
		.split(CODE_PATTERN)
		.map((part, position) =>
			position % 2 === 1 ? part : linkedCitations(part),
		)
		.join("");
}

export function citationPathOf(href: string | undefined): string | null {
	return href?.startsWith(CITATION_PROTOCOL)
		? decodeURIComponent(href.slice(CITATION_PROTOCOL.length))
		: null;
}
