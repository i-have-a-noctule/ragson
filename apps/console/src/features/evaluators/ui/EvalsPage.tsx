import { Link, useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { GaugeIcon, PlusIcon, ScaleIcon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	DEFAULT_EVALS_TAB,
	EVALS_TAB_TITLES,
	type EvalsSearch,
	type EvalsTab,
	isEvalsTab,
} from "../model/evals-tabs";
import { EvaluatorsTab } from "./EvaluatorsTab";

interface EvalsPageProps {
	search: EvalsSearch;
	/** The Metrics tab, passed in by the route because the experiments feature depends on this one. */
	metrics: ReactNode;
}

/** Level 1: everything that scores an answer, the evaluators and the metrics each in its own tab. */
export function EvalsPage({ search, metrics }: EvalsPageProps) {
	const navigate = useNavigate();
	const showTab = (tab: EvalsTab) =>
		void navigate({
			to: "/evals",
			search: tab === DEFAULT_EVALS_TAB ? {} : { tab },
		});
	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScaleIcon}
				title="Evals"
				titleId="evals-title"
				description="Everything that scores an answer of an experiment, and what each score costs."
				actions={
					<Button asChild variant="primary">
						<Link to="/evals/new">
							<PlusIcon size={14} aria-hidden="true" />
							New evaluator
						</Link>
					</Button>
				}
			/>
			<TabsPrimitive.Root
				value={search.tab ?? DEFAULT_EVALS_TAB}
				onValueChange={(value) => {
					if (isEvalsTab(value)) showTab(value);
				}}
				className="mcp-tabs"
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="Evals"
				>
					<TabsPrimitive.Trigger value="evaluators" className="view-tab">
						<ScaleIcon size={14} aria-hidden="true" />
						{EVALS_TAB_TITLES.evaluators}
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="metrics" className="view-tab">
						<GaugeIcon size={14} aria-hidden="true" />
						{EVALS_TAB_TITLES.metrics}
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="evaluators" className="mcp-tab">
					<EvaluatorsTab />
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="metrics" className="mcp-tab">
					{metrics}
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</div>
	);
}
