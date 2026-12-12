import { createFileRoute } from "@tanstack/react-router";

import {
	chunkerCatalogQueryOptions,
	IndexBuildPage,
	indexBuildSearchSchema,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/new-index")({
	validateSearch: indexBuildSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(chunkerCatalogQueryOptions());
	},
	component: NewIndexRoute,
});

function NewIndexRoute() {
	const { knowledgeBaseId, from } = Route.useSearch();
	return (
		<IndexBuildPage
			key={knowledgeBaseId}
			knowledgeBaseId={knowledgeBaseId}
			from={from}
		/>
	);
}
