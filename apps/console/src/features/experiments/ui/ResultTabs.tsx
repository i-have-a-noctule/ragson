import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import {
	isResultView,
	RESULT_VIEWS,
	type ResultView,
} from "../model/result-views";

interface ResultTabsProps {
	view: ResultView;
	onViewChange: (view: ResultView) => void;
	/** A control that changes the numbers of the current view, at the right of the tab row. */
	aside?: ReactNode;
	children: ReactNode;
}

export function ResultTabs({
	view,
	onViewChange,
	aside,
	children,
}: ResultTabsProps) {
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
					className="view-tabs view-tabs-line"
					aria-label="Experiment results"
				>
					{RESULT_VIEWS.map(({ id, label, icon: Icon }) => (
						<TabsPrimitive.Trigger key={id} value={id} className="view-tab">
							<Icon size={14} aria-hidden="true" />
							{label}
						</TabsPrimitive.Trigger>
					))}
				</TabsPrimitive.List>
				{aside}
			</div>
			<TabsPrimitive.Content value={view} className="models-tab">
				{children}
			</TabsPrimitive.Content>
		</TabsPrimitive.Root>
	);
}
