export { useCodingAgentPresence } from "./api/coding-agent-queries";
export { mcpKeys, mcpStatusQueryOptions } from "./api/mcp-queries";
export {
	type CodingAgentPresence,
	codingAgentPresenceOf,
} from "./model/coding-agent";
export {
	type CodingAgentAction,
	type CodingAgentFact,
	codingAgentPrompt,
} from "./model/coding-agent-prompt";
export {
	type ConnectAgentSearch,
	connectAgentSearchSchema,
} from "./model/connect-agent-search";
export { type McpSummary, mcpSummaryOf } from "./model/host-connection";
export { type McpSearch, mcpSearchSchema } from "./model/mcp-search";
export type { McpStatus } from "./model/mcp-types";
export { AgentActivityPill } from "./ui/AgentActivityPill";
export {
	CapabilityTile,
	type ToolsByName,
} from "./ui/CapabilityTile";
export { CodingAgentMark } from "./ui/CodingAgentMark";
export { CodingAgentOption } from "./ui/CodingAgentOption";
export {
	ConnectAgentPage,
	type GateLayoutProps,
} from "./ui/ConnectAgentPage";
export { McpPage } from "./ui/McpPage";
