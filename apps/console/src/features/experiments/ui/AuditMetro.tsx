import type { KeyboardEvent } from "react";
import { formatPercent } from "@/shared/lib/format";
import { AlertIcon, ClockIcon } from "@/shared/ui/icons";
import type { AuditStage } from "../model/experiment-types";
import {
	formatAmount,
	metroRows,
	runClock,
	stageFlow,
	stageLabel,
	stationTone,
} from "../model/run-audit";
import { formatStageTime } from "../model/stage-latency";

const ROW_HEIGHT = 76;
const FIRST_STATION_X = 22;
const BRANCH_GAP = 36;
const STATION_RADIUS = 7;
const SELECTED_RADIUS = 9;
const SELECTED_HALO_RADIUS = 16;
// A step under this share of the run still gets a visible sliver on the clock.
const MINIMUM_CLOCK_SHARE = 0.004;

interface AuditMetroProps {
	stages: readonly AuditStage[];
	question: string;
	selected: number;
	onSelect: (index: number) => void;
}

function RunClockBar({
	stages,
	selected,
}: {
	stages: readonly AuditStage[];
	selected: number;
}) {
	const clock = runClock(stages);
	if (clock.totalMilliseconds === 0) return null;
	return (
		<div className="audit-clock">
			<span className="audit-clock-label">
				<ClockIcon size={14} aria-hidden="true" />
				Run clock · {formatStageTime(clock.totalMilliseconds)}
			</span>
			<div
				className="audit-clock-bar"
				role="img"
				aria-label={clock.segments
					.map(
						(segment) =>
							`${stageLabel(stages[segment.stageIndexes[0]])} ${formatStageTime(segment.milliseconds)}`,
					)
					.join(", ")}
			>
				{clock.segments.map((segment) => (
					<span
						key={segment.key}
						data-tone={segment.tone}
						data-selected={segment.stageIndexes.includes(selected) || undefined}
						style={{
							flexGrow: Math.max(
								segment.milliseconds,
								clock.totalMilliseconds * MINIMUM_CLOCK_SHARE,
							),
						}}
						title={`${segment.stageIndexes.map((index) => stageLabel(stages[index])).join(" + ")} · ${formatStageTime(segment.milliseconds)}`}
					/>
				))}
			</div>
			<p className="audit-clock-note">
				Model calls take {formatPercent(clock.modelShare)} of the time
			</p>
		</div>
	);
}

/** The run as a metro line: one station per step, parallel searches side by side. */
export function AuditMetro({
	stages,
	question,
	selected,
	onSelect,
}: AuditMetroProps) {
	const rows = metroRows(stages);
	const widestRow = Math.max(...rows.map((row) => row.length));
	const railWidth = FIRST_STATION_X * 2 + (widestRow - 1) * BRANCH_GAP;
	const height = rows.length * ROW_HEIGHT;
	const stationX = (column: number) => FIRST_STATION_X + column * BRANCH_GAP;
	const stationY = (row: number) => row * ROW_HEIGHT + ROW_HEIGHT / 2;

	const moveSelection = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
		event.preventDefault();
		const next = Math.min(
			stages.length - 1,
			Math.max(0, selected + (event.key === "ArrowDown" ? 1 : -1)),
		);
		onSelect(next);
		event.currentTarget
			.querySelector<HTMLButtonElement>(`[data-station="${next}"]`)
			?.focus();
	};

	return (
		<div className="audit-metro">
			<RunClockBar stages={stages} selected={selected} />
			<div
				className="audit-metro-map"
				role="listbox"
				aria-label="Steps of the run"
				tabIndex={-1}
				onKeyDown={moveSelection}
				style={{ "--metro-rail": `${railWidth}px` }}
			>
				<svg
					className="audit-metro-lines"
					width={railWidth}
					height={height}
					viewBox={`0 0 ${railWidth} ${height}`}
					aria-hidden="true"
				>
					{rows.slice(0, -1).flatMap((row, rowIndex) =>
						row.flatMap((_, column) =>
							rows[rowIndex + 1].map((next, nextColumn) => {
								const fromX = stationX(column);
								const toX = stationX(nextColumn);
								const fromY = stationY(rowIndex);
								const toY = stationY(rowIndex + 1);
								return (
									<path
										key={`${row[column]}-${next}`}
										className="audit-metro-line"
										data-tone={stationTone(stages[next])}
										d={`M${fromX},${fromY} C${fromX},${fromY + ROW_HEIGHT / 2} ${toX},${toY - ROW_HEIGHT / 2} ${toX},${toY}`}
									/>
								);
							}),
						),
					)}
					{rows.flatMap((row, rowIndex) =>
						row.map((index, column) => {
							const isSelected = index === selected;
							return (
								<g key={index}>
									{isSelected && (
										<circle
											className="audit-metro-halo"
											cx={stationX(column)}
											cy={stationY(rowIndex)}
											r={SELECTED_HALO_RADIUS}
										/>
									)}
									<circle
										className="audit-metro-station"
										data-tone={stationTone(stages[index])}
										cx={stationX(column)}
										cy={stationY(rowIndex)}
										r={isSelected ? SELECTED_RADIUS : STATION_RADIUS}
									/>
								</g>
							);
						}),
					)}
				</svg>
				{rows.map((row) => (
					<div key={row.join("+")} className="audit-metro-row">
						{row.map((index) => {
							const stage = stages[index];
							const flow = stageFlow(stages, index, question);
							return (
								<button
									key={index}
									type="button"
									role="option"
									aria-selected={index === selected}
									data-station={index}
									tabIndex={index === selected ? 0 : -1}
									className="audit-station"
									onClick={() => onSelect(index)}
								>
									<span className="audit-station-name">
										{stageLabel(stage)}
									</span>
									<span className="audit-station-meta">
										{stage.tool_error ? (
											<span className="audit-station-failed">
												<AlertIcon size={12} aria-hidden="true" />
												Failed
											</span>
										) : (
											<span>
												{formatAmount(flow.output.length, flow.outputUnit)}
											</span>
										)}
										{stage.latency_ms !== null &&
											stage.latency_ms !== undefined && (
												<span>{formatStageTime(stage.latency_ms)}</span>
											)}
									</span>
								</button>
							);
						})}
					</div>
				))}
			</div>
		</div>
	);
}
