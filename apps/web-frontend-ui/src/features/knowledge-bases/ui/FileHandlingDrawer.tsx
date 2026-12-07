import { BookOpen } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/shared/ui/button";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { formatLabels, groupByRoute, routeCopy } from "../model/file-routes";
import type {
	FileRoute,
	TabularStrategy,
} from "../model/knowledge-base-draft-types";
import { FileRouteIcon } from "./FileRouteIcon";

interface FileHandlingDrawerProps {
	fileNames: readonly string[];
	routes: readonly FileRoute[];
	tabularStrategy: TabularStrategy | null;
}

/** Level 3: how the server reads the formats of the files the user added, one route at a time. */
export function FileHandlingDrawer({
	fileNames,
	routes,
	tabularStrategy,
}: FileHandlingDrawerProps) {
	const [isOpen, setIsOpen] = useState(false);
	const titleId = useId();
	const groups = groupByRoute(fileNames, (fileName) => fileName, routes);
	return (
		<>
			<div>
				<Button
					type="button"
					variant="text"
					aria-haspopup="dialog"
					onClick={() => setIsOpen(true)}
				>
					<BookOpen size={14} aria-hidden="true" />
					How these files are read
				</Button>
			</div>
			<SideDrawer
				isOpen={isOpen}
				title="How these files are read"
				description="Each format takes the route the server sets for it. Only the formats you added are listed."
				onClose={() => setIsOpen(false)}
			>
				{groups.map((group) => {
					const copy = routeCopy(group.route, tabularStrategy);
					const headingId = `${titleId}-${group.route}`;
					return (
						<section
							key={group.route}
							className="file-route"
							data-route={group.route}
							aria-labelledby={headingId}
						>
							<h3 className="file-route-title" id={headingId}>
								<FileRouteIcon route={group.route} />
								{copy.label}
							</h3>
							<p className="hint">{copy.summary}</p>
							<span className="tags">
								{formatLabels(group.items).map((format) => (
									<span key={format} className="tag">
										{format}
									</span>
								))}
							</span>
							{copy.steps.length > 0 && (
								<ol className="file-route-steps">
									{copy.steps.map((step) => (
										<li key={step}>{step}</li>
									))}
								</ol>
							)}
							<dl className="knowledge-base-facts">
								<dt>Stored as</dt>
								<dd>{copy.storedIn}</dd>
								<dt>The agent</dt>
								<dd>{copy.agentAccess}</dd>
								<dt>Your files</dt>
								<dd>{group.items.join(", ")}</dd>
							</dl>
							{group.route === "tables" && (
								<p className="hint">
									You choose how tables are handled in the Organise step.
								</p>
							)}
						</section>
					);
				})}
			</SideDrawer>
		</>
	);
}
