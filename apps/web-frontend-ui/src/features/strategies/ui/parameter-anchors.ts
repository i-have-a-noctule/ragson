import type { StrategyName } from "../model/strategy-types";

export const parameterCardId = (strategy: StrategyName) =>
	`parameters-${strategy}`;

export const parameterHeadingId = (strategy: StrategyName) =>
	`parameters-${strategy}-title`;

export function jumpToStrategy(
	strategy: StrategyName,
	behavior: ScrollBehavior,
): void {
	document
		.getElementById(parameterCardId(strategy))
		?.scrollIntoView({ block: "start", behavior });
	document
		.getElementById(parameterHeadingId(strategy))
		?.focus({ preventScroll: true });
}
