import { createFileRoute } from "@tanstack/react-router";

import { NewDatasetPage, newDatasetSearchSchema } from "@/features/datasets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/datasets/new")({
	validateSearch: newDatasetSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: NewDatasetRoute,
});

function NewDatasetRoute() {
	return <NewDatasetPage search={Route.useSearch()} />;
}
