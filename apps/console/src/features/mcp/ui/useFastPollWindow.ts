import { useEffect, useState } from "react";

const FAST_POLL_WINDOW_MS = 120_000;

// A host that never calls must not keep the 2 s poll for as long as the screen stays open.
export function useFastPollWindow() {
	const [isOpen, setIsOpen] = useState(true);
	useEffect(() => {
		const closeTimer = window.setTimeout(
			() => setIsOpen(false),
			FAST_POLL_WINDOW_MS,
		);
		return () => window.clearTimeout(closeTimer);
	}, []);
	return isOpen;
}
