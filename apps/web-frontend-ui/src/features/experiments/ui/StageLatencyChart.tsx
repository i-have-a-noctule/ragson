import {
	formatStageTime,
	LATENCY_GROUPS,
	type StageLatency,
	totalMilliseconds,
} from "../model/stage-latency";

export interface StageLatencyRow {
	contenderId: string;
	number: number;
	label: string;
	stages: readonly StageLatency[];
}

// Below this share of the longest bar a segment is too narrow for its number; its tooltip has it.
const LABEL_MINIMUM_SHARE = 0.07;

/**
 * The mean time of each pipeline stage per contender, as one stacked bar per row on a shared
 * scale. Each segment prints its time inside, and the total sits at the end of the row.
 */
export function StageLatencyChart({
	rows,
}: {
	rows: readonly StageLatencyRow[];
}) {
	const longest = Math.max(
		1,
		...rows.map((row) => totalMilliseconds(row.stages)),
	);
	const shownGroups = LATENCY_GROUPS.filter((group) =>
		rows.some((row) => row.stages.some((stage) => stage.group === group.id)),
	);
	return (
		<div className="stage-latency">
			<ul className="stage-latency-rows" aria-label="Latency by stage">
				{rows.map((row) => {
					const total = totalMilliseconds(row.stages);
					const description = row.stages
						.map(
							(stage) =>
								`${stage.label} ${formatStageTime(stage.milliseconds)}`,
						)
						.join(", ");
					return (
						<li
							key={row.contenderId}
							className="stage-latency-row"
							aria-label={`${row.number}. ${row.label}: ${formatStageTime(total)} in total. ${description}.`}
						>
							<span className="stage-latency-label" title={row.label}>
								<span className="stage-latency-number">{row.number}</span>
								{row.label}
							</span>
							<span className="stage-latency-track" aria-hidden="true">
								{row.stages.map((stage) => {
									const share = stage.milliseconds / longest;
									return (
										<span
											key={stage.group}
											className="stage-latency-segment"
											data-group={stage.group}
											style={{ width: `${share * 100}%` }}
											title={`${stage.label}: ${formatStageTime(stage.milliseconds)}`}
										>
											{share >= LABEL_MINIMUM_SHARE &&
												formatStageTime(stage.milliseconds)}
										</span>
									);
								})}
							</span>
							<span className="stage-latency-total">
								{total > 0 ? formatStageTime(total) : "No answers"}
							</span>
						</li>
					);
				})}
			</ul>
			<ul className="stage-latency-legend" aria-label="Stages">
				{shownGroups.map((group) => (
					<li key={group.id} data-group={group.id}>
						<span className="stage-latency-swatch" aria-hidden="true" />
						{group.label}
					</li>
				))}
			</ul>
		</div>
	);
}
