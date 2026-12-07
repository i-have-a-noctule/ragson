import { Link } from "@tanstack/react-router";
import { Eye, Hammer, Lock, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { IconButton } from "@/shared/ui/IconButton";
import {
	buildTrack,
	firstStepOfStage,
	headlineCount,
	type TrackStep,
} from "../model/build-track";
import { chunkerLabelOf, describeIndex } from "../model/chunkers";
import type { CreationStepId } from "../model/creation-steps";
import { handledAs } from "../model/file-routes";
import {
	canEditDetails,
	showsIdBesideName,
} from "../model/knowledge-base-details";
import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import {
	attentionReasons,
	knowledgeBaseState,
	pipelineStages,
} from "../model/pipeline-stages";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { KeyRejectedFix } from "./KeyRejectedFix";
import { KnowledgeBaseActions } from "./KnowledgeBaseActions";
import { KnowledgeBaseContentsDrawer } from "./KnowledgeBaseContentsDrawer";
import { KnowledgeBaseDetailsForm } from "./KnowledgeBaseDetailsForm";
import { KnowledgeBaseFileRoutes } from "./KnowledgeBaseFileRoutes";
import { KnowledgeBaseIndexes } from "./KnowledgeBaseIndexes";
import { KnowledgeBaseStatePill } from "./KnowledgeBaseStatePill";

type Notice = { message: string; isError: boolean } | null;

const SOURCE_NOTES: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded:
		"New documents are converted to OKF markdown and added to every index of this knowledge base.",
	imported:
		"These documents came in as an OKF bundle. Import a newer bundle as a new knowledge base to replace them.",
	built_in:
		"These documents ship with the server and are ingested again on startup.",
};

interface KnowledgeBaseInspectorProps {
	knowledgeBase: KnowledgeBaseInfo;
	indexes: IndexInfo[];
	loadError: string | undefined;
	onDeleteIndexes: (indexes: IndexInfo[]) => Promise<void>;
	onMakeDefaultIndex: (index: IndexInfo) => Promise<void>;
	onDeleted: () => void;
}

