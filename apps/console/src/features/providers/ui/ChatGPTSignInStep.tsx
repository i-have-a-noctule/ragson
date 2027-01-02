import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	type IconComponent,
	MinusIcon,
	PlugIcon,
} from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import { useStartChatGPTSignIn } from "../api/provider-mutations";
import {
	PLAN_DOES_NOT_COVER,
	PLAN_PAYS_FOR,
	SIGN_IN_FAILURE_TEXTS,
	type SignInFailure,
} from "../model/chatgpt-plan";
import { PROVIDER_LOGOS } from "../model/provider-logos";

interface ChatGPTSignInStepProps {
	stepHeading: string;
	failure: SignInFailure | null;
	onBack: () => void;
}

/** The Connect step of a ChatGPT subscription: no form, because OpenAI asks for the account. */
export function ChatGPTSignInStep({
	stepHeading,
	failure,
	onBack,
}: ChatGPTSignInStepProps) {
	const signIn = useStartChatGPTSignIn();
	const failureText = signIn.isError
		? messageOf(signIn.error, "The sign-in could not start.")
		: failure && SIGN_IN_FAILURE_TEXTS[failure];
	return (
		<section className="record-form" aria-labelledby="chatgpt-sign-in-title">
			<StepBar
				heading={
					<div className="form-step-heading">
						<span className="form-step-number">{stepHeading}</span>
						<h2 className="panel-title" id="chatgpt-sign-in-title">
							<PlugIcon className="title-icon" aria-hidden="true" />
							Connect your ChatGPT subscription
						</h2>
					</div>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onBack}>
							Back
						</Button>
						<Button
							type="button"
							variant="primary"
							disabled={signIn.isPending}
							aria-busy={signIn.isPending || undefined}
							onClick={() => signIn.mutate(null)}
						>
							<BrandLogo logo={PROVIDER_LOGOS.openai} />
							Continue with ChatGPT
						</Button>
					</>
				}
			/>
			{failureText && !signIn.isPending && <Alert>{failureText}</Alert>}
			<p className="hint">
				OpenAI opens in this tab. You come back here after you agree.
			</p>
			<div className="plan-coverage">
				<CoverageList
					title="Your subscription covers"
					icon={CheckIcon}
					jobs={PLAN_PAYS_FOR}
					isCovered
				/>
				<CoverageList
					title="Needs another connection"
					icon={MinusIcon}
					jobs={PLAN_DOES_NOT_COVER}
				/>
			</div>
		</section>
	);
}

function CoverageList({
	title,
	icon: Icon,
	jobs,
	isCovered = false,
}: {
	title: string;
	icon: IconComponent;
	jobs: readonly string[];
	isCovered?: boolean;
}) {
	return (
		<section className="plan-coverage-group" data-covered={isCovered}>
			<h3 className="plan-coverage-title">{title}</h3>
			<ul className="plan-coverage-jobs">
				{jobs.map((job) => (
					<li key={job}>
						<Icon size={14} aria-hidden="true" />
						{job}
					</li>
				))}
			</ul>
		</section>
	);
}
