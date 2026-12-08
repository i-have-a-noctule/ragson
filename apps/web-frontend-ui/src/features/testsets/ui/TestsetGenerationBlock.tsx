import { Sparkles } from "lucide-react";
import { formatCost, formatDateTime, formatInt } from "@/shared/lib/format";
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
					<Sparkles className="title-icon" aria-hidden="true" />
					How an agent wrote this test set
				</h2>
				<p className="hint">
					<code className="index-chip">{generation.model}</code> wrote{" "}
					{formatInt(generation.cases_kept)} cases on{" "}
					{formatDateTime(generation.generated_at)}. The evidence check dropped{" "}
					{formatInt(generation.cases_dropped)}. Cost:{" "}
					{formatCost(generation.usage?.cost_usd)}.
					{generation.depth &&
						` Depth: ${GENERATION_DEPTHS[generation.depth].title}.`}
				</p>
			</div>
			<p className="subhead">{generation.plan.summary}</p>
			<TestPlanTable plan={generation.plan} />
		</section>
	);
}
