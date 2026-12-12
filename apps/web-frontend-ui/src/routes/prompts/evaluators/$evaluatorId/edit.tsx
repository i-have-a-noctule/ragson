import { createFileRoute } from "@tanstack/react-router";
import {
	EvaluatorFormPage,
	evaluatorFormSearchSchema,
	evaluatorQueryOptions,
	evaluatorsQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/prompts/evaluators/$evaluatorId/edit")({
	validateSearch: evaluatorFormSearchSchema,
	loader: ({ context: { queryClient }, params: { evaluatorId } }) => {
		void queryClient.prefetchQuery(evaluatorQueryOptions(evaluatorId));
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: EditEvaluatorRoute,
});

function EditEvaluatorRoute() {
	const { evaluatorId } = Route.useParams();
	return (
		<EvaluatorFormPage
			key={evaluatorId}
			evaluatorId={evaluatorId}
			search={Route.useSearch()}
		/>
	);
}
