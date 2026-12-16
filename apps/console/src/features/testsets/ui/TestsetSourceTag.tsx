import {
	BoxIcon,
	FlagIcon,
	type IconComponent,
	PenLineIcon,
	SparklesIcon,
} from "@/shared/ui/icons";
import { TESTSET_SOURCE_TITLES } from "../model/testset-filters";
import type { TestsetSource } from "../model/testset-types";

const SOURCE_ICONS: Record<TestsetSource, IconComponent> = {
	generated: SparklesIcon,
	user: PenLineIcon,
	benchmark: FlagIcon,
	seed: BoxIcon,
};

/** Who wrote a testset: a fact, so it is an icon and a label, never a framed pill. */
export function TestsetSourceTag({ source }: { source: TestsetSource }) {
	const Icon = SOURCE_ICONS[source];
	return (
		<span className="testset-source" data-source={source}>
			<Icon aria-hidden="true" />
			{TESTSET_SOURCE_TITLES[source]}
		</span>
	);
}
