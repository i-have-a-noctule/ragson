import { createFileRoute } from "@tanstack/react-router";
import {
	EvalsPage,
	evalsSearchSchema,
	evaluatorsQueryOptions,
	judgePromptsQueryOptions,
} from "@/features/evaluators";
import { EvalsMetricExplainer, MEASURED_METRICS } from "@/features/experiments";

export const Route = createFileRoute("/evals/")({
	validateSearch: evalsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
		void queryClient.prefetchQuery(judgePromptsQueryOptions());
	},
	component: EvalsRoute,
});

function EvalsRoute() {
	const search = Route.useSearch();
	return (
		<EvalsPage
			search={search}
			measuredMetrics={MEASURED_METRICS}
			explainer={
				<EvalsMetricExplainer
					metric={search.metric}
					explained={search.explain}
				/>
			}
		/>
	);
}
