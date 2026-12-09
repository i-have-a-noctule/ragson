import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import type { ProgressUpdate } from "@/shared/lib/progress";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import {
	INDEX_MESSAGES,
	PROVIDER_BATCH_MESSAGES,
} from "../model/progress-messages";
import {
	indexBuildPercent,
	isWaitingForProviderBatch,
	knowledgeBaseProgressCaption,
} from "../model/progress-steps";

export function IndexBuildProgress({
	progress,
}: {
	progress: ProgressUpdate | null | undefined;
}) {
	const indexMessage = useRotatingMessage(INDEX_MESSAGES);
	const providerBatchMessage = useRotatingMessage(PROVIDER_BATCH_MESSAGES);
	return (
		<ProgressBar
			motion="fill"
			percent={indexBuildPercent(progress)}
			label="Index build progress"
			caption={knowledgeBaseProgressCaption(progress)}
			message={
				isWaitingForProviderBatch(progress)
					? providerBatchMessage
					: indexMessage
			}
		/>
	);
}
