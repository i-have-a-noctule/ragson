import {
	AgentIcon,
	DatabaseIcon,
	DocumentIcon,
	RouteIcon,
	Settings2Icon,
} from "@/shared/ui/icons";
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
				<RouteIcon aria-hidden="true" />
				How each kind of file was read
			</h3>
			<Table>
				<caption className="sr-only">
					How each kind of file of this knowledge base was read
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" icon={RouteIcon}>
							Route
						</TableHead>
						<TableHead scope="col" icon={DocumentIcon}>
							Files
						</TableHead>
						<TableHead scope="col" icon={Settings2Icon}>
							Handled as
						</TableHead>
						<TableHead scope="col" icon={DatabaseIcon}>
							Stored as
						</TableHead>
						<TableHead scope="col" icon={AgentIcon}>
							The agent
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{groups.map((group) => {
						const copy = routeCopy(group.route);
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
									{handledAs(group.route, knowledgeBase.composer)}
								</TableCell>
								<TableCell>{copy.storedIn}</TableCell>
								<TableCell>{copy.agentAccess}</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			<p className="hint">
				Files you add later are kept as uploaded too. Each index chooses how it
				reads the tables.
			</p>
		</div>
	);
}
