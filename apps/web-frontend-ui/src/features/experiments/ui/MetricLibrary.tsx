import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRight, List, Target } from "lucide-react";
import { Section } from "@/shared/ui/Section";
import {
	EXPLAINED_TOPIC_GROUPS,
	EXPLAINED_TOPIC_ORDER,
	type ExplainedTopic,
	explainedTopicOf,
	labelOfTopic,
} from "../model/metric-explainers";
import { MetricExplainer } from "./MetricExplainer";

/** The Metrics tab of Architectures: every metric, grouped as the Scoreboard groups them, beside its explainer. */
export function MetricLibrary() {
	const search = useSearch({ from: "/strategies" });
	const navigate = useNavigate();
	const topic = explainedTopicOf(search.metric);
	const showTopic = (nextTopic: ExplainedTopic) =>
		void navigate({
			to: "/strategies",
			search: { ...search, metric: nextTopic },
			replace: true,
		});
	return (
		<div className="architecture-split">
			<Section
				icon={List}
				title="Metrics"
				titleId="metric-list-title"
				aside={
					<span className="mc-sub mc-mono">{EXPLAINED_TOPIC_ORDER.length}</span>
				}
				className="architecture-list"
			>
				{EXPLAINED_TOPIC_GROUPS.map((group) => (
					<fieldset key={group.id} className="architecture-options">
						<legend className="metric-option-group">{group.label}</legend>
						{group.topics.map((groupTopic) => (
							<label key={groupTopic} className="architecture-option">
								<input
									type="radio"
									name="metric"
									value={groupTopic}
									checked={groupTopic === topic}
									onChange={() => showTopic(groupTopic)}
								/>
								<span
									className="architecture-option-radio"
									aria-hidden="true"
								/>
								<span className="architecture-option-text">
									<span className="architecture-option-name">
										{labelOfTopic(groupTopic)}
									</span>
								</span>
								<ChevronRight
									className="architecture-option-chevron"
									aria-hidden="true"
								/>
							</label>
						))}
					</fieldset>
				))}
			</Section>
			<Section
				icon={Target}
				title={labelOfTopic(topic)}
				titleId="metric-detail-title"
				className="architecture-detail"
			>
				<MetricExplainer key={topic} topic={topic} />
			</Section>
		</div>
	);
}
