import type { ScoringSwitches } from "./experiment-types";
import {
	METRICS_OUTSIDE_THE_SCOREBOARD_ORDER,
	metricLabelOf,
} from "./metric-displays";
import { isExplainedTopic, METRIC_EXPLAINERS } from "./metric-explainers";
import { MEAN_COLUMNS } from "./scoreboard-columns";
import { SCORING_SWITCHES } from "./scoring-switches";

type MetricSource = "Code" | "Judge" | "Embeddings" | "Local model";

const SWITCH_SOURCES: Record<keyof ScoringSwitches, MetricSource> = {
	judge: "Judge",
	context_similarity: "Embeddings",
	hallucination_check: "Local model",
};

/** The switch that turns a metric off; every metric that is not here is computed by code. */
const SWITCH_OF_METRIC = new Map<string, keyof ScoringSwitches>([
	["correctness_probability", "judge"],
	["answer_completeness", "judge"],
	["context_faithfulness", "judge"],
	["question_relevance", "judge"],
	["question_context_similarity", "context_similarity"],
	["over_refusal", "context_similarity"],
	["hallucinated_character_fraction", "hallucination_check"],
]);

export interface MetricCatalogRow {
	metric: string;
	label: string;
	summary: string;
	source: MetricSource;
	/** The calls that the metric needs; metrics of one source share them. */
	cost: string;
}

const FREE = "Free";

function catalogRow(metric: string): MetricCatalogRow {
	const scoringSwitch = SWITCH_OF_METRIC.get(metric);
	const switchInfo = SCORING_SWITCHES.find(({ key }) => key === scoringSwitch);
	return {
		metric,
		label: metricLabelOf(metric),
		summary: isExplainedTopic(metric) ? METRIC_EXPLAINERS[metric].summary : "",
		source: switchInfo ? SWITCH_SOURCES[switchInfo.key] : "Code",
		cost: switchInfo?.cost ?? FREE,
	};
}

export const METRIC_CATALOG: readonly MetricCatalogRow[] = [
	...MEAN_COLUMNS.map((scoreColumn) => scoreColumn.metric),
	...METRICS_OUTSIDE_THE_SCOREBOARD_ORDER,
].map(catalogRow);

export const isFreeMetric = (row: MetricCatalogRow): boolean =>
	row.cost === FREE;
