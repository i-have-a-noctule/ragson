import { useQuery } from "@tanstack/react-query";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	FlaskIcon,
	type IconComponent,
	MessageSquareIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	trialExperimentQueryOptions,
	trialExperimentsQueryOptions,
} from "../api/trial-answer-queries";
import {
	answeredQuestionOptionsOf,
	contenderOptionsOf,
	type PickerOption,
} from "../model/answer-picker";
import type { EvaluatorTrialAnswer } from "../model/evaluator-types";

interface AnswerPickerDrawerProps {
	isOpen: boolean;
	onClose: () => void;
	onPick: (answer: EvaluatorTrialAnswer, question: string) => void;
}

/** Level 3: pick one stored answer of a saved experiment for an evaluator trial. */
export function AnswerPickerDrawer({
	isOpen,
	onClose,
	onPick,
}: AnswerPickerDrawerProps) {
	return (
		<SideDrawer
			isOpen={isOpen}
			title="Pick an answer"
			description="One stored answer of a saved experiment. The trial scores it with the evaluator as you wrote it."
			onClose={onClose}
		>
			{isOpen && <AnswerPickerBody onPick={onPick} />}
		</SideDrawer>
	);
}

function AnswerPickerBody({ onPick }: Pick<AnswerPickerDrawerProps, "onPick">) {
	const experiments = useQuery(trialExperimentsQueryOptions());
	const [experimentId, setExperimentId] = useState<string | null>(null);
	const [contenderId, setContenderId] = useState<string | null>(null);
	const [caseId, setCaseId] = useState<string | null>(null);
	const experiment = useQuery({
		...trialExperimentQueryOptions(experimentId ?? ""),
		enabled: experimentId !== null,
	});
	const summary = experiments.data?.find(
		(candidate) => candidate.experiment_id === experimentId,
	);
	const contenderOptions = experiment.data
		? contenderOptionsOf(
				experiment.data.contenders,
				summary?.contender_names ?? [],
			)
		: [];
	const questionOptions =
		experiment.data && contenderId
			? answeredQuestionOptionsOf(experiment.data.cases, contenderId)
			: [];
	const isPicked =
		experimentId !== null && contenderId !== null && caseId !== null;

	if (experiments.isPending)
		return <Loader size="block" label="Loading the experiments" />;
	if (experiments.isError)
		return (
			<Alert>
				{messageOf(experiments.error, "Could not load the experiments.")}
			</Alert>
		);
	if (experiments.data.length === 0)
		return (
			<p className="hint">
				No saved experiment yet. Run one to try an evaluator on a real answer.
			</p>
		);

	return (
		<div className="drawer-body scroll-visible">
			<div className="prompt-fields">
				<PickerSelect
					id="trial-experiment"
					label="Experiment"
					icon={FlaskIcon}
					value={experimentId}
					options={experiments.data.map((candidate) => ({
						value: candidate.experiment_id,
						label: candidate.name,
					}))}
					onChange={(value) => {
						setExperimentId(value);
						setContenderId(null);
						setCaseId(null);
					}}
				/>
				{experiment.isPending && experimentId !== null && (
					<Loader size="inline" label="Loading the experiment" />
				)}
				{experiment.isError && (
					<Alert>
						{messageOf(experiment.error, "Could not load the experiment.")}
					</Alert>
				)}
				{experiment.data && (
					<PickerSelect
						id="trial-contender"
						label="Contender"
						icon={TagIcon}
						value={contenderId}
						options={contenderOptions}
						onChange={(value) => {
							setContenderId(value);
							setCaseId(null);
						}}
					/>
				)}
				{contenderId !== null &&
					(questionOptions.length > 0 ? (
						<PickerSelect
							id="trial-question"
							label="Question"
							icon={MessageSquareIcon}
							value={caseId}
							options={questionOptions}
							onChange={setCaseId}
						/>
					) : (
						<p className="hint">This contender has no stored answer.</p>
					))}
			</div>
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={!isPicked}
					onClick={() => {
						if (experimentId && contenderId && caseId)
							onPick(
								{
									kind: "answer",
									experiment_id: experimentId,
									case_id: caseId,
									contender_id: contenderId,
								},
								questionOptions.find((option) => option.value === caseId)
									?.label ?? caseId,
							);
					}}
				>
					<CheckIcon size={14} aria-hidden="true" />
					Use this answer
				</Button>
			</div>
		</div>
	);
}

interface PickerSelectProps {
	id: string;
	label: string;
	icon: IconComponent;
	value: string | null;
	options: PickerOption[];
	onChange: (value: string) => void;
}

function PickerSelect({
	id,
	label,
	icon,
	value,
	options,
	onChange,
}: PickerSelectProps) {
	return (
		<div className="field">
			<Label htmlFor={id} icon={icon}>
				{label}
			</Label>
			<Select value={value ?? undefined} onValueChange={onChange}>
				<SelectTrigger id={id}>
					<SelectValue placeholder={`Choose a ${label.toLowerCase()}`} />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
