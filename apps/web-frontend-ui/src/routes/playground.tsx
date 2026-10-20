import { createFileRoute } from "@tanstack/react-router";

import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import { PlaygroundPage, playgroundSearchSchema } from "@/features/playground";
import { parameterCatalogQueryOptions } from "@/features/strategies";

export const Route = createFileRoute("/playground")({
	validateSearch: playgroundSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(parameterCatalogQueryOptions());
	},
	component: PlaygroundPage,
});