/** Everything about one knowledge base, shown on its details screen. */
export function KnowledgeBaseInspector({
	knowledgeBase,
	indexes,
	loadError,
	onDeleteIndexes,
	onMakeDefaultIndex,
	onDeleted,
}: KnowledgeBaseInspectorProps) {
	const [openStepId, setOpenStepId] = useState<CreationStepId | null>(null);
	const [isEditingDetails, setIsEditingDetails] = useState(false);
	const [notice, setNotice] = useState<Notice>(null);
	const stages = pipelineStages(knowledgeBase, indexes);
	const track = buildTrack(knowledgeBase, indexes);
	const openStep = track.find((step) => step.id === openStepId);
	const reasons = attentionReasons(knowledgeBase, indexes);
	const defaultIndex = indexes.find((index) => index.is_default);
	const panelId = `knowledge-base-${knowledgeBase.id}-stage`;

	const deleteIndexes = async (deleted: IndexInfo[]) => {
		try {
			await onDeleteIndexes(deleted);
			setNotice({
				message:
					deleted.length === 1
						? `Deleted index ${deleted[0].index_id}.`
						: `Deleted ${formatInt(deleted.length)} indexes.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The indexes could not be deleted."),
				isError: true,
			});
		}
	};

	const makeDefaultIndex = async (index: IndexInfo) => {
		try {
			await onMakeDefaultIndex(index);
			setNotice({
				message: `${index.index_id} is now the default index. The previous default is kept as its own index.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The index could not be made the default."),
				isError: true,
			});
		}
	};

	const toggleStep = (step: TrackStep) =>
		setOpenStepId(openStepId === step.id ? null : step.id);

	const count = headlineCount(knowledgeBase);
	const building = indexes.find((index) => index.status === "building");
	const openStage = openStep
		? stages.find((stage) => stage.id === openStep.stage)
		: undefined;

	return (
		<div className="knowledge-base-inspector">
			<div className="knowledge-base-inspector-head">
				<KnowledgeBaseStatePill
					state={knowledgeBaseState(knowledgeBase, indexes)}
				/>
				{showsIdBesideName(knowledgeBase) && (
					<code className="knowledge-base-id">{knowledgeBase.id}</code>
				)}
			</div>

			<div className="knowledge-base-count">
				<span className="mc-kpi">{formatInt(count.value)}</span>
				<span className="mc-sub">{count.unit}</span>
			</div>

			{knowledgeBase.description && !isEditingDetails && (
				<p className="mc-sub">{knowledgeBase.description}</p>
			)}

			{isEditingDetails && (
				<KnowledgeBaseDetailsForm
					knowledgeBase={knowledgeBase}
					onCancel={() => setIsEditingDetails(false)}
					onSaved={(message) => {
						setNotice({ message, isError: false });
						setIsEditingDetails(false);
					}}
				/>
			)}

			{loadError && <Alert>{loadError}</Alert>}

			{reasons.length > 0 && (
				<Alert announces={false}>
					{reasons.map((reason) => {
						const step = firstStepOfStage(track, reason.stage);
						return (
							<div key={reason.key} className="attention-reason">
								<p>{reason.summary}</p>
								{reason.isKeyRejected ? (
									<KeyRejectedFix />
								) : (
									step &&
									openStep?.stage !== reason.stage && (
										<Button
											type="button"
											variant="text"
											aria-controls={panelId}
											onClick={() => setOpenStepId(step.id)}
										>
											<Eye size={14} aria-hidden="true" />
											Show the {step.label} step
										</Button>
									)
								)}
								<Collapsible className="store-problem-details">
									<CollapsibleTrigger>Show details</CollapsibleTrigger>
									<CollapsibleContent>
										<pre>{reason.detail}</pre>
									</CollapsibleContent>
								</Collapsible>
							</div>
						);
					})}
				</Alert>
			)}

			<ol
				className="knowledge-base-track"
				aria-label={`Build track of ${knowledgeBase.id}`}
			>
				{track.map((step) => (
					<li key={step.id}>
						<button
							type="button"
							className="knowledge-base-track-step"
							data-state={step.state}
							aria-expanded={openStepId === step.id}
							aria-controls={panelId}
							onClick={() => toggleStep(step)}
						>
							<i aria-hidden="true" />
							{step.label}
						</button>
					</li>
				))}
			</ol>

			{building ? (
				<IndexBuildProgress progress={building.progress} />
			) : indexes.length > 0 ? (
				<ul className="knowledge-base-index-chips" aria-label="Indexes">
					{indexes.map((index) => (
						<li
							key={index.index_id}
							className="knowledge-base-index-chip"
							data-status={index.status}
						>
							<span>{chunkerLabelOf(index)}</span>
							<span className="knowledge-base-index-chip-separator">/</span>
							<span className="knowledge-base-index-chip-model">
								{index.embedding_model ?? "Server default"}
							</span>
							{index.is_default && (
								<span className="knowledge-base-index-chip-default">
									default
								</span>
							)}
						</li>
					))}
				</ul>
			) : (
				<p className="mc-sub">No index yet</p>
			)}

			{openStep && openStage && (
				<div className="knowledge-base-stage-panel" id={panelId}>
					<p className="knowledge-base-stage-summary">
						<strong>{openStage.value}</strong>
						<span>{openStage.detail}</span>
					</p>
					{openStep.stage === "sources" && (
						<>
							<p>{SOURCE_NOTES[knowledgeBase.origin]}</p>
							<KnowledgeBaseFileRoutes knowledgeBase={knowledgeBase} />
							{knowledgeBase.origin === "uploaded" && (
								<Button asChild variant="text">
									<Link
										to="/knowledge-bases/new"
										search={{ knowledgeBaseId: knowledgeBase.id }}
									>
										<Plus size={14} aria-hidden="true" />
										Add documents
									</Link>
								</Button>
							)}
						</>
					)}
					{openStep.stage === "okf" && (
						<>
							<p>
								Every document is stored as OKF markdown with concept front
								matter. Chunking reads this copy, so changing the chunking never
								converts the documents again.
							</p>
							{knowledgeBase.composer && (
								<dl className="knowledge-base-facts">
									<dt>Documents</dt>
									<dd>
										{handledAs("documents", knowledgeBase.composer, null)}
									</dd>
									{knowledgeBase.tabular_strategy && (
										<>
											<dt>Tables</dt>
											<dd>
												{handledAs(
													"tables",
													null,
													knowledgeBase.tabular_strategy,
												)}
											</dd>
										</>
									)}
								</dl>
							)}
						</>
					)}
					{openStep.stage === "chunks" && (
						<>
							{defaultIndex ? (
								<dl className="knowledge-base-facts">
									<dt>Default index</dt>
									<dd>{describeIndex(defaultIndex)}</dd>
									<dt>Chunks</dt>
									<dd className="metric-value">
										{formatInt(defaultIndex.chunks)}
									</dd>
									{defaultIndex.average_chunk_characters != null && (
										<>
											<dt>Average chunk</dt>
											<dd className="metric-value">
												{formatInt(
													Math.round(defaultIndex.average_chunk_characters),
												)}{" "}
												characters
											</dd>
										</>
									)}
								</dl>
							) : (
								<p>
									{knowledgeBase.origin === "built_in"
										? "No index yet. The backend builds the default one on startup."
										: "No index yet. Choose how to split the documents to build the first one."}
								</p>
							)}
							<Button asChild variant="secondary">
								<Link
									to="/knowledge-bases/new-index"
									search={{ knowledgeBaseId: knowledgeBase.id }}
								>
									<Hammer size={14} aria-hidden="true" />
									{defaultIndex ? "Change chunking" : "Choose chunking"}
								</Link>
							</Button>
						</>
					)}
					{openStep.stage === "vectors" && (
						<>
							{indexes.length ? (
								<KnowledgeBaseIndexes
									knowledgeBaseId={knowledgeBase.id}
									indexes={indexes}
									onDelete={deleteIndexes}
									onMakeDefault={makeDefaultIndex}
								/>
							) : (
								<p>No index yet.</p>
							)}
							<Button asChild variant="secondary">
								<Link
									to="/knowledge-bases/new-index"
									search={{ knowledgeBaseId: knowledgeBase.id }}
								>
									<Hammer size={14} aria-hidden="true" />
									{defaultIndex
										? "Change embedding model"
										: "Build first index"}
								</Link>
							</Button>
						</>
					)}
				</div>
			)}

			<div role="status">
				{notice &&
					(notice.isError ? (
						<Alert announces={false}>{notice.message}</Alert>
					) : (
						<p className="form-note">{notice.message}</p>
					))}
			</div>

			<div className="knowledge-base-inspector-actions">
				{knowledgeBase.documents > 0 && (
					<KnowledgeBaseContentsDrawer knowledgeBase={knowledgeBase} />
				)}
				{canEditDetails(knowledgeBase) && !isEditingDetails && (
					<IconButton
						icon={Pencil}
						label="Edit details"
						onClick={() => {
							setNotice(null);
							setIsEditingDetails(true);
						}}
					/>
				)}
				{knowledgeBase.origin === "built_in" && (
					<span
						className="tag knowledge-base-built-in"
						title="Seed knowledge base. It cannot be edited or deleted."
					>
						<Lock size={12} aria-hidden="true" />
						Built in
					</span>
				)}
				<KnowledgeBaseActions
					knowledgeBase={knowledgeBase}
					onDeleted={onDeleted}
				/>
			</div>
		</div>
	);
}
