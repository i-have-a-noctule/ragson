import { createFileRoute } from "@tanstack/react-router";
import { PromptsPage, promptsQueryOptions } from "@/features/prompts";

export const Route = createFileRoute("/prompts/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(promptsQueryOptions());
	},
	component: PromptsPage,
});
