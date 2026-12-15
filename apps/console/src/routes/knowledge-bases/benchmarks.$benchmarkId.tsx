import { createFileRoute } from "@tanstack/react-router";

import {
	BenchmarkInstallPage,
	benchmarksQueryOptions,
} from "@/features/benchmarks";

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
