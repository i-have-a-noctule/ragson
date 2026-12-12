import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import {
	TestsetGenerationPage,
	testsetGenerationQueryOptions,
} from "@/features/testsets";

const generateSearchSchema = z.object({
	generationId: z.string().optional(),
	knowledgeBaseId: z.string().optional(),
	from: z.literal("new").optional().catch(undefined),
});

export const Route = createFileRoute("/testsets/generate")({
	validateSearch: generateSearchSchema,
	loaderDeps: ({ search: { generationId } }) => ({ generationId }),
	loader: ({ context: { queryClient }, deps: { generationId } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		if (generationId)
			void queryClient.prefetchQuery(
				testsetGenerationQueryOptions(generationId),
			);
	},
	component: TestsetGenerationRoute,
});

function TestsetGenerationRoute() {
	const { generationId, knowledgeBaseId, from } = Route.useSearch();
	return (
		<TestsetGenerationPage
			key={generationId ?? "new"}
			generationId={generationId}
			knowledgeBaseId={knowledgeBaseId}
			from={from}
		/>
	);
}
