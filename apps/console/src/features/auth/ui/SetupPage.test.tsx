import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/shared/api/errors";
import { authKeys } from "../api/auth-queries";
import { openedSetupToken } from "../model/setup-link";
import { SetupPage } from "./SetupPage";

const { location, navigate, setUpAdmin } = vi.hoisted(() => {
	const location = { hash: "" };
	return {
		location,
		navigate: () => {
			location.hash = "";
		},
		setUpAdmin: vi.fn(),
	};
});

vi.mock("@tanstack/react-router", () => ({
	useLocation: () => location,
	useNavigate: () => navigate,
}));
vi.mock("@/features/health", () => ({
	useBackendHealth: () => ({ state: "ok", text: "Backend connected" }),
}));
vi.mock("../api/auth-mutations", () => ({
	useSetUpAdmin: () => ({ mutateAsync: setUpAdmin, isPending: false }),
}));

function openSetup(hash: string) {
	location.hash = hash;
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	client.setQueryData(authKeys.session(), {
		setup_required: true,
		signed_in: false,
		username: null,
		remember_device_days: 7,
	});
	return render(
		<QueryClientProvider client={client}>
			<SetupPage />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	sessionStorage.clear();
	setUpAdmin.mockReset();
});

test("without the link it says where the link is and asks for nothing", () => {
	openSetup("");
	expect(screen.getByText("Open your setup link")).toBeTruthy();
	expect(screen.getByText("docker compose logs server")).toBeTruthy();
	expect(screen.queryByRole("textbox")).toBeNull();
});

test("the link opens the account form, and a reload keeps it", () => {
	openSetup("token=7c1e0b9a").unmount();
	openSetup("");
	expect(screen.getByLabelText("Username")).toBeTruthy();
});

test("a rejected link goes back to the steps with the reason", async () => {
	setUpAdmin.mockRejectedValue(new ApiError("token", 403));
	openSetup("token=old");
	for (const [label, value] of [
		["Username", "admin"],
		["Password", "long-enough"],
		["Repeat the password", "long-enough"],
	] as const)
		fireEvent.change(screen.getByLabelText(label), { target: { value } });
	fireEvent.click(screen.getByRole("button", { name: "Create admin account" }));

	expect(
		await screen.findByText("This setup link no longer works"),
	).toBeTruthy();
	expect(screen.getByText("Open your setup link")).toBeTruthy();
	expect(setUpAdmin.mock.calls[0]?.[0].setup_token).toBe("old");
	expect(openedSetupToken.read()).toBeNull();
});
