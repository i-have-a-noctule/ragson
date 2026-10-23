import type { DatasetSource } from "../model/dataset-types";

const SOURCE_LABELS: Record<DatasetSource, string> = {
	seed: "Seed",
	generated: "Generated",
	user: "Yours",
};

export function DatasetSourceTag({ source }: { source: DatasetSource }) {
	return (
		<span className="tag" data-source={source}>
			{SOURCE_LABELS[source]}
		</span>
	);
}
