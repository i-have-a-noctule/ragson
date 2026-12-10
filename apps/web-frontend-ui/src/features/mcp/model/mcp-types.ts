import type { components } from "@/shared/api/schema.gen";

export type McpStatus = components["schemas"]["McpStatus"];
export type McpClientStatus = components["schemas"]["McpClientStatus"];
export type McpToolStatus = components["schemas"]["McpToolStatus"];
export type McpServerState = McpStatus["server_state"];
export type McpToolEffect = McpToolStatus["effect"];
