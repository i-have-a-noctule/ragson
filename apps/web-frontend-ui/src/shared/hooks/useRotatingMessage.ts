import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/shared/lib/motion";
import { shuffledCycle } from "@/shared/lib/shuffled-cycle";

const MINIMUM_ROTATION_DELAY_MS = 2500;
const MAXIMUM_ROTATION_DELAY_MS = 4000;

const rotationDelay = () =>
	MINIMUM_ROTATION_DELAY_MS +
	Math.random() * (MAXIMUM_ROTATION_DELAY_MS - MINIMUM_ROTATION_DELAY_MS);

export function useRotatingMessage(pool: readonly string[]): string {
	const [nextMessage] = useState(() => shuffledCycle(pool));
	const [message, setMessage] = useState(nextMessage);
	const isStill = prefersReducedMotion();
	const rotates = !isStill && pool.length > 1;

	useEffect(() => {
		if (!rotates) return;
		let rotationTimer = 0;
		const scheduleRotation = () => {
			rotationTimer = window.setTimeout(() => {
				setMessage(nextMessage());
				scheduleRotation();
			}, rotationDelay());
		};
		scheduleRotation();
		return () => window.clearTimeout(rotationTimer);
	}, [rotates, nextMessage]);

	return isStill ? pool[0] : message;
}
