import { useQuery } from "@tanstack/react-query";
import {
	type CodingAgentPresence,
	codingAgentPresenceOf,
} from "../model/coding-agent";
import { mcpSummaryOf } from "../model/host-connection";
import { mcpStatusQueryOptions } from "./mcp-queries";

/** Null while the status loads, so a create flow never flashes "No agent connected". */
export function useCodingAgentPresence(): CodingAgentPresence | null {
	const status = useQuery(mcpStatusQueryOptions());
	if (!status.data) return status.isError ? "none" : null;
	return codingAgentPresenceOf(mcpSummaryOf(status.data));
}
