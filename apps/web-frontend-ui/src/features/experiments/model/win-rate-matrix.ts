import type { RivalrySummary } from "./experiment-types";

/** What one win-rate cell shows: the share of judged cases the row contender takes. */
export interface PairingRecord {
	winRate: number;
	shared: number;
	notJudged: number;
}

/**
 * The record of the row contender against the column contender. The report keeps each pairing
 * once, so the reverse cell reads it from the other side: an even case counts half either way.
 */
export function pairingRecordOf(
	rivalries: readonly RivalrySummary[],
	rowContenderId: string,
	columnContenderId: string,
): PairingRecord | null {
	for (const rivalry of rivalries) {
		if (rivalry.win_rate === null) continue;
		const isRowFirst =
			rivalry.first_contender_id === rowContenderId &&
			rivalry.second_contender_id === columnContenderId;
		const isRowSecond =
			rivalry.first_contender_id === columnContenderId &&
			rivalry.second_contender_id === rowContenderId;
		if (!isRowFirst && !isRowSecond) continue;
		return {
			winRate: isRowFirst ? rivalry.win_rate : 1 - rivalry.win_rate,
			shared: rivalry.shared,
			notJudged: rivalry.not_judged,
		};
	}
	return null;
}
