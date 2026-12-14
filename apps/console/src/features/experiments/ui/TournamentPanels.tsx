import { formatPercent } from "@/shared/lib/format";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { Contender, RivalrySummary } from "../model/experiment-types";
import {
	type PairingRecord,
	type PairingResult,
	pairingRecordOf,
	pairingResultOf,
} from "../model/win-rate-matrix";

const PERCENT = 100;
const TINT_BASE_PERCENT = 14;
const TINT_RANGE_PERCENT = 60;

const RESULT_WORDS: Record<PairingResult, string> = {
	win: "wins",
	loss: "loses",
	even: "is even",
};

/** Violet only for a clear win, stronger further from even; a loss or an even pairing stays neutral. */
const cellTint = ({ winRate, evenBand }: PairingRecord) => {
	if (pairingResultOf(winRate, evenBand) !== "win")
		return "var(--surface-raised)";
	const strength = Math.round(
		TINT_BASE_PERCENT + Math.abs(winRate - 0.5) * 2 * TINT_RANGE_PERCENT,
	);
	return `color-mix(in srgb, var(--accent-brand) ${strength}%, transparent)`;
};

export function WinRateMatrix({
	contenders,
	rivalries,
	names,
	onOpenDuel,
}: {
	contenders: readonly Contender[];
	rivalries: readonly RivalrySummary[];
	names: ReadonlyMap<string, string>;
	onOpenDuel: (firstId: string, secondId: string) => void;
}) {
	const nameOf = (contender: Contender) =>
		names.get(contender.contender_id) ?? "";
	return (
		<Table variant="matrix" containerClassName="win-rate-matrix">
			<caption className="sr-only">
				Share of cases the row contender wins against the column contender
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col">Row against column</TableHead>
					{contenders.map((contender) => (
						<TableHead
							key={contender.contender_id}
							scope="col"
							title={nameOf(contender)}
						>
							<span className="win-rate-column-name">{nameOf(contender)}</span>
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{contenders.map((row) => (
					<TableRow key={row.contender_id}>
						<TableHead scope="row" className="win-rate-row-label">
							<span className="win-rate-row-name">{nameOf(row)}</span>
						</TableHead>
						{contenders.map((column) => {
							if (row.contender_id === column.contender_id)
								return (
									<TableCell key={column.contender_id}>
										<span className="win-rate-diagonal" aria-hidden="true" />
									</TableCell>
								);
							const record = pairingRecordOf(
								rivalries,
								row.contender_id,
								column.contender_id,
							);
							if (record === null)
								return (
									<TableCell key={column.contender_id}>
										<span className="win-rate-empty">No shared cases</span>
									</TableCell>
								);
							const pairing = pairingResultOf(record.winRate, record.evenBand);
							const notJudgedNote = record.notJudged
								? ` ${record.notJudged} not judged.`
								: "";
							return (
								<TableCell key={column.contender_id}>
									<button
										type="button"
										className="win-rate-cell"
										data-result={pairing}
										style={{ "--cell-tint": cellTint(record) }}
										title={notJudgedNote.trim() || undefined}
										aria-label={`${nameOf(row)} against ${nameOf(column)}: ${RESULT_WORDS[pairing]}, ${formatPercent(record.winRate)} of ${record.shared} cases.${notJudgedNote} Open the cases.`}
										onClick={() =>
											onOpenDuel(row.contender_id, column.contender_id)
										}
									>
										{Math.round(record.winRate * PERCENT)}%
										{pairing === "even" && (
											<span className="win-rate-even">even</span>
										)}
									</button>
								</TableCell>
							);
						})}
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
