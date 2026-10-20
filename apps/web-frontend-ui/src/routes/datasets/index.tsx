import { createFileRoute } from "@tanstack/react-router";

import { DatasetsPage, datasetsQueryOptions } from "@/features/datasets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/datasets/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(datasetsQueryOptions());
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: DatasetsPage,
});
