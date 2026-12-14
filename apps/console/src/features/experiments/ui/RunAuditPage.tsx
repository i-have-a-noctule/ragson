import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useStrategyDirectory } from "@/features/strategies";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatPercent } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ListTreeIcon, RotateCcwIcon, UsersIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	experimentQueryOptions,
	runAuditQueryOptions,
} from "../api/experiment-queries";
import { contenderNamesOf } from "../model/contender-labels";
import type { RunAuditSearch } from "../model/experiment-detail-search";
import {
	AUDIT_FLOW_KINDS,
	type AuditStageView,
	auditStageViews,
	decidingStageKey,
} from "../model/run-audit";
import { AuditStageSection } from "./AuditStageSection";

interface RunAuditPageProps {
	experimentId: string;
	caseId: string;
	search: RunAuditSearch;
}

function AuditFlow({ views }: { views: readonly AuditStageView[] }) {
	return (
		<div
			className="pipeline-flow audit-flow"
			role="img"
			aria-label={`Stages: ${views.map((view) => view.label).join(", ")}`}
		>
			{views.map((view) => (
				<span key={view.key} className="pipeline-flow-column">
					<span
						className="pipeline-flow-node"
						data-kind={AUDIT_FLOW_KINDS[view.kind]}
					>
						{view.label}
					</span>
				</span>
			))}
		</div>
	);
}

function RunAuditBody({
	experimentId,
	caseId,
	contenderId,
}: {
	experimentId: string;
	caseId: string;
	contenderId: string;
}) {
	const auditQuery = useQuery(
		runAuditQueryOptions(experimentId, caseId, contenderId),
	);
	if (auditQuery.isPending)
		return <Loader size="page" motion="trace" label="Loading the audit" />;
	if (auditQuery.isError)
		return (
			<Alert>
				<span>{messageOf(auditQuery.error, "Could not load this audit.")}</span>
				{isRetryable(auditQuery.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void auditQuery.refetch()}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Try again
					</Button>
				)}
			</Alert>
		);
	const audit = auditQuery.data;
	const views = auditStageViews(audit.stages);
	const isRunUnfinished =
		audit.status === "pending" || audit.status === "running";
	if (isRunUnfinished)
		return (
			<EmptyState icon={ListTreeIcon} title="This answer is still running">
				The audit shows once the run of this contender finishes. Open it again
				then.
			</EmptyState>
		);
	if (audit.status === "cancelled")
		return (
			<EmptyState icon={ListTreeIcon} title="This run was cancelled">
				The experiment stopped before this contender answered the question.
			</EmptyState>
		);
	if (views.length === 0)
		return (
			<EmptyState icon={ListTreeIcon} title="No audit for this answer">
				{audit.error
					? `The run failed before it recorded a stage: ${audit.error}`
					: "This answer was saved before runs recorded their stages. Run the experiment again to audit it."}
			</EmptyState>
		);
	const decidingKey = decidingStageKey(views);
	const answerScore =
		audit.correctness === null ? null : formatPercent(audit.correctness);
	return (
		<>
			<AuditFlow views={views} />
			{views.map((view) => (
				<AuditStageSection
					key={view.key}
					view={view}
					isDeciding={view.key === decidingKey}
					answerScore={answerScore}
				/>
			))}
		</>
	);
}

/** Level 2: one answer of one contender, stage by stage, from the query to the answer. */
export function RunAuditPage({
	experimentId,
	caseId,
	search,
}: RunAuditPageProps) {
	const navigate = useNavigate();
	const directory = useStrategyDirectory();
	const experimentQuery = useQuery(experimentQueryOptions(experimentId));
	const experiment = experimentQuery.data;
	const contenders = experiment?.contenders ?? [];
	const names = contenderNamesOf(contenders, directory);
	const contenderId =
		search.contender ?? experiment?.baseline_contender_id ?? null;
	const question =
		experiment?.cases.find((caseResult) => caseResult.case.case_id === caseId)
			?.case.question ?? null;
	const showContender = (contender: string) =>
		void navigate({
			to: "/experiments/$experimentId/cases/$caseId",
			params: { experimentId, caseId },
			search: { ...search, contender },
			replace: true,
		});
	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink
					to="/experiments/$experimentId"
					params={{ experimentId }}
					search={{
						view: "questions",
						questions: search.questions,
						order: search.order,
						fromTestset: search.fromTestset,
						knowledgeBase: search.knowledgeBase,
					}}
					label="Experiment"
				/>
				<PageHeader
					icon={ListTreeIcon}
					title="Question audit"
					titleId="run-audit-title"
					description={question ?? undefined}
					actions={
						contenderId && (
							<Select value={contenderId} onValueChange={showContender}>
								<SelectTrigger
									className="audit-contender-trigger"
									aria-label="Contender"
								>
									<UsersIcon size={14} aria-hidden="true" />
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{contenders.map((contender) => (
										<SelectItem
											key={contender.contender_id}
											value={contender.contender_id}
										>
											{names.get(contender.contender_id)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						)
					}
				/>
				{experimentQuery.isPending && (
					<Loader size="page" motion="trace" label="Loading the experiment" />
				)}
				{experimentQuery.isError && (
					<Alert>
						<span>
							{messageOf(
								experimentQuery.error,
								"Could not load this experiment.",
							)}
						</span>
					</Alert>
				)}
				{contenderId && (
					<RunAuditBody
						key={contenderId}
						experimentId={experimentId}
						caseId={caseId}
						contenderId={contenderId}
					/>
				)}
			</div>
		</div>
	);
}
