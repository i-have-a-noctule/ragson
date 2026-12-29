import { createFileRoute } from "@tanstack/react-router";
import {
	evaluatorsQueryOptions,
	judgePromptsQueryOptions,
	MetricPage,
	metricSearchSchema,
} from "@/features/evaluators";
import { EvalsMetricExplainer, MEASURED_METRICS } from "@/features/experiments";

export const Route = createFileRoute("/evals/$metricId/")({
	validateSearch: metricSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
		void queryClient.prefetchQuery(judgePromptsQueryOptions());
	},
	component: MetricRoute,
});

function MetricRoute() {
	const { metricId } = Route.useParams();
	return (
		<MetricPage
			metricId={metricId}
			measuredMetrics={MEASURED_METRICS}
			explainer={
				<EvalsMetricExplainer
					metricId={metricId}
					explained={Route.useSearch().explain}
				/>
			}
		/>
	);
}
