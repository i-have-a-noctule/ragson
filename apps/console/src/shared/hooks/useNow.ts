import { useEffect, useState } from "react";

export function useNow(isTicking: boolean, intervalMs = 1000): number {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (!isTicking) return;
		setNow(Date.now());
		const clockTimer = window.setInterval(() => setNow(Date.now()), intervalMs);
		return () => window.clearInterval(clockTimer);
	}, [isTicking, intervalMs]);

	return now;
}
