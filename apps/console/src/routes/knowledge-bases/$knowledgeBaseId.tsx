import { createFileRoute } from "@tanstack/react-router";
import { BenchmarkAttribution } from "@/features/benchmarks";

import {
	KnowledgeBaseDetailsPage,
	knowledgeBaseDetailsSearchSchema,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/$knowledgeBaseId")({
	validateSearch: knowledgeBaseDetailsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: KnowledgeBaseDetailsRoute,
});

function KnowledgeBaseDetailsRoute() {
	const { knowledgeBaseId } = Route.useParams();
	return (
		<KnowledgeBaseDetailsPage
			key={knowledgeBaseId}
			knowledgeBaseId={knowledgeBaseId}
			search={Route.useSearch()}
			attribution={<BenchmarkAttribution knowledgeBaseId={knowledgeBaseId} />}
		/>
	);
}
