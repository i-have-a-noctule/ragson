import { Bot, Database, FileText, Route, Settings2 } from "lucide-react";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { useFileHandling } from "../api/knowledge-base-draft-queries";
import { groupByRoute, handledAs, routeCopy } from "../model/file-routes";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { FileRouteIcon } from "./FileRouteIcon";

/** The Source panel of an uploaded knowledge base: how each kind of its files was read. */
export function KnowledgeBaseFileRoutes({
	knowledgeBase,
}: {
	knowledgeBase: KnowledgeBaseInfo;
}) {
	const routes = useFileHandling().data?.routes;
	if (!routes || knowledgeBase.source_files.length === 0) return null;
	const groups = groupByRoute(
		knowledgeBase.source_files,
		(file) => file.file_name,
		routes,
	);
	return (
		<div className="knowledge-base-file-routes">
			<h3 className="file-route-title">
				<Route aria-hidden="true" />
				How each kind of file was read
			</h3>
			<Table>
				<caption className="sr-only">
					How each kind of file of this knowledge base was read
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" icon={Route}>
							Route
						</TableHead>
						<TableHead scope="col" icon={FileText}>
							Files
						</TableHead>
						<TableHead scope="col" icon={Settings2}>
							Handled as
						</TableHead>
						<TableHead scope="col" icon={Database}>
							Stored as
						</TableHead>
						<TableHead scope="col" icon={Bot}>
							The agent
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{groups.map((group) => {
						const copy = routeCopy(group.route, knowledgeBase.tabular_strategy);
						return (
							<TableRow key={group.route}>
								<TableHead scope="row">
									<span className="tag file-route-tag">
										<FileRouteIcon route={group.route} />
										{copy.label}
									</span>
								</TableHead>
								<TableCell>
									{group.items.map((file) => file.file_name).join(", ")}
								</TableCell>
								<TableCell>
									{handledAs(
										group.route,
										knowledgeBase.composer,
										knowledgeBase.tabular_strategy,
									)}
								</TableCell>
								<TableCell>{copy.storedIn}</TableCell>
								<TableCell>{copy.agentAccess}</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			<p className="hint">
				Documents you add later take the same routes and strategies.
			</p>
		</div>
	);
}
