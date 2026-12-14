const APPLE_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

export const primaryModifierLabel = (userAgent: string) =>
	APPLE_PLATFORM_PATTERN.test(userAgent) ? "⌘" : "Ctrl";

export const searchShortcutLabel = (userAgent: string) =>
	APPLE_PLATFORM_PATTERN.test(userAgent) ? "⌘K" : "Ctrl K";
