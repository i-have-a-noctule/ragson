import { useQuery } from "@tanstack/react-query";
import { Fragment, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/shared/ui/command";
import {
	ChevronDownIcon,
	DownloadIcon,
	ExternalLinkIcon,
	RefreshIcon,
} from "@/shared/ui/icons";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	connectionModelsQueryOptions,
	localModelsQueryOptions,
} from "../api/provider-queries";
import {
	arrangeModelOptions,
	describeModelOption,
} from "../model/model-catalog";
import {
	benchmarkSourcesOf,
	describeBenchmarkSource,
	formatBenchmark,
	formatHardware,
	sourcesHeading,
} from "../model/model-option-facts";
import { modelCreatorLogo, modelLogo } from "../model/provider-logos";
import {
	isFromCreator,
	modelCreatorLabel,
	modelCreatorsOf,
	modelForMaker,
} from "../model/provider-popularity";
import type {
	LocalModelRequest,
	ProviderCapability,
} from "../model/provider-types";
import { LocalModelConfirmDialog } from "./LocalModelConfirmDialog";
import { ModelName } from "./ModelName";
import { useSubscriptions } from "./PlanUsageNotice";
import { SubscriptionRule } from "./SubscriptionRule";

const NO_LOCAL_MODELS = [] as const;
const CATALOG_LISTING = { live: false } as const;
const EVERY_CREATOR = "every-creator";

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
			(listing ?? CATALOG_LISTING).live,
		),
	});
	const options = models.data ?? [];
	const hasLocalOptions = options.some((option) => option.source === "local");
	const localModels = useQuery({
		...localModelsQueryOptions(),
		enabled: hasLocalOptions,
	});
	const { selectable, downloadable } = arrangeModelOptions(
		options,
		localModels.data ?? NO_LOCAL_MODELS,
	);
	const [subscription] = useSubscriptions([
		{ connection_id: connectionId, model: value },
	]);
	const showsRule = capability === "llm" && value !== "";
	const [creatorFilter, setCreatorFilter] = useState<string | null>(null);
	const creators = modelCreatorsOf(selectable);
	const offersCreatorFilter = creators.length > 1;
	const shownOptions = selectable.filter((option) =>
		isFromCreator(option, creatorFilter),
	);
	const benchmarkSources = benchmarkSourcesOf(options);
	const valueLogo = modelLogo(value);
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
				{offersCreatorFilter && (
					<Select
						value={creatorFilter ?? EVERY_CREATOR}
						onValueChange={(chosenCreator) => {
							const creator =
								chosenCreator === EVERY_CREATOR ? null : chosenCreator;
							setCreatorFilter(creator);
							onChange(modelForMaker(value, creator, selectable));
						}}
					>
						<SelectTrigger
							className="model-combobox-creator"
							aria-label={`${label}, made by`}
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={EVERY_CREATOR}>Every maker</SelectItem>
							{creators.map((creator) => {
								const creatorLogo = modelCreatorLogo(creator);
								return (
									<SelectItem key={creator} value={creator}>
										<span className="logo-option">
											{creatorLogo && <BrandLogo logo={creatorLogo} />}
											{modelCreatorLabel(creator)}
										</span>
									</SelectItem>
								);
							})}
						</SelectContent>
					</Select>
				)}
				<Popover open={isOpen} onOpenChange={setIsOpen}>
					<Command label={label} shouldFilter={isFilteringByInput} loop>
						<PopoverAnchor asChild>
							<div
								className="model-combobox-field"
								data-open={isOpen || undefined}
								data-has-logo={valueLogo ? true : undefined}
							>
								{valueLogo && (
									<BrandLogo className="model-combobox-logo" logo={valueLogo} />
								)}
								<CommandInput
									ref={inputRef}
									value={value}
									placeholder={placeholder ?? "Choose or type a model"}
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
								<ChevronDownIcon
									className="model-combobox-chevron"
									aria-hidden="true"
								/>
							</div>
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
								{shownOptions.map((option) => (
									<CommandItem
										key={option.model}
										value={option.model}
										onSelect={chooseModel}
									>
										<ModelName
											model={option.model}
											className="model-combobox-id"
										/>
										<span className="model-combobox-facts">
											<span
												className="menu-item-meta"
												title={
													option.benchmark
														? describeBenchmarkSource(option.benchmark)
														: undefined
												}
											>
												{formatBenchmark(option.benchmark)}
											</span>
											<span className="menu-item-meta">
												{describeModelOption(option)}
											</span>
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
												<span className="model-combobox-facts">
													<span className="menu-item-meta">
														{formatBenchmark(option.benchmark)}
													</span>
													<span className="menu-item-meta">
														{formatHardware(option.hardware)}
													</span>
												</span>
												<span className="model-combobox-download">
													{isDownloading ? (
														"Downloading"
													) : (
														<>
															<DownloadIcon size={12} aria-hidden="true" />
															Download
														</>
													)}
												</span>
											</CommandItem>
										))}
									</CommandGroup>
								)}
							</CommandList>
							{benchmarkSources.length > 0 && (
								<p className="hint model-combobox-sources">
									{sourcesHeading(benchmarkSources)}:{" "}
									{benchmarkSources.map((source, position) => (
										<Fragment key={source.label}>
											{position > 0 && " · "}
											<a
												href={source.rankingUrl}
												target="_blank"
												rel="noreferrer"
											>
												{source.label}
												<ExternalLinkIcon size={12} aria-hidden="true" />
											</a>
										</Fragment>
									))}
								</p>
							)}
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
						<RefreshIcon size={12} aria-hidden="true" /> Refresh from provider
					</Button>
				)}
			</div>
			{showsRule && subscription && (
				<SubscriptionRule subscription={subscription} />
			)}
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
				onClose={() => setDownloadRequest(null)}
				onStarted={() => setDownloadRequest(null)}
			/>
		</div>
	);
}
