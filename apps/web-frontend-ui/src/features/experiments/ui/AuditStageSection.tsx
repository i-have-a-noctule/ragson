import {
	ArrowDownIcon,
	ArrowUpDownIcon,
	ArrowUpIcon,
	DocumentIcon,
	FilterIcon,
	GaugeIcon,
	HashIcon,
	type IconComponent,
	LayersIcon,
	ListOrderedIcon,
	MergeIcon,
	MessageSquareIcon,
	ScrollTextIcon,
	SearchIcon,
	Share2Icon,
	WrenchIcon,
} from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { AuditStageKind } from "../model/experiment-types";
import {
	type AuditPassageRow,
	type AuditStageView,
	rankMove,
} from "../model/run-audit";
import { AnswerText } from "./AnswerText";

const STAGE_ICONS: Record<AuditStageKind, IconComponent> = {
	query: SearchIcon,
	retrieve: ListOrderedIcon,
	fuse: MergeIcon,
	graph: Share2Icon,
	rerank: ArrowUpDownIcon,
	select: FilterIcon,
	tool_call: WrenchIcon,
	prompt: ScrollTextIcon,
	answer: MessageSquareIcon,
};

function PreviousRank({ row }: { row: AuditPassageRow }) {
	const move = rankMove(row);
	if (move === "new") return <span className="mc-sub">new</span>;
	return (
		<span className="audit-rank-move" data-move={move}>
			{move === "up" && <ArrowUpIcon size={12} aria-label="moved up" />}
			{move === "down" && <ArrowDownIcon size={12} aria-label="moved down" />}
			{row.previousRank}
		</span>
	);
}

function PassageTable({
	view,
	isDeciding,
}: {
	view: AuditStageView;
	isDeciding: boolean;
}) {
	return (
		<Table className="audit-passages" containerClassName="table-scroll-capped">
			<caption className="sr-only">{`Passages of the ${view.label} stage`}</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={HashIcon}>
						Rank
					</TableHead>
					<TableHead scope="col" icon={DocumentIcon}>
						Source
					</TableHead>
					<TableHead scope="col" icon={GaugeIcon}>
						Score
					</TableHead>
					<TableHead scope="col" icon={ArrowUpDownIcon}>
						Was
					</TableHead>
					<TableHead scope="col" icon={LayersIcon}>
						Status
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{view.rows.map((row) => (
					<TableRow key={row.chunkId}>
						<TableCell className="mc-mono">{row.rank}</TableCell>
						<TableCell>
							<span className="mc-mono">{row.sourcePath}</span>
							<span className="audit-passage-text" title={row.text}>
								{row.text}
							</span>
						</TableCell>
						<TableCell className="mc-mono">{row.score ?? "n/a"}</TableCell>
						<TableCell className="mc-mono">
							<PreviousRank row={row} />
						</TableCell>
						<TableCell
							className="audit-status"
							data-kept={row.kept || undefined}
							data-deciding={isDeciding || undefined}
						>
							{row.kept ? "Kept" : "Not kept"}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

/** One stage of an answer: what it searched, the passages it ranked, what it dropped and why. */
export function AuditStageSection({
	view,
	isDeciding,
	answerScore,
}: {
	view: AuditStageView;
	isDeciding: boolean;
	answerScore: string | null;
}) {
	const titleId = `audit-stage-${view.key}`;
	return (
		<Section
			icon={STAGE_ICONS[view.kind]}
			title={view.label}
			titleId={titleId}
			className="audit-stage"
			aside={
				<span className="audit-stage-meta mc-mono">
					{view.step}
					{view.latency && ` · ${view.latency}`}
					{view.kind === "answer" && answerScore && ` · Correct ${answerScore}`}
				</span>
			}
		>
			{view.searchQueries.length > 0 && (
				<p className="audit-stage-line">
					Searched:{" "}
					<span className="mc-mono">{view.searchQueries.join(" · ")}</span>
				</p>
			)}
			{view.rootFolders.length > 0 && (
				<p className="audit-stage-line">
					Folders:{" "}
					<span className="mc-mono">{view.rootFolders.join(" · ")}</span>
				</p>
			)}
			{view.toolArguments && (
				<p className="audit-stage-line">
					Arguments: <span className="mc-mono">{view.toolArguments}</span>
				</p>
			)}
			{view.note && <p className="hint">{view.note}</p>}
			{view.rows.length > 0 && (
				<PassageTable view={view} isDeciding={isDeciding} />
			)}
			{view.drops.length > 0 && (
				<ul className="audit-drops">
					{view.drops.map((drop) => (
						<li key={`${drop.chunkId}:${drop.reason}`}>
							<span className="mc-mono">{drop.sourcePath}</span>
							<span>{drop.reason}</span>
							{drop.score && <span className="mc-mono">{drop.score}</span>}
							{drop.detail && <span className="mc-sub">{drop.detail}</span>}
						</li>
					))}
				</ul>
			)}
			{view.prompt && (
				<>
					<p className="audit-stage-line mc-sub mc-mono">
						{`${view.prompt.prompt_name} · ${view.prompt.prompt_version}`}
					</p>
					<pre className="prompt-text scroll-visible">{view.prompt.data}</pre>
				</>
			)}
			{view.answer !== null && <AnswerText text={view.answer} />}
		</Section>
	);
}
