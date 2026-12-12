const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const MILLISECONDS_PER_MINUTE = 60_000;

export function formatTimeAgo(isoTimestamp: string, now: number): string {
	const elapsedMinutes = Math.floor(
		(now - Date.parse(isoTimestamp)) / MILLISECONDS_PER_MINUTE,
	);
	if (elapsedMinutes < 1) return "just now";
	if (elapsedMinutes < MINUTES_PER_HOUR) return `${elapsedMinutes} min ago`;
	const elapsedHours = Math.floor(elapsedMinutes / MINUTES_PER_HOUR);
	if (elapsedHours < HOURS_PER_DAY) return `${elapsedHours} h ago`;
	const elapsedDays = Math.floor(elapsedHours / HOURS_PER_DAY);
	return elapsedDays === 1 ? "1 day ago" : `${elapsedDays} days ago`;
}
