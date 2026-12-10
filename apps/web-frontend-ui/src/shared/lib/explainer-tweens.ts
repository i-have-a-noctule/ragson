export type Easing = "inOut" | "out" | "in" | "linear" | "back";

const BACK_OVERSHOOT = 1.70158;

export const EASINGS: Record<Easing, (progress: number) => number> = {
	inOut: (progress) =>
		progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2,
	out: (progress) => 1 - (1 - progress) ** 3,
	in: (progress) => progress ** 3,
	linear: (progress) => progress,
	back: (progress) =>
		1 +
		(BACK_OVERSHOOT + 1) * (progress - 1) ** 3 +
		BACK_OVERSHOOT * (progress - 1) ** 2,
};

export interface Tween<Value> {
	at: number;
	duration: number;
	from: Value;
	to: Value;
	easing: Easing;
}

export interface TweenState<CurrentTween> {
	tween: CurrentTween;
	started: boolean;
	progress: number;
	eased: number;
}

export interface ExplainerStep {
	at: number;
	title: string;
	body: string;
}

// The latest tween that has started owns the property; before any has started, the first
// one holds its start value. Every frame is a pure function of time, so seeking works.
export function tweenStateAt<CurrentTween extends Tween<unknown>>(
	tweens: readonly CurrentTween[],
	time: number,
): TweenState<CurrentTween> | undefined {
	if (!tweens.length) return undefined;
	let tween = tweens[0];
	for (let index = tweens.length - 1; index >= 0; index--) {
		if (tweens[index].at <= time) {
			tween = tweens[index];
			break;
		}
	}
	const started = tween.at <= time;
	const progress = !started
		? 0
		: tween.duration > 0
			? Math.min(1, (time - tween.at) / tween.duration)
			: 1;
	return { tween, started, progress, eased: EASINGS[tween.easing](progress) };
}

export const interpolate = (from: number, to: number, eased: number) =>
	from + (to - from) * eased;

export function stepIndexAt(
	steps: readonly ExplainerStep[],
	time: number,
): number {
	let index = 0;
	steps.forEach((step, stepIndex) => {
		if (step.at <= time) index = stepIndex;
	});
	return index;
}

// How much of each step has played, from 0 to 1, for the progress dots.
export function stepFillsAt(
	steps: readonly ExplainerStep[],
	total: number,
	time: number,
): number[] {
	return steps.map((step, index) => {
		const end = steps[index + 1]?.at ?? total;
		if (time >= end) return 1;
		if (time < step.at) return 0;
		return end > step.at ? (time - step.at) / (end - step.at) : 1;
	});
}
