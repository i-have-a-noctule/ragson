import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import {
	DatasetGenerationPage,
	datasetGenerationQueryOptions,
} from "@/features/datasets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

const generateSearchSchema = z.object({
	generationId: z.string().optional(),
	knowledgeBaseId: z.string().optional(),
});

export const Route = createFileRoute("/datasets/generate")({
	validateSearch: generateSearchSchema,
	loaderDeps: ({ search: { generationId } }) => ({ generationId }),
	loader: ({ context: { queryClient }, deps: { generationId } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		if (generationId)
			void queryClient.prefetchQuery(
				datasetGenerationQueryOptions(generationId),
			);
	},
	component: DatasetGenerationRoute,
});

function DatasetGenerationRoute() {
	const { generationId, knowledgeBaseId } = Route.useSearch();
	return (
		<DatasetGenerationPage
			key={generationId ?? "new"}
			generationId={generationId}
			knowledgeBaseId={knowledgeBaseId}
		/>
	);
}
