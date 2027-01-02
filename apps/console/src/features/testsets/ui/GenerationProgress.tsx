import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { ApiError, HTTP_NOT_FOUND } from "@/shared/api/errors";
import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import {
	ESTIMATED_COST_LABEL,
	formatCost,
	formatInt,
} from "@/shared/lib/format";
import { progressPercent } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { SparklesIcon, XIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import { testsetGenerationQueryOptions } from "../api/testset-generation-queries";
import { useCancelTestsetGeneration } from "../api/testset-mutations";
import { GENERATION_MESSAGES } from "../model/generation-messages";
import { generationCaption, targetCaseCount } from "../model/generation-steps";
import type { TestsetGeneration } from "../model/testset-types";
import { GenerationActivity } from "./GenerationActivity";
import { TestPlanTable } from "./TestPlanTable";

const isForgotten = (error: Error) =>
	error instanceof ApiError && error.status === HTTP_NOT_FOUND;

function RunningGeneration({ generation }: { generation: TestsetGeneration }) {
	const message = useRotatingMessage(GENERATION_MESSAGES);
	const cancelGeneration = useCancelTestsetGeneration(generation.generation_id);
	return (
		<>
			<ProgressBar
				motion="fill"
				percent={progressPercent(generation.progress)}
				label="Test set generation progress"
				caption={generationCaption(generation.progress)}
				message={message}
			/>
			<div className="run-actions">
				<ConfirmButton
					label="Cancel generation"
					confirmLabel="Cancel and discard the cases"
					confirmNote="The cases written so far are discarded. Nothing is saved."
					tone="danger"
					labelIcon={XIcon}
					onConfirm={async () => {
						// The mutation state shows a failure in the alert below.
						await cancelGeneration.mutateAsync().catch(() => undefined);
					}}
				/>
			</div>
			{cancelGeneration.isError && (
				<Alert>
					<span>
						{messageOf(
							cancelGeneration.error,
							"Could not cancel this generation.",
						)}
					</span>
				</Alert>
			)}
		</>
	);
}

function FinishedGeneration({ generation }: { generation: TestsetGeneration }) {
	if (generation.status === "cancelled")
		return (
			<div className="draft-stages">
				<div className="draft-stage">
					<span>The generation was cancelled, so no test set was saved.</span>
					<StatusPill status="cancelled" />
				</div>
				<div className="run-actions">
					<Button asChild variant="quiet">
						<Link
							to="/testsets/generate"
							search={{ knowledgeBaseId: generation.knowledge_base_id }}
						>
							<SparklesIcon size={14} aria-hidden="true" />
							Start a new one
						</Link>
					</Button>
				</div>
			</div>
		);
	if (generation.status === "failed")
		return (
			<Alert>
				<span>{generation.error ?? "The generation failed."}</span>
				<Button asChild variant="quiet">
					<Link
						to="/testsets/generate"
						search={{ knowledgeBaseId: generation.knowledge_base_id }}
					>
						Try again
					</Link>
				</Button>
			</Alert>
		);
	return (
		<div className="draft-stages">
			<div className="draft-stage">
				<span>
					{formatInt(generation.cases_kept)} cases kept,{" "}
					{formatInt(generation.cases_dropped)} dropped by the evidence check.
					Cost:{" "}
					{formatCost(
						generation.usage?.cost_usd,
						generation.usage?.cost_is_estimated,
					)}
					{generation.usage?.cost_is_estimated && ` ${ESTIMATED_COST_LABEL}`}.
				</span>
				<StatusPill status="done" label="Saved" />
			</div>
			{generation.testset_id && (
				<div className="run-actions">
					<Button asChild variant="primary">
						<Link
							to="/testsets/$testsetId"
							params={{ testsetId: generation.testset_id }}
						>
							Open test set
						</Link>
					</Button>
				</div>
			)}
		</div>
	);
}

export function GenerationProgress({ generationId }: { generationId: string }) {
	const generationQuery = useQuery(testsetGenerationQueryOptions(generationId));
	if (generationQuery.isPending)
		return <Loader motion="fill" label="Loading the generation" />;
	if (generationQuery.isError)
		return (
			<Alert>
				<span>
					{isForgotten(generationQuery.error)
						? "This generation is no longer running."
						: messageOf(
								generationQuery.error,
								"Could not load the generation.",
							)}
				</span>
				<Button asChild variant="quiet">
					<Link to="/testsets/generate">Start a new one</Link>
				</Button>
			</Alert>
		);
	const generation = generationQuery.data;
	const isRunning =
		generation.status === "pending" || generation.status === "running";
	return (
		<section className="block" aria-labelledby="generation-progress-title">
			<div className="block-head">
				<h2 className="panel-title" id="generation-progress-title">
					<SparklesIcon className="title-icon" aria-hidden="true" />
					{isRunning ? "Writing a test set for" : "Test set for"}{" "}
					{generation.knowledge_base_name}
				</h2>
				<p className="hint">
					<code className="index-chip">{generation.language_model.model}</code>{" "}
					{isRunning
						? `is writing ${formatInt(targetCaseCount(generation))} cases. This page updates on its own.`
						: `was asked for ${formatInt(targetCaseCount(generation))} cases.`}
				</p>
			</div>
			{isRunning ? (
				<RunningGeneration generation={generation} />
			) : (
				<FinishedGeneration generation={generation} />
			)}
			<GenerationActivity generationId={generation.generation_id} />
			{generation.plan && (
				<>
					<p className="subhead">{generation.plan.summary}</p>
					<TestPlanTable plan={generation.plan} />
				</>
			)}
		</section>
	);
}
