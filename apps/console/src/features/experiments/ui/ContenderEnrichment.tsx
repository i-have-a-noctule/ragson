import { Alert } from "@/shared/ui/Alert";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { ClockIcon } from "@/shared/ui/icons";
import type { EnrichmentView } from "../model/question-inspector";
import { formatStageTime } from "../model/stage-latency";

/** What query enrichment did on one answer: each technique, the queries searched and the folders. */
export function ContenderEnrichment({
	enrichment,
}: {
	enrichment: EnrichmentView;
}) {
	return (
		<Collapsible>
			<CollapsibleTrigger>
				Query enrichment
				<span className="mc-sub mc-mono enrichment-time">
					<ClockIcon size={12} aria-hidden="true" />
					{formatStageTime(enrichment.milliseconds)}
				</span>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="contender-enrichment">
					<dl className="enrichment-steps">
						{enrichment.steps.map((step) => (
							<div key={step.technique}>
								<dt>{step.label}</dt>
								<dd>{step.detail}</dd>
							</div>
						))}
					</dl>
					{enrichment.rootFolders.length > 0 && (
						<p className="enrichment-folders">
							{enrichment.rootFolders.map((folder) => (
								<span key={folder} className="tag mc-mono">
									{folder}/
								</span>
							))}
						</p>
					)}
					{enrichment.isRouteWidened && (
						<Alert tone="notice" announces={false}>
							No passage in the routed folders; searched the whole index.
						</Alert>
					)}
					<div>
						<p className="mc-sub">Searched</p>
						<ul className="enrichment-queries">
							{enrichment.searchQueries.map((searchQuery) => (
								<li key={searchQuery} className="mc-mono">
									{searchQuery}
								</li>
							))}
						</ul>
					</div>
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}
