import { createFileRoute } from "@tanstack/react-router";

import {
	DatasetsPage,
	datasetsQueryOptions,
	datasetsSearchSchema,
} from "@/features/datasets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/datasets/")({
	validateSearch: datasetsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(datasetsQueryOptions());
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: DatasetsRoute,
});

function DatasetsRoute() {
	return <DatasetsPage search={Route.useSearch()} />;
}
