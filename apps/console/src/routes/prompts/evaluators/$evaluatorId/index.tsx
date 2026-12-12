import { createFileRoute } from "@tanstack/react-router";
import {
	EvaluatorDetailPage,
	evaluatorQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/prompts/evaluators/$evaluatorId/")({
	loader: ({ context: { queryClient }, params: { evaluatorId } }) => {
		void queryClient.prefetchQuery(evaluatorQueryOptions(evaluatorId));
	},
	component: EvaluatorDetailRoute,
});

function EvaluatorDetailRoute() {
	const { evaluatorId } = Route.useParams();
	return <EvaluatorDetailPage key={evaluatorId} evaluatorId={evaluatorId} />;
}
