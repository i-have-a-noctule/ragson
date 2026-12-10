import type { Contender } from "./experiment-types";

export const contenderById = (contenders: readonly Contender[]) =>
	new Map(contenders.map((contender) => [contender.contender_id, contender]));

/** Each report row with its contender; a row whose contender is gone is left out. */
export function rowsWithContenders<Row extends { contender_id: string }>(
	rows: readonly Row[],
	contenders: readonly Contender[],
): (Row & { contender: Contender })[] {
	const byId = contenderById(contenders);
	return rows.flatMap((row) => {
		const contender = byId.get(row.contender_id);
		return contender ? [{ ...row, contender }] : [];
	});
}
