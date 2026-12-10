import { Cable } from "lucide-react";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import type { McpHost } from "../model/mcp-hosts";

export function HostMark({ host }: { host: McpHost }) {
	if (host.logo)
		return <BrandLogo logo={host.logo} className="mcp-host-mark" />;
	return <Cable className="mcp-host-mark" aria-hidden="true" />;
}
