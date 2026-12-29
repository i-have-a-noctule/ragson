import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PlusIcon, RotateCcwIcon, ScaleIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useEvaluators } from "../api/evaluator-queries";
import { useJudgePrompts } from "../api/judge-prompt-queries";
import type { EvalsSearch } from "../model/evals-search";
import {
	chosenMetricOf,
	type Metric,
	metricGroupsOf,
	metricOfEvaluator,
} from "../model/metrics";
import { MetricDetail } from "./MetricDetail";
import { MetricList } from "./MetricList";

interface EvalsPageProps {
	search: EvalsSearch;
	/** The metrics that Ragson measures by itself; the route passes them in because experiments depends on this feature. */
	measuredMetrics: readonly Metric[];
	/** The drawer that explains one measured metric in full. */
	explainer: ReactNode;
}

/** Level 1: every metric in one list by who gives the score, beside how the chosen one works. */
export function EvalsPage({
	search,
	measuredMetrics,
	explainer,
}: EvalsPageProps) {
	const navigate = useNavigate();
	const evaluators = useEvaluators();
	const judgePrompts = useJudgePrompts();
	const isPending = evaluators.isPending || judgePrompts.isPending;
	const loadError = evaluators.error ?? judgePrompts.error;
	const metrics = [
		...measuredMetrics,
		...(evaluators.data?.evaluators ?? []).map(metricOfEvaluator),
	];
	const groups = metricGroupsOf(metrics).filter(
		(group) =>
			group.metrics.length > 0 ||
			(group.scorer === "written_by_you" && evaluators.isSuccess),
	);
	const chosen = chosenMetricOf(metrics, search.metric ?? search.explain);
	const isReworded =
		judgePrompts.data?.some(
			(prompt) => prompt.criterion === chosen?.id && prompt.is_edited,
		) ?? false;

	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScaleIcon}
				title="Evals"
				titleId="evals-title"
				description="A metric is one score that Ragson gives to an answer. Choose one to see how it works."
				actions={
					<Button asChild variant="primary">
						<Link to="/evals/new">
							<PlusIcon size={14} aria-hidden="true" />
							New metric
						</Link>
					</Button>
				}
			/>
			{loadError && (
				<Alert>
					<span>
						{`Some metrics did not load. ${messageOf(loadError, "The server gave no reason.")}`}
					</span>
					<Button
						type="button"
						variant="quiet"
						onClick={() => {
							void evaluators.refetch();
							void judgePrompts.refetch();
						}}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Try again
					</Button>
				</Alert>
			)}
			{isPending && (
				<Loader size="page" motion="pulse" label="Loading the metrics" />
			)}
			{!isPending && chosen && (
				<div className="evals-metrics">
					<MetricList
						groups={groups}
						count={metrics.length}
						chosenId={chosen.id}
						onChoose={(metric) =>
							void navigate({
								to: "/evals",
								search: { metric },
								replace: true,
								resetScroll: false,
							})
						}
					/>
					<MetricDetail metric={chosen} isReworded={isReworded} />
				</div>
			)}
			{explainer}
		</div>
	);
}
