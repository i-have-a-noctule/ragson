import { FlagIcon } from "@/shared/ui/icons";

export function BenchmarkTag() {
	return (
		<span className="tag tag-benchmark">
			<FlagIcon size={12} aria-hidden="true" />
			Benchmark
		</span>
	);
}
