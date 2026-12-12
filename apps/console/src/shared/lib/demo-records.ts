const DEMO_RECORD_PREFIX = "demo_";

/** The records the repo ships as a demo: their id starts with demo_. */
export const isDemoRecord = (recordId: string) =>
	recordId.startsWith(DEMO_RECORD_PREFIX);
