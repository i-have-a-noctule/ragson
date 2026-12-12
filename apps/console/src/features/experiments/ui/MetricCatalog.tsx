import { useNavigate } from "@tanstack/react-router";
import { formatInt } from "@/shared/lib/format";
import { DataTable, type DataTableColumn } from "@/shared/ui/DataTable";
import { IconButton } from "@/shared/ui/IconButton";
import {
	CoinsIcon,
	CpuIcon,
	GaugeIcon,
	InfoIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import {
	isFreeMetric,
	METRIC_CATALOG,
	type MetricCatalogRow,
} from "../model/metric-catalog";
import { explainedTopicOf } from "../model/metric-explainers";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";

const METRIC_COLUMNS: DataTableColumn<MetricCatalogRow>[] = [
	{
		id: "name",
		header: "Metric",
		icon: TagIcon,
		fill: true,
		sortValue: (row) => row.label,
		cell: (row) => (
			<>
				<span className="data-table-name">{row.label}</span>
				<p className="data-table-meta" title={row.summary}>
					{row.summary}
				</p>
			</>
		),
	},
	{
		id: "source",
		header: "Computed by",
		icon: CpuIcon,
		sortValue: (row) => row.source,
		cell: (row) => row.source,
	},
	{
		id: "cost",
		header: "Cost",
		icon: CoinsIcon,
		sortValue: (row) => row.cost,
		cell: (row) => <span className="metric-cost">{row.cost}</span>,
	},
];

/** The Metrics tab of Evals: every score of an answer, what computes it and what it costs. */
export function MetricCatalog({ explained }: { explained: string | null }) {
	const navigate = useNavigate();
	const explain = (metric: string | undefined) =>
		void navigate({
			to: "/evals",
			search: { tab: "metrics", explain: metric },
		});
	return (
		<div className="evals-tab">
			<StatTiles label="Metric totals">
				<StatTile
					icon={GaugeIcon}
					label="Metrics"
					value={formatInt(METRIC_CATALOG.length)}
				/>
				<StatTile
					icon={CoinsIcon}
					label="Free"
					value={formatInt(METRIC_CATALOG.filter(isFreeMetric).length)}
				/>
			</StatTiles>
			<DataTable
				label="Metrics"
				columns={METRIC_COLUMNS}
				rows={[...METRIC_CATALOG]}
				rowKey={(row) => row.metric}
				rowLabel={(row) => row.label}
				status="success"
				empty={null}
				toolbar={
					<span className="hint">
						Metrics with the same paid cost share the same calls. Turn them off
						in New experiment.
					</span>
				}
				summary={`${formatInt(METRIC_CATALOG.length)} metrics`}
				rowActions={(row) => (
					<IconButton
						icon={InfoIcon}
						label={`How ${row.label} works`}
						onClick={() => explain(row.metric)}
					/>
				)}
			/>
			<MetricExplainerDrawer
				topic={explained === null ? null : explainedTopicOf(explained)}
				onTopicChange={explain}
				onClose={() => explain(undefined)}
			/>
		</div>
	);
}
