import type { components } from "@/shared/api/schema.gen";

type ConnectionState = components["schemas"]["ConnectionState"];
type ConnectionStatus = components["schemas"]["ConnectionStatus"];

/** The one set of words for connection health: sidebar lines, top bar LEDs and page pills. */
export const CONNECTION_STATE_LABELS: Record<ConnectionState, string> = {
	unverified: "Not tested",
	ok: "Working",
	degraded: "Partly working",
	failing: "Failing",
	locked: "Locked",
	unsupported: "Unsupported version",
};

const PROBLEM_STATES: ReadonlySet<ConnectionState> = new Set([
	"failing",
	"degraded",
	"unsupported",
]);

/** A connection in one of these states needs a fix before it can be relied on. */
export const isProblemState = (state: ConnectionState) =>
	PROBLEM_STATES.has(state);

const SHORT_ERROR_LENGTH = 160;

export interface CheckErrorSummary {
	summary: string;
	hasDetails: boolean;
}

export function summarizeCheckError(error: string): CheckErrorSummary {
	const trimmed = error.trim();
	const firstLine = trimmed.split("\n", 1)[0]?.trim() ?? "";
	const sentenceEnd = firstLine.indexOf(". ");
	const firstSentence =
		sentenceEnd > 0 ? firstLine.slice(0, sentenceEnd + 1) : firstLine;
	const summary =
		firstSentence.length > SHORT_ERROR_LENGTH
			? `${firstSentence.slice(0, SHORT_ERROR_LENGTH - 3).trimEnd()}...`
			: firstSentence;
	return { summary, hasDetails: summary !== trimmed };
}

/** The first failed check's error, shortened, for a connection that needs a fix. */
export function problemOf(status: ConnectionStatus): CheckErrorSummary | null {
	if (!isProblemState(status.state)) return null;
	const error = status.checks.find(
		(check) => !check.succeeded && check.error,
	)?.error;
	return error
		? summarizeCheckError(error)
		: { summary: CONNECTION_STATE_LABELS[status.state], hasDetails: false };
}
