import type { ReactNode } from "react";
import {
	CheckIcon,
	CpuIcon,
	type IconComponent,
	ServerIcon,
	SparklesIcon,
	SplitIcon,
} from "@/shared/ui/icons";
import {
	INDEX_BUILD_STEP_COUNT,
	INDEX_BUILD_STEP_TITLES,
	type IndexBuildStep,
	PIPELINE_STAGES,
	type PipelineStageId,
	stageStateOf,
} from "../model/index-build-steps";

const STAGE_ICONS: Record<PipelineStageId, IconComponent> = {
	split: SplitIcon,
	context: SparklesIcon,
	embed: CpuIcon,
	store: ServerIcon,
};

const STEPS: readonly IndexBuildStep[] = [1, 2];

export interface PipelineStageContent {
	value: ReactNode;
	meta: ReactNode;
	/** A stage that calls a language model takes the violet tint of model stages. */
	callsModel?: boolean;
}

interface IndexPipelineMapProps {
	step: IndexBuildStep;
	stages: Record<PipelineStageId, PipelineStageContent>;
	/** Why step 2 cannot open yet, or null when it can. */
	stepTwoBlocker: string | null;
	onStep: (step: IndexBuildStep) => void;
}

/** The four stages of the build as one diagram; it is also the step indicator of the screen. */
export function IndexPipelineMap({
	step,
	stages,
	stepTwoBlocker,
	onStep,
}: IndexPipelineMapProps) {
	return (
		<nav className="index-pipeline" aria-label="Index pipeline">
			<ol className="index-pipeline-stages">
				{PIPELINE_STAGES.map((stage) => {
					const state = stageStateOf(stage.step, step);
					const content = stages[stage.id];
					const Icon = STAGE_ICONS[stage.id];
					const isBlocked = stage.step === 2 && stepTwoBlocker !== null;
					return (
						<li
							key={stage.id}
							className="index-pipeline-stage"
							data-state={state}
						>
							<button
								type="button"
								className="index-pipeline-node"
								data-model={content.callsModel || undefined}
								aria-current={state === "current" ? "step" : undefined}
								disabled={isBlocked && state !== "current"}
								title={isBlocked ? (stepTwoBlocker ?? undefined) : undefined}
								onClick={() => onStep(stage.step)}
							>
								<span className="index-pipeline-head">
									<Icon className="index-pipeline-icon" aria-hidden="true" />
									<span className="index-pipeline-label">{stage.label}</span>
									{state === "done" && (
										<CheckIcon
											className="index-pipeline-done"
											aria-label="Set"
										/>
									)}
								</span>
								<span className="index-pipeline-value">{content.value}</span>
								<span className="index-pipeline-meta">{content.meta}</span>
							</button>
						</li>
					);
				})}
			</ol>
			<ol className="index-pipeline-steps" aria-label="Steps">
				{STEPS.map((stepNumber) => (
					<li
						key={stepNumber}
						className="index-pipeline-step"
						data-step={stepNumber}
						data-state={stageStateOf(stepNumber, step)}
					>
						<span className="index-pipeline-step-number">
							Step {stepNumber} of {INDEX_BUILD_STEP_COUNT}
						</span>
						{INDEX_BUILD_STEP_TITLES[stepNumber]}
					</li>
				))}
			</ol>
		</nav>
	);
}
