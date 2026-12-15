import { useQuery } from "@tanstack/react-query";
import { ExternalLinkIcon } from "@/shared/ui/icons";
import { benchmarksQueryOptions } from "../api/benchmark-queries";

/** The credit the license of a benchmark asks for, shown with its knowledge base. */
export function BenchmarkAttribution({
	knowledgeBaseId,
}: {
	knowledgeBaseId: string;
}) {
	const benchmarks = useQuery(benchmarksQueryOptions());
	const benchmark = benchmarks.data?.find(
		(candidate) => candidate.knowledge_base_id === knowledgeBaseId,
	);
	if (!benchmark) return null;
	return (
		<p className="hint">
			{benchmark.attribution} License: {benchmark.license}.{" "}
			<a
				className="source-link"
				href={benchmark.source_url}
				target="_blank"
				rel="noopener noreferrer"
			>
				Source
				<ExternalLinkIcon size={12} aria-hidden="true" />
			</a>
		</p>
	);
}
