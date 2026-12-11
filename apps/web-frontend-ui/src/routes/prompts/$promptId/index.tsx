import { createFileRoute } from "@tanstack/react-router";
import {
	PromptDetailPage,
	promptQueryOptions,
	promptsQueryOptions,
} from "@/features/prompts";

export const Route = createFileRoute("/prompts/$promptId/")({
	loader: ({ context: { queryClient }, params: { promptId } }) => {
		void queryClient.prefetchQuery(promptQueryOptions(promptId));
		void queryClient.prefetchQuery(promptsQueryOptions());
	},
	component: PromptDetailRoute,
});

function PromptDetailRoute() {
	const { promptId } = Route.useParams();
	return <PromptDetailPage key={promptId} promptId={promptId} />;
}
