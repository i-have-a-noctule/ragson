import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { OWNS_UNAUTHORIZED } from "../model/auth-meta";
import type {
	AuthSession,
	PasswordChangeBody,
	SetupBody,
	SignInBody,
} from "../model/auth-types";
import { authKeys } from "./auth-queries";

const SIGNED_OUT_SESSION: AuthSession = {
	setup_required: false,
	signed_in: false,
	username: null,
};

function useStoreSession() {
	const queryClient = useQueryClient();
	return (session: AuthSession) =>
		queryClient.setQueryData(authKeys.session(), session);
}

export function useSetUpAdmin() {
	const storeSession = useStoreSession();
	return useMutation({
		mutationFn: async (setup: SetupBody) =>
			dataOf(await api.POST("/auth/setup", { body: setup })),
		onSuccess: storeSession,
	});
}

export function useSignIn() {
	const storeSession = useStoreSession();
	return useMutation({
		mutationFn: async (credentials: SignInBody) =>
			dataOf(await api.POST("/auth/sign-in", { body: credentials })),
		onSuccess: storeSession,
		meta: OWNS_UNAUTHORIZED,
	});
}

export function useSignOut() {
	const storeSession = useStoreSession();
	return useMutation({
		mutationFn: async () => {
			await api.POST("/auth/sign-out");
		},
		onSuccess: () => storeSession(SIGNED_OUT_SESSION),
	});
}

export function useChangePassword() {
	const storeSession = useStoreSession();
	return useMutation({
		mutationFn: async (change: PasswordChangeBody) =>
			dataOf(await api.PUT("/auth/password", { body: change })),
		onSuccess: storeSession,
	});
}
