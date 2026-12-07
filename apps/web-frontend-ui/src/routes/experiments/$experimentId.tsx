import { createFileRoute } from "@tanstack/react-router";

import {
	ExperimentDetailPage,
	experimentDetailSearchSchema,
	experimentQueryOptions,
} from "@/features/experiments";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import { parameterCatalogQueryOptions } from "@/features/strategies";

export const Route = createFileRoute("/experiments/$experimentId")({
	validateSearch: experimentDetailSearchSchema,
	loader: ({ context: { queryClient }, params: { experimentId } }) => {
		void queryClient.prefetchQuery(experimentQueryOptions(experimentId));
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(parameterCatalogQueryOptions());
	},
	component: ExperimentRoute,
});

function ExperimentRoute() {
	const { experimentId } = Route.useParams();
	return (
		<ExperimentDetailPage
			experimentId={experimentId}
			search={Route.useSearch()}
		/>
	);
}
