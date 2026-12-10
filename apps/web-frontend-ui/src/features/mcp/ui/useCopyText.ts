import { useEffect, useRef, useState } from "react";

const COPIED_FEEDBACK_MS = 2000;

export function useCopyText() {
	const [copied, setCopied] = useState(false);
	const resetTimer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(resetTimer.current), []);

	const copy = async (text: string) => {
		await navigator.clipboard.writeText(text);
		setCopied(true);
		window.clearTimeout(resetTimer.current);
		resetTimer.current = window.setTimeout(
			() => setCopied(false),
			COPIED_FEEDBACK_MS,
		);
	};

	return { copied, copy };
}
