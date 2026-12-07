import { createFileRoute } from "@tanstack/react-router";

import {
	ExperimentsPage,
	experimentsQueryOptions,
	experimentsSearchSchema,
} from "@/features/experiments";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/experiments/")({
	validateSearch: experimentsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(experimentsQueryOptions());
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: ExperimentsRoute,
});

function ExperimentsRoute() {
	return <ExperimentsPage search={Route.useSearch()} />;
}
