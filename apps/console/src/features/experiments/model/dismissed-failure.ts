/** The Attention card hides only the failure the user closed, so a newer failure shows again. */
export const isDismissedFailure = (
	dismissedExperimentId: string | null,
	failedExperimentId: string,
) => dismissedExperimentId === failedExperimentId;
