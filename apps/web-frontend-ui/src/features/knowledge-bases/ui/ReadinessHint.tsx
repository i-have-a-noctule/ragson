import type { Readiness } from "../model/step-readiness";

interface ReadinessHintProps {
	id: string;
	readiness: Readiness;
}

export function ReadinessHint({ id, readiness }: ReadinessHintProps) {
	if (readiness.ready) return null;
	return (
		<p className="hint" id={id} aria-live="polite">
			{readiness.reason}
		</p>
	);
}
