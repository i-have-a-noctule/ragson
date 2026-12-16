import { useQuery } from "@tanstack/react-query";
import { Button } from "@/shared/ui/button";
import {
	BookOpenIcon,
	DownloadIcon,
	ExternalLinkIcon,
} from "@/shared/ui/icons";
import { mcpStatusQueryOptions } from "../api/mcp-queries";
import type { HostConnection } from "../model/host-connection";
import type { McpSetupStep } from "../model/mcp-hosts";
import { CodeSnippet } from "./CodeSnippet";
import { HostMark } from "./HostMark";
import { McpConnectionCheck } from "./McpConnectionCheck";
import { useFastPollWindow } from "./useFastPollWindow";

interface McpHostDetailProps {
	connection: HostConnection;
	mcpUrl: string;
	isServerRunning: boolean;
}

interface SetupStepProps {
	step: McpSetupStep;
	mcpUrl: string;
	hostLabel: string;
}

function SetupStep({ step, mcpUrl, hostLabel }: SetupStepProps) {
	if (step.kind === "command")
		return (
			<>
				<h3>{step.title}</h3>
				<CodeSnippet code={step.command(mcpUrl)} label="Command" />
			</>
		);
	return (
		<>
			<h3>{step.title}</h3>
			<p className="mcp-step-text mc-mono">{step.filePath}</p>
			<CodeSnippet code={step.snippet(mcpUrl)} label="Config" />
			<p className="mcp-step-text">
				If the file already lists servers, add only the ragson entry and keep
				the others. Restart {hostLabel} after you save.
			</p>
		</>
	);
}

export function McpHostDetail({
	connection,
	mcpUrl,
	isServerRunning,
}: McpHostDetailProps) {
	const { host } = connection;
	const isFastPollWindowOpen = useFastPollWindow();
	const isWaitingForFirstCall =
		isServerRunning && connection.lastCallAt === null && isFastPollWindowOpen;
	useQuery(mcpStatusQueryOptions({ waitingForHost: isWaitingForFirstCall }));
	return (
		<article className="mcp-host-detail" aria-labelledby="mcp-host-title">
			<header className="mcp-host-head">
				<HostMark host={host} />
				<h2 id="mcp-host-title">{host.label}</h2>
			</header>
			<ol className="mcp-steps">
				{host.installLink && (
					<li>
						<h3>Add Ragson in one click</h3>
						<Button asChild variant="text">
							<a href={host.installLink(mcpUrl)}>
								<DownloadIcon size={14} aria-hidden="true" />
								{host.installLabel}
								<ExternalLinkIcon size={14} aria-hidden="true" />
							</a>
						</Button>
					</li>
				)}
				<li>
					<SetupStep step={host.setup} mcpUrl={mcpUrl} hostLabel={host.label} />
				</li>
				<li>
					<McpConnectionCheck connection={connection} />
				</li>
			</ol>
			<Button asChild variant="text">
				<a href={host.docsUrl} target="_blank" rel="noreferrer">
					<BookOpenIcon size={14} aria-hidden="true" />
					{host.label} MCP docs
					<ExternalLinkIcon size={14} aria-hidden="true" />
				</a>
			</Button>
		</article>
	);
}
