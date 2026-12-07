import {
	Bot,
	CircleCheck,
	FileText,
	HardDrive,
	LayoutGrid,
	Route,
} from "lucide-react";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	outcomeAgentAccess,
	outcomeSummary,
	routeCopy,
	routeOfFile,
} from "../model/file-routes";
import type {
	DraftFileOutcome,
	FileRoute,
	TabularStrategy,
} from "../model/knowledge-base-draft-types";
import { VISIBLE_TABLE_ROWS } from "../model/review-tables";
import { fileSizeLabel } from "../model/upload-limits";
import { FileRouteIcon } from "./FileRouteIcon";

function OutcomePill({ outcome }: { outcome: DraftFileOutcome }) {
	switch (outcome.status) {
		case "converted":
			return <StatusPill status="done" label="Converted" />;
		case "skipped":
			return <StatusPill status="pending" label="Skipped" />;
		default:
			return <StatusPill status="failed" />;
	}
}

interface DraftFileOutcomesProps {
	files: readonly DraftFileOutcome[];
	isAddingDocuments: boolean;
	/** The server's file routes. Until they load, the route columns stay hidden. */
	routes: readonly FileRoute[] | undefined;
	tabularStrategy: TabularStrategy | null;
	/** Tables and concepts are known only once the bundle is built. */
	isBundleBuilt: boolean;
}

export function DraftFileOutcomes({
	files,
	isAddingDocuments,
	routes,
	tabularStrategy,
	isBundleBuilt,
}: DraftFileOutcomesProps) {
	if (files.length === 0) return null;
	return (
		<section className="block" aria-labelledby="draft-files-title">
			<h2 className="panel-title" id="draft-files-title">
				<FileText className="title-icon" aria-hidden="true" />
				Documents
			</h2>
			<p className="table-summary">
				<span>
					{files.length === 1 ? "1 document" : `${files.length} documents`}
				</span>
				{files.length > VISIBLE_TABLE_ROWS && (
					<span className="hint">Scroll the table to see all of them.</span>
				)}
			</p>
			<Table containerClassName="table-scroll-capped">
				<caption className="sr-only">
					What each document became and how the agent reads it
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="sticky-col" icon={FileText}>
							File
						</TableHead>
						<TableHead scope="col" icon={HardDrive}>
							Size
						</TableHead>
						{routes && (
							<TableHead scope="col" icon={Route}>
								Route
							</TableHead>
						)}
						<TableHead scope="col" icon={CircleCheck}>
							Result
						</TableHead>
						<TableHead scope="col" icon={LayoutGrid}>
							What it became
						</TableHead>
						{routes && (
							<TableHead scope="col" icon={Bot}>
								Agent reads it with
							</TableHead>
						)}
					</TableRow>
				</TableHeader>
				<TableBody>
					{files.map((outcome) => {
						const route = routes
							? routeOfFile(outcome.file_name, routes)
							: null;
						return (
							<TableRow key={outcome.file_name}>
								<TableHead scope="row" className="sticky-col">
									<span className="strategy-cell">
										<span>{outcome.file_name}</span>
										{isAddingDocuments && (
											<span className="strategy-id">
												{outcome.is_new
													? "new"
													: "already in the knowledge base"}
											</span>
										)}
									</span>
								</TableHead>
								<TableCell>{fileSizeLabel(outcome.size_bytes)}</TableCell>
								{route && (
									<TableCell>
										<span className="tag file-route-tag">
											<FileRouteIcon route={route} />
											{routeCopy(route).label}
										</span>
									</TableCell>
								)}
								<TableCell>
									<OutcomePill outcome={outcome} />
								</TableCell>
								<TableCell>{outcomeSummary(outcome, isBundleBuilt)}</TableCell>
								{route && (
									<TableCell>
										{outcomeAgentAccess(
											outcome,
											route,
											tabularStrategy,
											isBundleBuilt,
										)}
									</TableCell>
								)}
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</section>
	);
}
