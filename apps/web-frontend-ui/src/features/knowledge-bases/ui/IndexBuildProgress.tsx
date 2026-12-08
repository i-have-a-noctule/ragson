import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import type { ProgressUpdate } from "@/shared/lib/progress";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { INDEX_MESSAGES } from "../model/progress-messages";
import {
	indexBuildPercent,
	knowledgeBaseProgressCaption,
} from "../model/progress-steps";

export function IndexBuildProgress({
	progress,
}: {
	progress: ProgressUpdate | null | undefined;
}) {
	const message = useRotatingMessage(INDEX_MESSAGES);
	return (
		<ProgressBar
			motion="fill"
			percent={indexBuildPercent(progress)}
			label="Index build progress"
			caption={knowledgeBaseProgressCaption(progress)}
			message={message}
		/>
	);
}
