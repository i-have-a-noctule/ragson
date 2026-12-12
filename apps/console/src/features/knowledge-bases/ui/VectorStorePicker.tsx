import { Link } from "@tanstack/react-router";
import { useId } from "react";
import {
	type InfrastructureConnectionView,
	STORAGE_LOGOS,
} from "@/features/infrastructure";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { ArrowRightIcon, PlusIcon, ServerIcon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { VECTOR_STORE_SETUP_PROMPT } from "../model/vector-store-setup-prompt";

interface VectorStorePickerProps {
	/** The working vector store connections, the active one first. */
	connections: InfrastructureConnectionView[];
	value: string;
	onValueChange: (connectionId: string) => void;
}

/** Where a new index is stored. One working store shows how to add a second one to compare. */
export function VectorStorePicker({
	connections,
	value,
	onValueChange,
}: VectorStorePickerProps) {
	const fieldId = useId();
	if (connections.length === 0) return null;
	return (
		<>
			<div className="field">
				<Label htmlFor={fieldId} icon={ServerIcon}>
					Vector store
				</Label>
				<Select value={value} onValueChange={onValueChange}>
					<SelectTrigger id={fieldId}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{connections.map((connection) => (
							<SelectItem
								key={connection.connection_id}
								value={connection.connection_id}
							>
								<span className="logo-option">
									<BrandLogo
										logo={STORAGE_LOGOS[connection.infrastructure_type]}
									/>
									{connection.display_name}
									{connection.active && (
										<span className="tag tag-changed">default</span>
									)}
								</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			{connections.length === 1 && (
				<Alert tone="notice" announces={false}>
					<strong>Compare vector stores</strong>
					<span>
						Build the same index in a second vector store, then put both in one
						experiment to compare their latency.
					</span>
					<span className="run-actions">
						<Button asChild variant="text">
							<Link
								to="/infrastructure/connections/new"
								search={{ kind: "vector_store" }}
							>
								<PlusIcon size={14} aria-hidden="true" />
								Add connection
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Link>
						</Button>
						<CopyPromptButton prompt={VECTOR_STORE_SETUP_PROMPT} />
					</span>
				</Alert>
			)}
		</>
	);
}
