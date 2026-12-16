import { Link } from "@tanstack/react-router";
import {
	type InfrastructureConnectionView,
	STORAGE_LOGOS,
} from "@/features/infrastructure";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { ArrowRightIcon, PlusIcon, ServerIcon } from "@/shared/ui/icons";
import {
	describeVectorFormats,
	type IndexOptionCatalog,
} from "../model/index-options";
import { VECTOR_STORE_SETUP_PROMPT } from "../model/vector-store-setup-prompt";
import { PickCard } from "./PickCard";

interface VectorStorePickerProps {
	/** The working vector store connections, the active one first. */
	connections: InfrastructureConnectionView[];
	catalog: IndexOptionCatalog | undefined;
	value: string;
	onValueChange: (connectionId: string) => void;
}

/** Where a new index is stored, one card for each store. One working store shows how to add a second one to compare. */
export function VectorStorePicker({
	connections,
	catalog,
	value,
	onValueChange,
}: VectorStorePickerProps) {
	if (connections.length === 0) return null;
	return (
		<fieldset className="form-step">
			<legend className="form-step-title">
				<ServerIcon aria-hidden="true" />
				Vector store
			</legend>
			<div className="pick-grid vector-store-list scroll-visible">
				{connections.map((connection) => (
					<PickCard
						key={connection.connection_id}
						name="vector_store"
						value={connection.connection_id}
						checked={connection.connection_id === value}
						mark={
							<BrandLogo logo={STORAGE_LOGOS[connection.infrastructure_type]} />
						}
						title={connection.display_name}
						tag={connection.active ? "default" : undefined}
						summary={describeVectorFormats(
							catalog,
							connection.infrastructure_type,
						)}
						onChoose={() => onValueChange(connection.connection_id)}
					/>
				))}
			</div>
			<p className="run-actions vector-store-add">
				<Button asChild variant="text">
					<Link
						to="/infrastructure/connections/new"
						search={{ kind: "vector_store" }}
					>
						<PlusIcon size={14} aria-hidden="true" />
						Add a vector store
						<ArrowRightIcon size={14} aria-hidden="true" />
					</Link>
				</Button>
				{connections.length === 1 && (
					<>
						<CopyPromptButton prompt={VECTOR_STORE_SETUP_PROMPT} />
						<span className="hint">
							Build the same index in a second store to compare their latency.
						</span>
					</>
				)}
			</p>
		</fieldset>
	);
}
