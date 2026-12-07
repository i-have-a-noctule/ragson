import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { ownsUnauthorized, redirectToSignIn } from "@/features/auth";
import { isUnauthorized } from "@/shared/api/api-error";

function signInAgainWhenUnauthorized(error: unknown) {
	if (isUnauthorized(error)) redirectToSignIn();
}

export const queryClient = new QueryClient({
	queryCache: new QueryCache({ onError: signInAgainWhenUnauthorized }),
	mutationCache: new MutationCache({
		onError: (error, _variables, _context, mutation) => {
			if (!ownsUnauthorized(mutation.meta)) signInAgainWhenUnauthorized(error);
		},
	}),
	defaultOptions: {
		queries: { refetchOnWindowFocus: false, retry: 1 },
	},
});
