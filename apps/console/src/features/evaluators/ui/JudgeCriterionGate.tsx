import type { ReactNode } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { RotateCcwIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { useJudgePrompts } from "../api/judge-prompt-queries";
import type { JudgePromptEntry } from "../model/evaluator-types";

interface JudgeCriterionGateProps {
	/** The criterion of the URL, which can name one that does not exist. */
	criterion: string;
	children: (entry: JudgePromptEntry) => ReactNode;
}

/** Shows the screen of a judge criterion once its prompt is loaded. */
export function JudgeCriterionGate({
	criterion,
	children,
}: JudgeCriterionGateProps) {
	const judgePrompts = useJudgePrompts();
	if (judgePrompts.isPending)
		return (
			<Loader size="page" motion="pulse" label="Loading the judge criterion" />
		);
	const entry = judgePrompts.data?.find(
		(candidate) => candidate.criterion === criterion,
	);
	if (entry) return children(entry);
	return (
		<div className="workspace-section">
			<BackLink to="/evals" label="Evals" />
			<Alert>
				<span>
					{judgePrompts.isError
						? messageOf(judgePrompts.error, "Could not load the judge.")
						: `The judge has no criterion named ${criterion}.`}
				</span>
				{judgePrompts.isError && isRetryable(judgePrompts.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void judgePrompts.refetch()}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Try again
					</Button>
				)}
			</Alert>
		</div>
	);
}
