import { ExternalLinkIcon } from "@/shared/ui/icons";
import type { Benchmark } from "../model/benchmark-types";

/** The paper that defines a benchmark, on its own site. */
export function BenchmarkDocumentationLink({
	benchmark,
}: {
	benchmark: Pick<Benchmark, "documentation_url" | "title">;
}) {
	return (
		<a
			className="source-link"
			href={benchmark.documentation_url}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={`Documentation of ${benchmark.title}`}
		>
			Documentation
			<ExternalLinkIcon size={12} aria-hidden="true" />
		</a>
	);
}
