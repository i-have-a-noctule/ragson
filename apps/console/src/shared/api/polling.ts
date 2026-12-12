export const POLL_INTERVAL_MS = 2000;
export const FAST_POLL_INTERVAL_MS = 1000;

const ACTIVE_STATUSES: ReadonlySet<string> = new Set([
	"pending",
	"running",
	"building",
	"downloading",
	"converting",
	"composing",
	"validating",
	"publishing",
	"syncing",
]);

export const isTerminal = (status: string | null | undefined) =>
	!status || !ACTIVE_STATUSES.has(status);

export const pollUntilTerminal = (
	status: string | null | undefined,
	intervalMs = POLL_INTERVAL_MS,
) => (isTerminal(status) ? false : intervalMs);
