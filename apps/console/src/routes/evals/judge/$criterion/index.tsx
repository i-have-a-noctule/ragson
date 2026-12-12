import { createFileRoute } from "@tanstack/react-router";
import {
	JudgeCriterionDetailPage,
	judgePromptsQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/evals/judge/$criterion/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(judgePromptsQueryOptions());
	},
	component: JudgeCriterionRoute,
});

function JudgeCriterionRoute() {
	const { criterion } = Route.useParams();
	return <JudgeCriterionDetailPage criterion={criterion} />;
}
