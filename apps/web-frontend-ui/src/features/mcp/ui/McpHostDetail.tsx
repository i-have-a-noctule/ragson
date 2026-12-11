import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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

interface McpHostDetailProps {
	connection: HostConnection;
	mcpUrl: string;
	isServerRunning: boolean;
}

const FAST_POLL_WINDOW_MS = 120_000;

// A host that never calls must not keep the 2 s poll for as long as the screen stays open.
function useFastPollWindow() {
	const [isOpen, setIsOpen] = useState(true);
	useEffect(() => {
		const closeTimer = window.setTimeout(
			() => setIsOpen(false),
			FAST_POLL_WINDOW_MS,
		);
		return () => window.clearTimeout(closeTimer);
	}, []);
	return isOpen;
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
				{host.setup.map((step) => (
					<li key={step.title}>
						<SetupStep step={step} mcpUrl={mcpUrl} hostLabel={host.label} />
					</li>
				))}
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
