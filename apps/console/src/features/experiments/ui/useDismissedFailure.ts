import { z } from "zod";
import { storedValue, useStoredValue } from "@/shared/lib/stored-value";

const DISMISSED_FAILURE_STORAGE_KEY =
	"rag-arena.experiment-failure-dismissed.v1";

const storedDismissedFailure = storedValue(
	DISMISSED_FAILURE_STORAGE_KEY,
	z.string().nullable(),
	null,
);

/** The id of the failed experiment whose Attention card the user closed, kept in this browser. */
export function useDismissedFailure() {
	const dismissedExperimentId = useStoredValue(storedDismissedFailure);
	return {
		dismissedExperimentId,
		dismiss: (experimentId: string) =>
			storedDismissedFailure.write(experimentId),
	};
}
