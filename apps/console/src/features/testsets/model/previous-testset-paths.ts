const PREVIOUS_SECTION_PATH = "/datasets";
const SECTION_PATH = "/testsets";

/** Testsets were called datasets: an old /datasets link opens the same testsets screen. */
export const testsetHrefOf = (previousHref: string) =>
	previousHref === PREVIOUS_SECTION_PATH ||
	previousHref.startsWith(`${PREVIOUS_SECTION_PATH}/`) ||
	previousHref.startsWith(`${PREVIOUS_SECTION_PATH}?`)
		? `${SECTION_PATH}${previousHref.slice(PREVIOUS_SECTION_PATH.length)}`
		: previousHref;
