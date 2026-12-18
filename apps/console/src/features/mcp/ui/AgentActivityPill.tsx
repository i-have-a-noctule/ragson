import { useNow } from "@/shared/hooks/useNow";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@/shared/ui/hover-card";
import { useAgentActivity } from "../api/agent-activity-stream";
import {
	agentViewsOf,
	newestAction,
	pillHeadline,
} from "../model/agent-activity-view";
import { AgentActivityCard } from "./AgentActivityCard";
import { HostMark } from "./HostMark";

const CARD_OPEN_DELAY_MS = 150;
const CARD_CLOSE_DELAY_MS = 200;

/**
 * The coding agents at work in Ragson, at the bottom right of every console screen. A hover or a
 * focus opens the card; the pill itself has no action, so it is no button.
 */
export function AgentActivityPill() {
	const activity = useAgentActivity();
	const now = useNow((activity?.agents.length ?? 0) > 0);
	const agents = agentViewsOf(activity, now);
	const latest = newestAction(agents);
	const announcement =
		latest === null ? "" : `${pillHeadline(agents)}. ${latest.sentence}`;
	return (
		<>
			{latest !== null && (
				<HoverCard
					openDelay={CARD_OPEN_DELAY_MS}
					closeDelay={CARD_CLOSE_DELAY_MS}
				>
					<HoverCardTrigger asChild>
						<div
							className="agent-pill"
							data-in-flight={latest.isOpen}
							data-failed={latest.state === "failed"}
							// biome-ignore lint/a11y/noNoninteractiveTabindex: a focus opens the read-only card; a button role would promise an action
							tabIndex={0}
						>
							<span className="agent-pill-marks" aria-hidden="true">
								{agents.map((agent) => (
									<HostMark key={agent.clientName} host={agent.host} />
								))}
							</span>
							<span className="agent-pill-lines">
								<span className="agent-pill-headline">
									{pillHeadline(agents)}
								</span>
								<span className="agent-pill-action">{latest.sentence}</span>
							</span>
						</div>
					</HoverCardTrigger>
					<HoverCardContent side="top" align="end" className="agent-card-layer">
						<AgentActivityCard agents={agents} now={now} />
					</HoverCardContent>
				</HoverCard>
			)}
			{/* Mounted before the first agent call, so a screen reader hears it. */}
			<p className="sr-only" aria-live="polite">
				{announcement}
			</p>
		</>
	);
}
