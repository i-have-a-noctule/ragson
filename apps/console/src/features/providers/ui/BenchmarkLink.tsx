import { ExternalLinkIcon } from "@/shared/ui/icons";
import {
	describeBenchmarkSource,
	formatBenchmark,
	MISSING_FACT,
} from "../model/model-option-facts";
import type { ModelBenchmark } from "../model/provider-types";

export function BenchmarkLink({
	benchmark,
}: {
	benchmark: ModelBenchmark | null | undefined;
}) {
	if (!benchmark)
		return <span className="benchmark-missing">{MISSING_FACT}</span>;
	return (
		<a
			className="benchmark-link"
			href={benchmark.source_url}
			target="_blank"
			rel="noreferrer"
			title={`${describeBenchmarkSource(benchmark)}. Opens the ranking.`}
		>
			{formatBenchmark(benchmark)}
			<ExternalLinkIcon size={11} aria-hidden="true" />
		</a>
	);
}
