import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { PlusIcon } from "@/shared/ui/icons";
import type { MetricGroup } from "../model/metrics";
import { SCORER_ICONS } from "./metric-scorer-icons";

interface MetricListProps {
	groups: readonly MetricGroup[];
	count: number;
	chosenId: string;
	onChoose: (metricId: string) => void;
}

/** The left side of Evals: each row is one metric, and each heading names who gives the score. */
export function MetricList({
	groups,
	count,
	chosenId,
	onChoose,
}: MetricListProps) {
	const listRef = useRef<HTMLDivElement>(null);
	// Moves only this list, never the page, when the address names a row that the list does not show.
	useLayoutEffect(() => {
		const list = listRef.current;
		const row = list?.querySelector(`[data-metric="${CSS.escape(chosenId)}"]`);
		if (!list || !row) return;
		const listBox = list.getBoundingClientRect();
		const rowBox = row.getBoundingClientRect();
		const isShown =
			rowBox.top >= listBox.top && rowBox.bottom <= listBox.bottom;
		if (!isShown)
			list.scrollTop += rowBox.top - listBox.top - list.clientHeight / 2;
	}, [chosenId]);

	return (
		<nav className="metric-list" aria-labelledby="metric-list-title">
			<h2 className="metric-list-title" id="metric-list-title">
				Metrics
				<span>{formatInt(count)}</span>
			</h2>
			<div className="metric-list-rows scroll-visible" ref={listRef}>
				{groups.map(({ scorer, label, costNote, metrics }) => {
					const Icon = SCORER_ICONS[scorer];
					return (
						<section key={scorer} aria-labelledby={`metric-group-${scorer}`}>
							<h3 id={`metric-group-${scorer}`}>
								<Icon size={14} aria-hidden="true" />
								{label}
								<span>{costNote}</span>
							</h3>
							{metrics.length === 0 ? (
								<p className="metric-list-empty">
									None yet.
									<Button asChild variant="text">
										<Link to="/evals/new">
											<PlusIcon size={14} aria-hidden="true" />
											Write your first metric
										</Link>
									</Button>
								</p>
							) : (
								<ul>
									{metrics.map((metric) => (
										<li key={metric.id}>
											<button
												type="button"
												className="metric-row"
												data-metric={metric.id}
												aria-current={metric.id === chosenId || undefined}
												onClick={() => onChoose(metric.id)}
											>
												<b>{metric.label}</b>
												<span>{metric.question}</span>
											</button>
										</li>
									))}
								</ul>
							)}
						</section>
					);
				})}
			</div>
		</nav>
	);
}
