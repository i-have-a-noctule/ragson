import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { Button } from "@/shared/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/shared/ui/command";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";
import {
	connectionModelsQueryOptions,
	localModelsQueryOptions,
	providerCatalogQueryOptions,
} from "../api/provider-queries";
import {
	arrangeModelOptions,
	describeModelOption,
} from "../model/model-catalog";
import type {
	LocalModelRequest,
	ProviderCapability,
} from "../model/provider-types";
import { LocalModelConfirmDialog } from "./LocalModelConfirmDialog";

const NO_LOCAL_MODELS = [] as const;

interface ModelComboboxProps {
	label: string;
	connectionId: string;
	capability: ProviderCapability;
	value: string;
	placeholder?: string;
	supportsLiveListing: boolean;
	onChange: (model: string) => void;
}

export function ModelCombobox({
	label,
	connectionId,
	capability,
	value,
	placeholder,
	supportsLiveListing,
	onChange,
}: ModelComboboxProps) {
	const [listing, setListing] = useState<{ live: boolean } | null>(null);
	const [isOpen, setIsOpen] = useState(false);
	const [isFilteringByInput, setIsFilteringByInput] = useState(false);
	const [downloadRequest, setDownloadRequest] =
		useState<LocalModelRequest | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const models = useQuery({
		...connectionModelsQueryOptions(
			connectionId,
			capability,
			listing?.live ?? false,
		),
		enabled: listing !== null,
	});
	const options = models.data ?? [];
	const hasLocalOptions = options.some((option) => option.source === "local");
	const localModels = useQuery({
		...localModelsQueryOptions(),
		enabled: hasLocalOptions,
	});
	const providerCatalog = useQuery({
		...providerCatalogQueryOptions(),
		enabled: hasLocalOptions,
	});
	const { selectable, downloadable } = arrangeModelOptions(
		options,
		localModels.data ?? NO_LOCAL_MODELS,
	);
	const isUndownloadedLocalModel = downloadable.some(
		({ option }) => option.model === value,
	);

	const openList = () => {
		setListing((current) => current ?? { live: false });
		setIsFilteringByInput(false);
		setIsOpen(true);
	};
	const chooseModel = (model: string) => {
		onChange(model);
		setIsOpen(false);
	};
	const askToDownload = (modelId: string) => {
		setIsOpen(false);
		setDownloadRequest({ modelId, capability });
	};

	return (
		<div className="field">
			<span className="field-label" aria-hidden="true">
				{label}
			</span>
			<div className="model-combobox">
				<Popover open={isOpen} onOpenChange={setIsOpen}>
					<Command label={label} shouldFilter={isFilteringByInput} loop>
						<PopoverAnchor asChild>
							<CommandInput
								ref={inputRef}
								value={value}
								placeholder={placeholder ?? "Pick or type a model id"}
								autoComplete="off"
								spellCheck={false}
								aria-invalid={isUndownloadedLocalModel || undefined}
								onFocus={openList}
								onClick={openList}
								onValueChange={(model) => {
									onChange(model);
									setIsFilteringByInput(true);
									setIsOpen(true);
								}}
							/>
						</PopoverAnchor>
						<PopoverContent
							className="model-combobox-menu"
							onOpenAutoFocus={(event) => event.preventDefault()}
							onInteractOutside={(event) => {
								if (
									event.target instanceof Node &&
									inputRef.current?.contains(event.target)
								)
									event.preventDefault();
							}}
						>
							<CommandList aria-label={`${label} options`}>
								{models.isPending ? (
									<p className="command-empty">Loading models</p>
								) : (
									<CommandEmpty>
										No listed model matches. The id you typed is used as is.
									</CommandEmpty>
								)}
								{selectable.map((option) => (
									<CommandItem
										key={option.model}
										value={option.model}
										onSelect={chooseModel}
									>
										<span className="model-combobox-id">{option.model}</span>
										<span className="menu-item-meta">
											{describeModelOption(option)}
										</span>
									</CommandItem>
								))}
								{downloadable.length > 0 && (
									<CommandGroup heading="Not downloaded">
										{downloadable.map(({ option, isDownloading }) => (
											<CommandItem
												key={option.model}
												value={`${option.model} download`}
												className="model-combobox-download-item"
												disabled={isDownloading}
												onSelect={() => askToDownload(option.model)}
											>
												<span className="model-combobox-id">
													{option.model}
												</span>
												<span className="model-combobox-download">
													{isDownloading ? (
														"Downloading"
													) : (
														<>
															<Download size={12} aria-hidden="true" />
															Download
														</>
													)}
												</span>
											</CommandItem>
										))}
									</CommandGroup>
								)}
							</CommandList>
						</PopoverContent>
					</Command>
				</Popover>
				{supportsLiveListing && (
					<Button
						type="button"
						variant="text"
						aria-busy={models.isFetching || undefined}
						onClick={() => setListing({ live: true })}
					>
						<RefreshCw size={12} aria-hidden="true" /> Refresh from provider
					</Button>
				)}
			</div>
			{models.isError && (
				<p className="field-error">
					{messageOf(models.error, "Could not load models.")}
				</p>
			)}
			{isUndownloadedLocalModel && (
				<p className="field-error">
					Download this model before using it. Open the list and pick Download.
				</p>
			)}
			<LocalModelConfirmDialog
				request={downloadRequest}
				canWrite={providerCatalog.data?.admin_token_configured ?? false}
				onClose={() => setDownloadRequest(null)}
				onStarted={() => setDownloadRequest(null)}
			/>
		</div>
	);
}
