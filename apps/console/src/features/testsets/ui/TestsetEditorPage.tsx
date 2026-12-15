import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import { type ReactNode, type SyntheticEvent, useState } from "react";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
	useKnowledgeBases,
} from "@/features/knowledge-bases";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { BenchmarkTag } from "@/shared/ui/BenchmarkTag";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { DemoTag } from "@/shared/ui/DemoTag";
import {
	AlignLeftIcon,
	CheckIcon,
	DatabaseIcon,
	DownloadIcon,
	FlaskIcon,
	type IconComponent,
	LayersIcon,
	ListIcon,
	PlayIcon,
	SparklesIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Textarea } from "@/shared/ui/textarea";
import {
	useDeleteTestset,
	useExportTestset,
	useUpdateTestset,
} from "../api/testset-mutations";
import { testsetQueryOptions } from "../api/testset-queries";
import {
	TESTSET_DESCRIPTION_MAXIMUM_LENGTH,
	TESTSET_NAME_MAXIMUM_LENGTH,
} from "../model/new-testset";
import {
	activeTestsetDetailTab,
	isTestsetDetailTab,
	TESTSET_DETAIL_TAB_TITLES,
	type TestsetDetailSearch,
	type TestsetDetailTab,
	visibleTestsetDetailTabs,
} from "../model/testset-detail-tabs";
import {
	NO_KNOWLEDGE_BASE_LABEL,
	primaryKnowledgeBaseId,
} from "../model/testset-knowledge-bases";
import { testsetAttentionOf } from "../model/testset-readiness";
import type {
	Testset,
	TestsetMutationOutcome,
	TestsetPatch,
} from "../model/testset-types";
import { CaseGrid } from "./CaseGrid";
import { downloadTestsetFile } from "./download-testset-file";
import { TestsetAttentionMark } from "./TestsetAttentionMark";
import { TestsetGenerationBlock } from "./TestsetGenerationBlock";
import { TestsetSourceTag } from "./TestsetSourceTag";

const DELETE_CONFIRMATION_LABEL = "Delete for good";

const TAB_ICONS: Record<TestsetDetailTab, IconComponent> = {
	cases: ListIcon,
	generation: SparklesIcon,
	experiments: FlaskIcon,
	details: TagIcon,
};

interface TestsetEditorPageProps {
	testsetId: string;
	search: TestsetDetailSearch;
	/** The experiments that ran on this testset, from the experiments feature (it depends on this one). */
	experiments: ReactNode;
}

async function outcomeOf(
	mutation: Promise<unknown>,
	fallbackMessage: string,
): Promise<TestsetMutationOutcome> {
	try {
		await mutation;
		return { ok: true };
	} catch (error) {
		return { ok: false, message: messageOf(error, fallbackMessage) };
	}
}

function DetailsBlock({
	testset,
	onSave,
}: {
	testset: Testset;
	onSave: (patch: TestsetPatch) => Promise<TestsetMutationOutcome>;
}) {
	const [name, setName] = useState(testset.name);
	const [description, setDescription] = useState(testset.description);
	const [isSaving, setIsSaving] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasChanges =
		name.trim() !== testset.name || description.trim() !== testset.description;
	const isSeedTestset = testset.source === "seed";

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) {
			setFailureMessage("Name the test set first.");
			return;
		}
		setIsSaving(true);
		const outcome = await onSave({
			name: name.trim(),
			description: description.trim(),
		});
		setIsSaving(false);
		setFailureMessage(outcome.ok ? null : outcome.message);
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="testset-details-title"
			onSubmit={(event) => void submit(event)}
		>
			<div className="block-head">
				<h2 className="panel-title" id="testset-details-title">
					<DatabaseIcon className="title-icon" aria-hidden="true" />
					Details
				</h2>
				{isSeedTestset && (
					<p className="hint">
						Edits are kept; the seed file only adds this test set when it is
						missing.
					</p>
				)}
			</div>
			<div className="field">
				<Label htmlFor="testset-name" icon={TagIcon}>
					Test set name
				</Label>
				<Input
					id="testset-name"
					value={name}
					maxLength={TESTSET_NAME_MAXIMUM_LENGTH}
					required
					aria-describedby="testset-name-hint"
					onChange={(event) => setName(event.target.value)}
				/>
				<p className="hint" id="testset-name-hint">
					Shows on Test sets and in the test set picker of New experiment.
				</p>
			</div>
			<div className="field">
				<Label htmlFor="testset-description" icon={AlignLeftIcon}>
					Test set description
				</Label>
				<Textarea
					id="testset-description"
					value={description}
					maxLength={TESTSET_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<Button
					type="submit"
					variant="primary"
					disabled={!hasChanges || isSaving}
					aria-busy={isSaving || undefined}
				>
					<CheckIcon size={14} aria-hidden="true" />
					Save details
				</Button>
			</div>
		</form>
	);
}

