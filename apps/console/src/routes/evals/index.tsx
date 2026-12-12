import { createFileRoute } from "@tanstack/react-router";
import {
	EvalsPage,
	evalsSearchSchema,
	evaluatorsQueryOptions,
} from "@/features/evaluators";
import { MetricCatalog } from "@/features/experiments";

export const Route = createFileRoute("/evals/")({
	validateSearch: evalsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: EvalsRoute,
});

function EvalsRoute() {
	const search = Route.useSearch();
	return (
		<EvalsPage
			search={search}
			metrics={<MetricCatalog explained={search.explain ?? null} />}
		/>
	);
}
