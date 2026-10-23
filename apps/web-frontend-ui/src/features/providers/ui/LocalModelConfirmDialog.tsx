import { useQuery } from "@tanstack/react-query";
import { Check, Download, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useDownloadLocalModel } from "../api/provider-mutations";
import { localModelInspectionQueryOptions } from "../api/provider-queries";
import { describeDownloadSize } from "../model/model-catalog";
import {
	ACCELERATOR_LABELS,
	describeBenchmarkSource,
	formatHardware,
	MEMORY_ESTIMATE_ASSUMPTION,
} from "../model/model-option-facts";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	LocalModelInfo,
	LocalModelRequest,
} from "../model/provider-types";
import { BenchmarkLink } from "./BenchmarkLink";

interface LocalModelConfirmDialogProps {
	request: LocalModelRequest | null;
	canWrite: boolean;
	onClose: () => void;
	onStarted: () => void;
}

function ModelFacts({ model }: { model: LocalModelInfo }) {
	const facts: [string, ReactNode][] = [
		["Capability", CAPABILITY_LABELS[model.capability]],
		["Download size", describeDownloadSize(model)],
		[
			"Dimensions",
			model.dimensions != null ? formatInt(model.dimensions) : "Not applicable",
		],
		[
			"Max tokens",
			model.max_sequence_tokens != null
				? formatInt(model.max_sequence_tokens)
				: "Unknown",
		],
		["Languages", model.languages ?? "Unknown"],
		["License", model.license ?? "Unknown"],
		[
			"Benchmark",
			model.benchmark ? (
				<BenchmarkLink key="benchmark" benchmark={model.benchmark} />
			) : (
				"Not benchmarked"
			),
		],
		[
			"Parameters",
			model.hardware ? formatInt(model.hardware.parameter_count) : "Unknown",
		],
		["Memory (estimated)", formatHardware(model.hardware)],
		[
			"Runs on",
			model.hardware
				? ACCELERATOR_LABELS[model.hardware.accelerator]
				: "Unknown",
		],
	];
	return (
		<>
			<dl className="metric-strip">
				{facts.map(([label, fact]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{fact}</dd>
					</div>
				))}
			</dl>
			{model.benchmark && (
				<p className="hint">{describeBenchmarkSource(model.benchmark)}</p>
			)}
			{model.hardware && <p className="hint">{MEMORY_ESTIMATE_ASSUMPTION}</p>}
		</>
	);
}

function DialogBody({
	request,
	canWrite,
	onStarted,
}: Omit<LocalModelConfirmDialogProps, "onClose"> & {
	request: LocalModelRequest;
}) {
	const inspection = useQuery(
		localModelInspectionQueryOptions(request.modelId, request.capability),
	);
	const downloadModel = useDownloadLocalModel();
	const [acceptsRemoteCode, setAcceptsRemoteCode] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isStarting = downloadModel.isPending;

	const start = async (model: LocalModelInfo) => {
		setError(null);
		try {
			await downloadModel.mutateAsync({
				modelId: model.model_id,
				capability: model.capability,
				acceptRemoteCode: acceptsRemoteCode,
			});
			onStarted();
		} catch (downloadError) {
			setError(messageOf(downloadError, "The download could not start."));
		}
	};

	if (inspection.isPending) {
		return (
			<div className="drawer-body scroll-visible" aria-busy="true">
				<span className="skeleton skeleton-node" />
				<div className="skeleton-lines">
					<span className="skeleton" />
					<span className="skeleton" />
				</div>
			</div>
		);
	}
	if (inspection.isError) {
		return (
			<div className="drawer-body scroll-visible">
				<Alert>
					{messageOf(inspection.error, "Could not read this model.")}
				</Alert>
			</div>
		);
	}

	const model = inspection.data;
	const needsRemoteCodeConsent = model.curated && model.requires_remote_code;
	const shipsUntrustedCode = !model.curated && model.requires_remote_code;
	const isAlreadyReady = model.state === "ready";
	return (
		<div className="drawer-body scroll-visible">
			<p className="subhead">
				<a href={model.huggingface_url} target="_blank" rel="noreferrer">
					{model.model_id}
				</a>
			</p>
			{model.description && <p className="hint">{model.description}</p>}
			<ModelFacts model={model} />
			{needsRemoteCodeConsent && (
				<Alert announces={false}>
					<span>
						This model runs custom Python code from its repository when it
						loads.
					</span>
					<label className="check-row">
						<input
							type="checkbox"
							checked={acceptsRemoteCode}
							onChange={(event) => setAcceptsRemoteCode(event.target.checked)}
						/>
						<span className="check-box" aria-hidden="true">
							<Check strokeWidth={3} />
						</span>
						<span className="check-row-text">
							<span className="check-row-title is-large">
								I trust this repository's code
							</span>
						</span>
					</label>
				</Alert>
			)}
			{shipsUntrustedCode && (
				<Alert announces={false}>
					This repository ships Python code. Models added by id never run
					repository code, so it may fail to load.
				</Alert>
			)}
			{isAlreadyReady && <p className="form-note">Already downloaded.</p>}
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={
						!canWrite ||
						isStarting ||
						isAlreadyReady ||
						(needsRemoteCodeConsent && !acceptsRemoteCode)
					}
					aria-busy={isStarting || undefined}
					onClick={() => void start(model)}
				>
					<Download size={14} aria-hidden="true" />
					{isStarting ? "Starting download" : "Download"}
				</Button>
			</div>
		</div>
	);
}

export function LocalModelConfirmDialog({
	request,
	onClose,
	...bodyProps
}: LocalModelConfirmDialogProps) {
	return (
		<DialogPrimitive.Root
			open={request !== null}
			onOpenChange={(isOpen) => !isOpen && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className="drawer"
					aria-describedby={undefined}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								Download a local model
							</DialogPrimitive.Title>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{request && (
							<DialogBody
								key={`${request.modelId}-${request.capability}`}
								request={request}
								{...bodyProps}
							/>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
