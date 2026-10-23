import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/StatusPill";
import { describeIndex } from "../model/chunkers";
import {
	canEditDetails,
	displayNameOf,
	showsIdBesideName,
} from "../model/knowledge-base-details";
import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import {
	attentionReasons,
	type KnowledgeBaseState,
	knowledgeBaseState,
	type PipelineStageId,
	pipelineStages,
} from "../model/pipeline-stages";
import { IndexBuildForm } from "./IndexBuildForm";
import { KnowledgeBaseActions } from "./KnowledgeBaseActions";
import { KnowledgeBaseContentsDrawer } from "./KnowledgeBaseContentsDrawer";
import { KnowledgeBaseDetailsForm } from "./KnowledgeBaseDetailsForm";
import { KnowledgeBaseIndexes } from "./KnowledgeBaseIndexes";

type Notice = { message: string; isError: boolean } | null;

function StatePill({ state }: { state: KnowledgeBaseState }) {
	switch (state) {
		case "building":
			return <StatusPill status="running" label="Building" />;
		case "needs_attention":
			return <StatusPill status="failed" label="Needs attention" />;
		case "not_indexed":
			return <StatusPill status="pending" label="Not indexed" />;
		case "ready":
			return <StatusPill status="done" label="Ready" showsMarker={false} />;
	}
}

const SOURCE_NOTES: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded:
		"New documents are converted to OKF markdown and added to every index of this knowledge base.",
	imported:
		"These documents came in as an OKF bundle. Import a newer bundle as a new knowledge base to replace them.",
	built_in:
		"These documents ship with the server and are ingested again on startup.",
};

interface KnowledgeBaseLaneProps {
	knowledgeBase: KnowledgeBaseInfo;
	indexes: IndexInfo[];
	loadError: string | undefined;
	isBuildFormOpen: boolean;
	onOpenBuildForm: () => void;
	onCloseBuildForm: () => void;
	onDeleteIndex: (index: IndexInfo) => Promise<void>;
	onMakeDefaultIndex: (index: IndexInfo) => Promise<void>;
}

