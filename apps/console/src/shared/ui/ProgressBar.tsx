import { PERCENT_MAX } from "@/shared/lib/progress";
import { type LoaderMotion, loaderSource } from "@/shared/ui/Loader";

interface ProgressBarProps {
	percent: number | null;
	label: string;
	caption: string;
	message?: string;
	/** The brand loader that plays above the bar while the job runs; none when this app does not run it. */
	motion?: LoaderMotion;
}

export function ProgressBar({
	percent,
	label,
	caption,
	message,
	motion,
}: ProgressBarProps) {
	const isIndeterminate = percent === null;
	const roundedPercent = isIndeterminate ? undefined : Math.round(percent);
	return (
		<div className="progress-bar">
			{motion && (
				<img
					className="progress-bar-motion"
					src={loaderSource(motion)}
					alt=""
					aria-hidden="true"
				/>
			)}
			<div
				className="progress-bar-track"
				role="progressbar"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={PERCENT_MAX}
				aria-valuenow={roundedPercent}
				aria-valuetext={caption}
				data-indeterminate={isIndeterminate || undefined}
			>
				<span
					className="progress-bar-fill"
					style={{ "--progress-percent": `${roundedPercent ?? 0}%` }}
				/>
			</div>
			<p className="progress-bar-caption">{caption}</p>
			{message && (
				<p className="progress-bar-message" aria-hidden="true">
					{message}
				</p>
			)}
		</div>
	);
}
