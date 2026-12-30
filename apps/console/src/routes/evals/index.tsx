import { createFileRoute } from "@tanstack/react-router";
import {
	EvalsPage,
	evaluatorsQueryOptions,
	judgePromptsQueryOptions,
} from "@/features/evaluators";
import { loopOfMetric, MEASURED_METRICS } from "@/features/experiments";

export const Route = createFileRoute("/evals/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
		void queryClient.prefetchQuery(judgePromptsQueryOptions());
	},
	component: EvalsRoute,
});

function EvalsRoute() {
	return <EvalsPage measuredMetrics={MEASURED_METRICS} loopOf={loopOfMetric} />;
}
