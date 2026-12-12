import { createFileRoute } from "@tanstack/react-router";
import { EvalsPage, evaluatorsQueryOptions } from "@/features/evaluators";

export const Route = createFileRoute("/evals/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: EvalsPage,
});
