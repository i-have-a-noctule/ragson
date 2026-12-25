import { cn } from "@/shared/lib/cn";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { AgentIcon } from "@/shared/ui/icons";
import { useConnectedAgentHost } from "../api/connected-agent-host";

/** The logo of the agent that called last, or the agent icon when there is none to show. */
export function CodingAgentMark({ className }: { className?: string }) {
	const logo = useConnectedAgentHost()?.logo;
	if (!logo) return <AgentIcon className={className} aria-hidden="true" />;
	return (
		<BrandLogo logo={logo} className={cn("coding-agent-mark", className)} />
	);
}
