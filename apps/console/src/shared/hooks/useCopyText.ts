import { useEffect, useRef, useState } from "react";

const COPY_FEEDBACK_MS = 2000;

export type CopyOutcome = "idle" | "copied" | "failed";

export function useCopyText() {
	const [outcome, setOutcome] = useState<CopyOutcome>("idle");
	const resetTimer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(resetTimer.current), []);

	const showOutcome = (nextOutcome: CopyOutcome) => {
		setOutcome(nextOutcome);
		window.clearTimeout(resetTimer.current);
		resetTimer.current = window.setTimeout(
			() => setOutcome("idle"),
			COPY_FEEDBACK_MS,
		);
	};

	// The clipboard exists only on https or localhost, and the browser can refuse the write.
	const copy = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			showOutcome("copied");
		} catch {
			showOutcome("failed");
		}
	};

	return { outcome, copy };
}
