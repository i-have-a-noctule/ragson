import { AlertIcon, ClockIcon } from "@/shared/ui/icons";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/shared/ui/tooltip";
import {
	isPendingReason,
	TESTSET_ATTENTION_MESSAGES,
	TESTSET_STATUS_TITLES,
	type TestsetAttention,
} from "../model/testset-readiness";

/** A status signal on a testset that can not run yet: the reason is its tooltip and its accessible name. */
export function TestsetAttentionMark({
	attention,
}: {
	attention: TestsetAttention;
}) {
	const message = TESTSET_ATTENTION_MESSAGES[attention];
	const isPending = isPendingReason(attention);
	const title = isPending
		? TESTSET_STATUS_TITLES.not_ready
		: TESTSET_STATUS_TITLES.attention;
	const Icon = isPending ? ClockIcon : AlertIcon;
	return (
		<TooltipProvider delayDuration={300}>
			<Tooltip>
				<TooltipTrigger asChild>
					<span
						className="testset-attention"
						data-tone={isPending ? "pending" : "error"}
						role="img"
						aria-label={`${title}: ${message}`}
					>
						<Icon aria-hidden="true" />
					</span>
				</TooltipTrigger>
				<TooltipContent>{message}</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
}
