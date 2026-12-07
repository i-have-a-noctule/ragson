import { createFileRoute } from "@tanstack/react-router";

import {
	executionDefaultsQueryOptions,
	NewExperimentPage,
	newExperimentSearchSchema,
} from "@/features/experiments";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/experiments/new")({
	validateSearch: newExperimentSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(executionDefaultsQueryOptions());
	},
	component: NewExperimentRoute,
});

function NewExperimentRoute() {
	return <NewExperimentPage search={Route.useSearch()} />;
}
