import { type ComponentProps, lazy, Suspense } from "react";
import { Loader } from "@/shared/ui/Loader";

const MetricScenePlayer = lazy(() =>
	import("./MetricScenePlayer").then(({ MetricScenePlayer }) => ({
		default: MetricScenePlayer,
	})),
);

/** The step by step scene of one metric, loaded when the drawer opens. */
export function MetricScene(props: ComponentProps<typeof MetricScenePlayer>) {
	return (
		<Suspense
			fallback={
				<div className="metric-scene-loading">
					<Loader size="block" label="Loading the animation" />
				</div>
			}
		>
			<MetricScenePlayer {...props} />
		</Suspense>
	);
}