/** The knowledge base the questions are about. It is fixed: the cases only make sense against its documents. */
function KnowledgeBaseFact({
	testset,
	knowledgeBases,
}: {
	testset: Testset;
	knowledgeBases: ReturnType<typeof useKnowledgeBases>;
}) {
	const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	const knowledgeBase = knowledgeBases.data?.find(
		(candidate) => candidate.id === knowledgeBaseId,
	);
	return (
		<section className="block" aria-labelledby="testset-knowledge-base-title">
			<div className="block-head">
				<h2 className="panel-title" id="testset-knowledge-base-title">
					<LayersIcon className="title-icon" aria-hidden="true" />
					Knowledge base
				</h2>
				<p className="hint">
					The questions are about this knowledge base. Experiments run on it.
				</p>
			</div>
			{knowledgeBases.isPending && knowledgeBaseId && (
				<Loader size="inline" motion="trace" label="Loading knowledge bases" />
			)}
			{!knowledgeBases.isPending && (
				<p className="testset-knowledge-base">
					{knowledgeBase ? (
						displayNameOf(knowledgeBase)
					) : (
						<span className="data-table-muted">
							{knowledgeBaseId
								? `${knowledgeBaseId}, not on this server`
								: NO_KNOWLEDGE_BASE_LABEL}
						</span>
					)}
					{knowledgeBase && !knowledgeBase.ingested && (
						<span className="tag tag-warn">No index</span>
					)}
				</p>
			)}
		</section>
	);
}

function RunExperimentAction({
	testset,
	knowledgeBases,
}: {
	testset: Testset;
	knowledgeBases: KnowledgeBaseInfo[];
}) {
	const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	if (
		!knowledgeBaseId ||
		testsetAttentionOf(
			{
				case_count: testset.cases.length,
				knowledge_base_ids: testset.knowledge_base_ids,
			},
			knowledgeBases,
		)
	)
		return null;
	return (
		<Button asChild variant="secondary">
			<Link
				to="/experiments/new"
				search={{ knowledgeBaseId, testsetId: testset.testset_id }}
			>
				<PlayIcon size={14} aria-hidden="true" />
				Run experiment
			</Link>
		</Button>
	);
}

function DeleteBlock({
	testset,
	onDelete,
}: {
	testset: Testset;
	onDelete: () => Promise<void>;
}) {
	return (
		<section className="block" aria-labelledby="testset-delete-title">
			<div className="block-head">
				<h2 className="panel-title" id="testset-delete-title">
					<TrashIcon className="title-icon" aria-hidden="true" />
					Delete test set
				</h2>
				<p className="hint">
					Removes this testset and its {formatInt(testset.cases.length)}{" "}
					{testset.cases.length === 1 ? "case" : "cases"}.
				</p>
			</div>
			<span className="testset-editor-danger">
				<ConfirmButton
					labelIcon={TrashIcon}
					label="Delete test set"
					confirmLabel={DELETE_CONFIRMATION_LABEL}
					tone="danger"
					variant="quiet"
					onConfirm={onDelete}
				/>
			</span>
		</section>
	);
}

