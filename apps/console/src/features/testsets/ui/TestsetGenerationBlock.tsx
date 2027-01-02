import {
	ESTIMATED_COST_LABEL,
	formatCost,
	formatDateTime,
	formatInt,
} from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { SparklesIcon } from "@/shared/ui/icons";
import { Markdown } from "@/shared/ui/Markdown";
import { GENERATION_DEPTHS } from "../model/generation-depths";
import type { TestsetGenerationSummary } from "../model/testset-types";
import { TestPlanTable } from "./TestPlanTable";

export function TestsetGenerationBlock({
	generation,
}: {
	generation: TestsetGenerationSummary;
}) {
	return (
		<section className="block" aria-labelledby="testset-generation-title">
			<div className="block-head">
				<h2 className="panel-title" id="testset-generation-title">
					<SparklesIcon className="title-icon" aria-hidden="true" />
					How an agent wrote this test set
				</h2>
				<p className="hint">
					<code className="index-chip">{generation.model}</code> wrote{" "}
					{formatInt(generation.cases_kept)} cases on{" "}
					{formatDateTime(generation.generated_at)}. The evidence check dropped{" "}
					{formatInt(generation.cases_dropped)}. Cost:{" "}
					{formatCost(
						generation.usage?.cost_usd,
						generation.usage?.cost_is_estimated,
					)}
					{generation.usage?.cost_is_estimated && ` ${ESTIMATED_COST_LABEL}`}.
					{generation.depth &&
						` Depth: ${GENERATION_DEPTHS[generation.depth].title}.`}
				</p>
			</div>
			{generation.images_skipped_reason && (
				<Alert tone="notice">{generation.images_skipped_reason}.</Alert>
			)}
			<Markdown className="subhead" text={generation.plan.summary} />
			<TestPlanTable plan={generation.plan} />
		</section>
	);
}
