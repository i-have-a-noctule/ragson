import type { TestsetSource } from "../model/testset-types";

const SOURCE_LABELS: Record<TestsetSource, string> = {
	seed: "Built in",
	generated: "Made by AI agent",
	user: "Written by you",
};

export function TestsetSourceTag({ source }: { source: TestsetSource }) {
	return (
		<span className="tag" data-source={source}>
			{SOURCE_LABELS[source]}
		</span>
	);
}
