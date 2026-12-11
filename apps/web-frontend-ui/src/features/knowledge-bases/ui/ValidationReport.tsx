import { formatInt } from "@/shared/lib/format";
import {
	AlertIcon,
	DocumentIcon,
	HashIcon,
	MessageSquareIcon,
	ShieldCheckIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type {
	KnowledgeBaseDraft,
	ValidationFinding,
} from "../model/knowledge-base-draft-types";
import { VISIBLE_TABLE_ROWS } from "../model/review-tables";

const OKFLINT_VALIDATOR = "okflint";

const countLabel = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

function FindingTable({
	findings,
}: {
	findings: readonly ValidationFinding[];
}) {
	return (
		<Table
			className="validation-table"
			containerClassName="table-scroll-capped"
		>
			<caption className="sr-only">Validation errors and warnings</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={AlertIcon}>
						Severity
					</TableHead>
					<TableHead scope="col" icon={HashIcon}>
						Code
					</TableHead>
					<TableHead scope="col" icon={DocumentIcon}>
						File
					</TableHead>
					<TableHead scope="col" icon={MessageSquareIcon}>
						Message
					</TableHead>
					<TableHead scope="col" icon={ShieldCheckIcon}>
						Validator
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{findings.map((finding) => (
					<TableRow
						key={`${finding.validator}:${finding.code}:${finding.path ?? ""}:${finding.message}`}
					>
						<TableCell>
							{finding.severity === "error" ? (
								<StatusPill status="failed" label="Error" />
							) : (
								<StatusPill status="pending" label="Warning" />
							)}
						</TableCell>
						<TableCell className="validation-code">{finding.code}</TableCell>
						<TableCell className="validation-path">
							{finding.path ?? <span className="hint">Bundle</span>}
						</TableCell>
						<TableCell>{finding.message}</TableCell>
						<TableCell className="validation-code">
							{finding.validator}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

type ValidationReportProps = Pick<
	KnowledgeBaseDraft,
	"findings" | "validators_run"
>;

export function ValidationReport({
	findings,
	validators_run: validatorsRun,
}: ValidationReportProps) {
	const errors = findings.filter((finding) => finding.severity === "error");
	const warnings = findings.filter((finding) => finding.severity === "warning");
	const rows = [...errors, ...warnings];
	const hasOkflint = validatorsRun.includes(OKFLINT_VALIDATOR);
	return (
		<section className="block" aria-labelledby="draft-validation-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-validation-title">
					<ShieldCheckIcon className="title-icon" aria-hidden="true" />
					Validation
				</h2>
				<p className="hint">
					Checked with{" "}
					{validatorsRun.length ? validatorsRun.join(" and ") : "no validator"}.
					{!hasOkflint &&
						" okflint is not installed on the server, so its conventions were not checked."}
				</p>
			</div>
			{rows.length === 0 ? (
				<p className="form-note">No errors or warnings.</p>
			) : (
				<>
					<p className="table-summary">
						<span>
							{countLabel(errors.length, "error")},{" "}
							{countLabel(warnings.length, "warning")}
						</span>
						{rows.length > VISIBLE_TABLE_ROWS && (
							<span className="hint">Scroll the table to see all of them.</span>
						)}
					</p>
					<FindingTable findings={rows} />
				</>
			)}
		</section>
	);
}
