import type { EvenBand, RivalrySummary } from "./experiment-types";

// Mirrors QUALITY_MARGIN in ragson_server.application.experiment_reports.tournament.
export const QUALITY_MARGIN = 0.1;

export type PairingResult = "win" | "loss" | "even";

/**
 * A clear win or loss only outside the even band the report sends, so a 15 to 14 split never
 * reads as a win and the server's standings agree with the cell.
 */
export function pairingResultOf(
	winRate: number,
	evenBand: EvenBand,
): PairingResult {
	if (winRate > evenBand.high) return "win";
	if (winRate < evenBand.low) return "loss";
	return "even";
}

/** What one win-rate cell shows: the share of judged cases the row contender takes. */
export interface PairingRecord {
	winRate: number;
	shared: number;
	notJudged: number;
	evenBand: EvenBand;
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
			// From the counts: 1 - 0.55 is a little under 0.45, which is outside the even band.
			winRate: isRowFirst
				? rivalry.win_rate
				: (rivalry.second_wins + rivalry.even / 2) / rivalry.shared,
			shared: rivalry.shared,
			notJudged: rivalry.not_judged,
			evenBand: rivalry.even_band,
		};
	}
	return null;
}