export function KnowledgeBaseLane({
	knowledgeBase,
	indexes,
	loadError,
	isBuildFormOpen,
	onOpenBuildForm,
	onCloseBuildForm,
	onDeleteIndex,
	onMakeDefaultIndex,
}: KnowledgeBaseLaneProps) {
	const [openStage, setOpenStage] = useState<PipelineStageId | null>(null);
	const [isEditingDetails, setIsEditingDetails] = useState(false);
	const [notice, setNotice] = useState<Notice>(null);
	const stages = pipelineStages(knowledgeBase, indexes);
	const reasons = attentionReasons(knowledgeBase, indexes);
	const defaultIndex = indexes.find((index) => index.is_default);
	const titleId = `knowledge-base-${knowledgeBase.id}`;
	const panelId = `${titleId}-stage`;

	const openBuildForm = () => {
		setNotice(null);
		onOpenBuildForm();
	};

	const deleteIndex = async (index: IndexInfo) => {
		try {
			await onDeleteIndex(index);
			setNotice({
				message: `Deleted index ${index.index_id}.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The index could not be deleted."),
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

	return (
		<section className="knowledge-base-lane" aria-labelledby={titleId}>
			<div className="knowledge-base-lane-head">
				<div className="knowledge-base-lane-title">
					<h2 className="block-title" id={titleId}>
						{displayNameOf(knowledgeBase)}
					</h2>
					{showsIdBesideName(knowledgeBase) && (
						<code className="index-chip">{knowledgeBase.id}</code>
					)}
					<StatePill state={knowledgeBaseState(knowledgeBase, indexes)} />
				</div>
				<div className="knowledge-base-actions">
					{knowledgeBase.documents > 0 && (
						<KnowledgeBaseContentsDrawer knowledgeBase={knowledgeBase} />
					)}
					{canEditDetails(knowledgeBase) && !isEditingDetails && (
						<Button
							type="button"
							variant="quiet"
							onClick={() => {
								setNotice(null);
								setIsEditingDetails(true);
							}}
						>
							Edit details
						</Button>
					)}
					<KnowledgeBaseActions knowledgeBase={knowledgeBase} />
				</div>
			</div>

			{knowledgeBase.description && !isEditingDetails && (
				<p className="hint">{knowledgeBase.description}</p>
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
						const stageLabel = stages.find(
							(stage) => stage.id === reason.stage,
						)?.label;
						return (
							<div key={reason.key} className="attention-reason">
								<p>{reason.summary}</p>
								<code>{reason.detail}</code>
								{openStage !== reason.stage && (
									<Button
										type="button"
										variant="text"
										aria-controls={panelId}
										onClick={() => setOpenStage(reason.stage)}
									>
										Open {stageLabel?.toLowerCase()}
									</Button>
								)}
							</div>
						);
					})}
				</Alert>
			)}

			<ol
				className="knowledge-base-stages"
				aria-label={`Pipeline of ${knowledgeBase.id}`}
			>
				{stages.map((stage) => (
					<li key={stage.id} className="knowledge-base-stage-slot">
						<button
							type="button"
							className="knowledge-base-stage"
							data-signal={stage.signal}
							aria-expanded={openStage === stage.id}
							aria-controls={panelId}
							onClick={() =>
								setOpenStage(openStage === stage.id ? null : stage.id)
							}
						>
							<span className="knowledge-base-stage-label">
								{stage.label}
								<span className="knowledge-base-stage-led" aria-hidden="true" />
							</span>
							<span className="knowledge-base-stage-value">{stage.value}</span>
							<span className="knowledge-base-stage-detail">
								{stage.detail}
							</span>
						</button>
					</li>
				))}
			</ol>

			{openStage && (
				<div className="knowledge-base-stage-panel" id={panelId}>
					{openStage === "sources" && (
						<>
							<p>{SOURCE_NOTES[knowledgeBase.origin]}</p>
							{knowledgeBase.origin === "uploaded" && (
								<Button asChild variant="link">
									<Link
										to="/knowledge-bases/new"
										search={{ knowledgeBaseId: knowledgeBase.id }}
									>
										Add documents
									</Link>
								</Button>
							)}
						</>
					)}
					{openStage === "okf" && (
						<p>
							Every document is stored as OKF markdown with concept front
							matter. Chunking reads this copy, so changing the chunking never
							converts the documents again.
						</p>
					)}
					{openStage === "chunks" && (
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
							<Button type="button" variant="quiet" onClick={openBuildForm}>
								{defaultIndex ? "Change chunking" : "Choose chunking"}
							</Button>
						</>
					)}
					{openStage === "vectors" && (
						<>
							{indexes.length ? (
								<KnowledgeBaseIndexes
									knowledgeBaseId={knowledgeBase.id}
									indexes={indexes}
									onDelete={deleteIndex}
									onMakeDefault={makeDefaultIndex}
								/>
							) : (
								<p>No index yet.</p>
							)}
							<Button type="button" variant="quiet" onClick={openBuildForm}>
								{defaultIndex ? "Change embedding model" : "Build first index"}
							</Button>
						</>
					)}
				</div>
			)}

			{isBuildFormOpen && (
				<IndexBuildForm
					knowledgeBase={knowledgeBase}
					hasDefaultIndex={Boolean(defaultIndex)}
					onCancel={onCloseBuildForm}
					onBuilt={(message) => {
						setNotice({ message, isError: false });
						setOpenStage("vectors");
						onCloseBuildForm();
					}}
				/>
			)}

			<div role="status">
				{notice &&
					(notice.isError ? (
						<Alert announces={false}>{notice.message}</Alert>
					) : (
						<p className="form-note">{notice.message}</p>
					))}
			</div>
		</section>
	);
}
