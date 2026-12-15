import { createFileRoute } from "@tanstack/react-router";

import { benchmarksQueryOptions } from "@/features/benchmarks";
import { BenchmarkInstallPage } from "@/features/knowledge-bases";

export const Route = createFileRoute(
	"/knowledge-bases/benchmarks/$benchmarkId",
)({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(benchmarksQueryOptions());
	},
	component: BenchmarkInstallRoute,
});

function BenchmarkInstallRoute() {
	const { benchmarkId } = Route.useParams();
	return <BenchmarkInstallPage benchmarkId={benchmarkId} />;
}
