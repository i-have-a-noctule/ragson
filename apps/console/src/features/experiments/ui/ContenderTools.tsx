import { Link } from "@tanstack/react-router";
import { useAssetRoutes } from "@/features/knowledge-bases";
import type { StrategyParameterCatalog } from "@/features/strategies";
import type { ContenderDraft } from "../model/contender-draft";
import { contenderToolsOf } from "../model/contender-tools";

interface ContenderToolsProps {
	contender: ContenderDraft;
	catalog: StrategyParameterCatalog;
	knowledgeBaseId: string | null;
}

/** What the model of this contender can use, and why a tool is off. */
export function ContenderTools({
	contender,
	catalog,
	knowledgeBaseId,
}: ContenderToolsProps) {
	const tools = contenderToolsOf(
		contender,
		catalog,
		useAssetRoutes(knowledgeBaseId),
	);
	if (tools.length === 0)
		return (
			<p className="contender-tools">
				The model can read the passages that Ragson found. No tools.
			</p>
		);
	return (
		<div className="contender-tools">
			<span>The model can use</span>
			{tools.map((tool) => (
				// A new tab keeps the draft of this form.
				<Link
					key={tool.name}
					to="/strategies"
					search={{ architecture: contender.strategy, view: "tools" }}
					target="_blank"
					className="tag agent-tool-tag"
					data-off={tool.offReason !== null || undefined}
					aria-label={`${tool.name}: ${tool.label}${tool.offReason ? ", off" : ""}, opens in a new tab`}
				>
					{tool.name}
				</Link>
			))}
			{tools.map(
				(tool) =>
					tool.offReason && (
						<span key={tool.name} className="contender-tool-reason">
							{tool.name} is off: {tool.offReason}.
						</span>
					),
			)}
		</div>
	);
}
