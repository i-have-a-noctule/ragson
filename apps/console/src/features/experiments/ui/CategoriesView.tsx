import type { UseQueryResult } from "@tanstack/react-query";
import { categoryLabel } from "@/features/testsets";
import { formatPercent } from "@/shared/lib/format";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import {
	GaugeIcon,
	Grid3x3Icon,
	InfoIcon,
	LayoutGridIcon,
} from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import { Meter, Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	bestInRow,
	CATEGORY_METRIC_COLUMNS,
	type CategoryRow,
	categoryEvaluatorColumns,
	categoryMatrix,
	categoryMetricColumn,
	categoryWinRates,
	defaultCategoryMetricOf,
} from "../model/category-comparison";
import { evaluatorsOf } from "../model/custom-metrics";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import type { Experiment, ExperimentReport } from "../model/experiment-types";
import {
	formatColumnValue,
	isUnitInterval,
	type ScoreboardColumn,
} from "../model/scoreboard-columns";
import { ReportGate } from "./ReportGate";

function CategoryMatrix({
	experiment,
	names,
	rows,
	label,
	direction,
	format,
	hasMeter,
}: {
	experiment: Experiment;
	names: ReadonlyMap<string, string>;
	rows: readonly CategoryRow[];
	label: string;
	direction: ScoreboardColumn["direction"];
	format: (value: number) => string;
	hasMeter: boolean;
}) {
	return (
		<Table variant="matrix" containerClassName="table-scroll-capped">
			<caption className="sr-only">{label}</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={LayoutGridIcon}>
						Category
					</TableHead>
					{experiment.contenders.map((contender) => (
						<TableHead
							key={contender.contender_id}
							scope="col"
							title={names.get(contender.contender_id)}
						>
							<span className="matrix-column-name">
								{names.get(contender.contender_id)}
							</span>
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{rows.map((row) => {
					const best = bestInRow(row, direction);
					return (
						<TableRow key={row.category}>
							<TableHead scope="row">{categoryLabel(row.category)}</TableHead>
							{experiment.contenders.map((contender) => {
								const value = row.cells[contender.contender_id] ?? null;
								const isBest = best === contender.contender_id;
								if (value === null)
									return (
										<TableCell key={contender.contender_id}>
											<span className="muted">n/a</span>
										</TableCell>
									);
								return (
									<TableCell key={contender.contender_id}>
										<span
											className={
												hasMeter ? "experiment-meter-cell" : "metric-value"
											}
											data-best={isBest || undefined}
										>
											{hasMeter && (
												<Meter
													fraction={value}
													label={format(value)}
													isBest={isBest}
												/>
											)}
											<span className="mc-mono">{format(value)}</span>
										</span>
									</TableCell>
								);
							})}
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	);
}

interface CategoriesViewProps {
	experiment: Experiment;
	reportQuery: UseQueryResult<ExperimentReport>;
	names: ReadonlyMap<string, string>;
	metric: string | undefined;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}

export function CategoriesView({
	experiment,
	reportQuery,
	names,
	metric,
	onExplain,
	onSearch,
}: CategoriesViewProps) {
	const evaluatorColumns = categoryEvaluatorColumns(evaluatorsOf(experiment));
	const metricColumn = categoryMetricColumn(
		metric,
		defaultCategoryMetricOf(experiment),
		evaluatorColumns,
	);
	const metricRows = categoryMatrix(experiment, metricColumn.metric);
	if (metricRows.length === 0)
		return (
			<EmptyState icon={LayoutGridIcon} title="This test set has no categories">
				Give the test set cases a category to compare the contenders per
				category.
			</EmptyState>
		);
	const isTournament = experiment.contenders.length > 1;
	return (
		<PanelGrid label="Categories">
			<Panel
				icon={GaugeIcon}
				title={`${metricColumn.label} per category`}
				titleId="experiment-category-metric-title"
				aside={
					<span className="category-metric-picker">
						<Label htmlFor="experiment-category-metric" icon={GaugeIcon}>
							Metric
						</Label>
						<Select
							value={metricColumn.metric}
							onValueChange={(nextMetric) => onSearch({ metric: nextMetric })}
						>
							<SelectTrigger id="experiment-category-metric">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectLabel>Scoreboard</SelectLabel>
									{CATEGORY_METRIC_COLUMNS.map((scoreColumn) => (
										<SelectItem key={scoreColumn.id} value={scoreColumn.metric}>
											{scoreColumn.label}
										</SelectItem>
									))}
								</SelectGroup>
								{evaluatorColumns.length > 0 && (
									<SelectGroup>
										<SelectLabel>Evaluators</SelectLabel>
										{evaluatorColumns.map((scoreColumn) => (
											<SelectItem
												key={scoreColumn.id}
												value={scoreColumn.metric}
											>
												{scoreColumn.label}
											</SelectItem>
										))}
									</SelectGroup>
								)}
							</SelectContent>
						</Select>
						<IconButton
							icon={InfoIcon}
							label={`How ${metricColumn.label} works`}
							onClick={() => onExplain(metricColumn.metric)}
						/>
					</span>
				}
			>
				<CategoryMatrix
					experiment={experiment}
					names={names}
					rows={metricRows}
					label={`${metricColumn.label} per category and contender`}
					direction={metricColumn.direction}
					format={(value) => formatColumnValue(metricColumn, value)}
					hasMeter={isUnitInterval(metricColumn)}
				/>
				<p className="hint">
					{metricColumn.description} Violet is the best contender of a category.
				</p>
			</Panel>
			{isTournament && (
				<Panel
					icon={Grid3x3Icon}
					title="Win rate per category"
					titleId="experiment-category-win-rate-title"
				>
					<ReportGate query={reportQuery} label="Loading the win rates">
						{(report) => (
							<CategoryMatrix
								experiment={experiment}
								names={names}
								rows={categoryWinRates(report)}
								label="Average win rate per category and contender"
								direction="higher"
								format={formatPercent}
								hasMeter
							/>
						)}
					</ReportGate>
					<p className="hint">
						The average win rate against every other contender, on the cases of
						that category only.
					</p>
				</Panel>
			)}
		</PanelGrid>
	);
}
