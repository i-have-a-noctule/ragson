import { Tabs as TabsPrimitive } from "radix-ui";
import { type ReactNode, useEffect, useRef } from "react";
import {
	isResultView,
	RESULT_VIEWS,
	type ResultView,
} from "../model/result-views";

interface ResultTabsProps {
	view: ResultView;
	onViewChange: (view: ResultView) => void;
	/** Failures that a tab holds: the tab shows their count in a coral badge. */
	failureCounts?: Partial<Record<ResultView, number>>;
	children: ReactNode;
}

export function ResultTabs({
	view,
	onViewChange,
	failureCounts = {},
	children,
}: ResultTabsProps) {
	const listRef = useRef<HTMLDivElement>(null);
	// Moves only the tab row sideways, never the page, so a phone shows which tab is open.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the open tab decides the position.
	useEffect(() => {
		const list = listRef.current;
		const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
		if (list && tab)
			list.scrollLeft =
				tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
	}, [view]);
	return (
		<TabsPrimitive.Root
			value={view}
			onValueChange={(value) => {
				if (isResultView(value)) onViewChange(value);
			}}
			className="models-tabs"
		>
			<div className="result-tabs-row">
				<TabsPrimitive.List
					ref={listRef}
					className="view-tabs view-tabs-line"
					aria-label="Experiment results"
				>
					{RESULT_VIEWS.map(({ id, label, icon: Icon }) => {
						const failureCount = failureCounts[id] ?? 0;
						return (
							<TabsPrimitive.Trigger key={id} value={id} className="view-tab">
								<Icon size={14} aria-hidden="true" />
								{label}
								{failureCount > 0 && (
									<span className="view-tab-count" data-tone="error">
										{failureCount}
										<span className="sr-only">
											{failureCount === 1 ? " failed run" : " failed runs"}
										</span>
									</span>
								)}
							</TabsPrimitive.Trigger>
						);
					})}
				</TabsPrimitive.List>
			</div>
			<TabsPrimitive.Content value={view} className="models-tab">
				{children}
			</TabsPrimitive.Content>
		</TabsPrimitive.Root>
	);
}
