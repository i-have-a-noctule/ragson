import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CapabilityTile, type ToolsByName } from "@/features/mcp";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon, ServerIcon } from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	infrastructureCatalogQueryOptions,
	infrastructureConnectionsQueryOptions,
} from "../api/infrastructure-queries";
import { activeConnectionOf } from "../model/infrastructure-catalog";
import { STORAGE_LOGOS } from "../model/storage-logos";
import {
	STORE_CHANGE_TOOLS,
	storeChangePrompt,
	storeChoicesOf,
} from "../model/store-change";

/** The MCP capability that moves a knowledge base to another vector store. */
export function StoreChangeCapability({
	toolsByName,
}: {
	toolsByName: ToolsByName;
}) {
	const catalog = useQuery(infrastructureCatalogQueryOptions());
	const connections = useQuery(infrastructureConnectionsQueryOptions());
	const [pickedType, setPickedType] = useState<string | null>(null);
	const types = catalog.data?.types ?? [];
	const active = activeConnectionOf(connections.data ?? [], "vector_store");
	const activeLabel = types.find(
		(type) => type.infrastructure_type === active?.infrastructure_type,
	)?.display_name;
	const choices = storeChoicesOf(types, connections.data ?? []);
	const target =
		choices.find((choice) => choice.type === pickedType) ?? choices[0];
	const isMissing = target !== undefined && !target.isConnected;
	const targetLabel = target?.label ?? "another vector store";
	return (
		<CapabilityTile
			title="Change infrastructure"
			detail={
				isMissing
					? `${target.label} is not connected yet.`
					: "Index a knowledge base in another vector store."
			}
			action={
				isMissing && (
					<Button asChild variant="text">
						<Link
							to="/infrastructure/connections/new"
							search={{ kind: "vector_store" }}
						>
							Add it in Storage
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				)
			}
			before={{
				picture: (
					<span className="capability-logo">
						{active ? (
							<BrandLogo logo={STORAGE_LOGOS[active.infrastructure_type]} />
						) : (
							<ServerIcon size={40} aria-hidden="true" />
						)}
					</span>
				),
				caption: activeLabel ?? "Your store",
			}}
			after={{
				picture: (
					<span className="capability-logo">
						{target ? (
							<BrandLogo logo={STORAGE_LOGOS[target.type]} />
						) : (
							<ServerIcon size={40} aria-hidden="true" />
						)}
					</span>
				),
				caption: target ? (
					<Select value={target.type} onValueChange={setPickedType}>
						<SelectTrigger
							aria-label="The new vector store"
							className="capability-store-select"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{choices.map((choice) => (
								<SelectItem key={choice.type} value={choice.type}>
									<BrandLogo logo={STORAGE_LOGOS[choice.type]} />
									{choice.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				) : (
					"Another store"
				),
			}}
			prompt={storeChangePrompt(targetLabel)}
			tools={STORE_CHANGE_TOOLS}
			toolsByName={toolsByName}
		/>
	);
}
