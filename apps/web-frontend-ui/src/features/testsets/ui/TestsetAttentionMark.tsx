import { AlertIcon } from "@/shared/ui/icons";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/shared/ui/tooltip";
import {
	TESTSET_ATTENTION_MESSAGES,
	type TestsetAttention,
} from "../model/testset-readiness";

/** A status signal on a testset that can not run yet: the reason is its tooltip and its accessible name. */
export function TestsetAttentionMark({
	attention,
}: {
	attention: TestsetAttention;
}) {
	const message = TESTSET_ATTENTION_MESSAGES[attention];
	return (
		<TooltipProvider delayDuration={300}>
			<Tooltip>
				<TooltipTrigger asChild>
					<span
						className="testset-attention"
						role="img"
						aria-label={`Needs attention: ${message}`}
					>
						<AlertIcon aria-hidden="true" />
					</span>
				</TooltipTrigger>
				<TooltipContent>{message}</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
}