export function TestsetEditorPage({
	testsetId,
	search,
	experiments,
}: TestsetEditorPageProps) {
	const navigate = useNavigate();
	const testsetQuery = useQuery(testsetQueryOptions(testsetId));
	const knowledgeBases = useKnowledgeBases();
	const updateTestset = useUpdateTestset(testsetId);
	const exportTestset = useExportTestset();
	const deleteTestset = useDeleteTestset();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const exportToFile = async () => {
		try {
			downloadTestsetFile(
				await exportTestset.mutateAsync(testsetId),
				`${testsetId}.json`,
			);
			setFailureMessage(null);
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not export the test set."));
		}
	};

	const removeTestset = async () => {
		try {
			await deleteTestset.mutateAsync(testsetId);
			await navigate({ to: "/testsets" });
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not delete the test set."));
		}
	};

	const showTab = (tab: TestsetDetailTab) =>
		void navigate({
			to: "/testsets/$testsetId",
			params: { testsetId },
			search: tab === "cases" ? {} : { tab },
		});

	const testset = testsetQuery.data;
	const isGenerated = Boolean(testset?.generation);
	const attention =
		testset && knowledgeBases.data
			? testsetAttentionOf(
					{
						case_count: testset.cases.length,
						knowledge_base_ids: testset.knowledge_base_ids,
					},
					knowledgeBases.data,
				)
			: null;

	return (
		<div className="workspace-section">
			<div className="history-detail" aria-busy={testsetQuery.isPending}>
				<BackLink to="/testsets" label="Test sets" />
				{testset && (
					<PageHeader
						icon={DatabaseIcon}
						title={
							<>
								{testset.name}{" "}
								{testset.source === "benchmark" && <BenchmarkTag />}
								<DemoTag recordId={testset.testset_id} />
							</>
						}
						titleId="testset-editor-title"
						description={
							<span className="testset-editor-facts">
								<TestsetSourceTag source={testset.source} />
								{formatInt(testset.cases.length)}{" "}
								{testset.cases.length === 1 ? "case" : "cases"}
								{attention && <TestsetAttentionMark attention={attention} />}
							</span>
						}
						actions={
							<>
								<Button
									type="button"
									variant="quiet"
									disabled={exportTestset.isPending}
									aria-busy={exportTestset.isPending || undefined}
									onClick={() => void exportToFile()}
								>
									<DownloadIcon size={14} aria-hidden="true" />
									Export JSON
								</Button>
								{knowledgeBases.data && (
									<RunExperimentAction
										testset={testset}
										knowledgeBases={knowledgeBases.data}
									/>
								)}
							</>
						}
					/>
				)}
				{failureMessage && <Alert>{failureMessage}</Alert>}
				{testsetQuery.isPending && (
					<Loader size="page" label="Loading the testset" />
				)}
				{testsetQuery.isError && (
					<Alert>
						<span>
							{messageOf(testsetQuery.error, "Could not load this test set.")}
						</span>
						{isRetryable(testsetQuery.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void testsetQuery.refetch()}
							>
								Try again
							</Button>
						)}
					</Alert>
				)}
				{testset && (
					<TabsPrimitive.Root
						value={activeTestsetDetailTab(search.tab, isGenerated)}
						onValueChange={(value) => {
							if (isTestsetDetailTab(value)) showTab(value);
						}}
						className="models-tabs"
					>
						<TabsPrimitive.List
							className="view-tabs view-tabs-line"
							aria-label="Test set views"
						>
							{visibleTestsetDetailTabs(isGenerated).map((tab) => {
								const Icon = TAB_ICONS[tab];
								return (
									<TabsPrimitive.Trigger
										key={tab}
										value={tab}
										className="view-tab"
									>
										<Icon size={14} aria-hidden="true" />
										{TESTSET_DETAIL_TAB_TITLES[tab]}
										{tab === "cases" && (
											<span className="view-tab-count">
												{formatInt(testset.cases.length)}
											</span>
										)}
									</TabsPrimitive.Trigger>
								);
							})}
						</TabsPrimitive.List>
						<TabsPrimitive.Content
							value="cases"
							className="models-tab role-tab-body"
						>
							<CaseGrid testset={testset} />
						</TabsPrimitive.Content>
						{testset.generation && (
							<TabsPrimitive.Content
								value="generation"
								className="models-tab role-tab-body"
							>
								<TestsetGenerationBlock generation={testset.generation} />
							</TabsPrimitive.Content>
						)}
						<TabsPrimitive.Content
							value="experiments"
							className="models-tab role-tab-body"
						>
							{experiments}
						</TabsPrimitive.Content>
						<TabsPrimitive.Content
							value="details"
							className="models-tab role-tab-body"
						>
							<DetailsBlock
								key={testset.testset_id}
								testset={testset}
								onSave={(patch) =>
									outcomeOf(
										updateTestset.mutateAsync(patch),
										"Could not save the test set.",
									)
								}
							/>
							<KnowledgeBaseFact
								testset={testset}
								knowledgeBases={knowledgeBases}
							/>
							<DeleteBlock testset={testset} onDelete={removeTestset} />
						</TabsPrimitive.Content>
					</TabsPrimitive.Root>
				)}
			</div>
		</div>
	);
}
