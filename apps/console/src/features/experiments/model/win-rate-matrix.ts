import type { RivalrySummary } from "./experiment-types";

// Mirrors QUALITY_MARGIN in ragson_server.application.experiment_reports.tournament.
export const QUALITY_MARGIN = 0.1;
/** A win rate this close to an even split is a draw: neither contender is clearly better. */
export const EVEN_WIN_RATE_BAND = 0.05;

export type PairingResult = "win" | "loss" | "even";

/** A clear win or loss only outside the even band, so a 15 to 14 split never reads as a win. */
export function pairingResultOf(winRate: number): PairingResult {
	if (winRate > 0.5 + EVEN_WIN_RATE_BAND) return "win";
	if (winRate < 0.5 - EVEN_WIN_RATE_BAND) return "loss";
	return "even";
}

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
