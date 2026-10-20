import { createFileRoute } from "@tanstack/react-router";

import { NewExperimentPage } from "@/features/experiments";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/experiments/new")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: NewExperimentPage,
});
