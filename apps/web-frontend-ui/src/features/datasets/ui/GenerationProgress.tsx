import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { messageOf } from "@/shared/api/api-error";
import { ApiError, HTTP_NOT_FOUND } from "@/shared/api/errors";
import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import { formatCost, formatInt } from "@/shared/lib/format";
import { progressPercent } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import { datasetGenerationQueryOptions } from "../api/dataset-generation-queries";
import type { DatasetGeneration } from "../model/dataset-types";
import { GENERATION_MESSAGES } from "../model/generation-messages";
import { generationCaption, targetCaseCount } from "../model/generation-steps";
import { TestPlanTable } from "./TestPlanTable";

const isForgotten = (error: Error) =>
	error instanceof ApiError && error.status === HTTP_NOT_FOUND;

function RunningGeneration({ generation }: { generation: DatasetGeneration }) {
	const message = useRotatingMessage(GENERATION_MESSAGES);
	return (
		<ProgressBar
			percent={progressPercent(generation.progress)}
			label="Dataset generation progress"
			caption={generationCaption(generation.progress)}
			message={message}
		/>
	);
}

function FinishedGeneration({ generation }: { generation: DatasetGeneration }) {
	if (generation.status === "failed")
		return (
			<Alert>
				<span>{generation.error ?? "The generation failed."}</span>
				<Button asChild variant="quiet">
					<Link
						to="/datasets/generate"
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
					Cost: {formatCost(generation.usage?.cost_usd)}.
				</span>
				<StatusPill status="done" label="Saved" />
			</div>
			{generation.dataset_id && (
				<div className="run-actions">
					<Button asChild variant="primary">
						<Link
							to="/datasets/$datasetId"
							params={{ datasetId: generation.dataset_id }}
						>
							Open dataset
						</Link>
					</Button>
				</div>
			)}
		</div>
	);
}

export function GenerationProgress({ generationId }: { generationId: string }) {
	const generationQuery = useQuery(datasetGenerationQueryOptions(generationId));
	if (generationQuery.isPending)
		return <span className="skeleton skeleton-node" />;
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
					<Link to="/datasets/generate">Start a new one</Link>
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
					<Sparkles className="title-icon" aria-hidden="true" />
					{isRunning ? "Writing a dataset for" : "Dataset for"}{" "}
					{generation.knowledge_base_id}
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
			{generation.plan && (
				<>
					<p className="subhead">{generation.plan.summary}</p>
					<TestPlanTable plan={generation.plan} />
				</>
			)}
		</section>
	);
}
