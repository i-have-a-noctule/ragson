import { z } from "zod";

import { storedValue, useStoredValue } from "@/shared/lib/stored-value";

const ONBOARDING_HIDDEN_STORAGE_KEY = "rag-arena.onboarding-hidden.v1";

const storedOnboardingHidden = storedValue(
	ONBOARDING_HIDDEN_STORAGE_KEY,
	z.boolean(),
	false,
);

export function useOnboardingHidden() {
	const isHidden = useStoredValue(storedOnboardingHidden);
	return { isHidden, hide: () => storedOnboardingHidden.write(true) };
}
