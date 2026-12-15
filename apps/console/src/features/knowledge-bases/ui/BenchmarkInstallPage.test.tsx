import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { type Benchmark, benchmarkKeys } from "@/features/benchmarks";
import { BenchmarkInstallPage } from "./BenchmarkInstallPage";

const FRAMES: Benchmark = {
	benchmark_id: "frames",
	knowledge_base_id: "benchmark_frames",
	title: "FRAMES",
	description: "Wikipedia articles and questions that combine them.",
	license: "Apache 2.0 (questions), CC BY-SA 4.0 (Wikipedia text)",
	attribution: "FRAMES by Krishna et al. (Google, 2024).",
	source_url: "https://huggingface.co/datasets/google/frames-benchmark",
	documentation_url: "https://arxiv.org/abs/2409.12941",
	repository_id: "ragson-oficial/benchmarks",
	revision: "main",
	document_count: 2474,
	case_count: 824,
	approximate_tokens: 21_000_000,
	download_bytes: 41_000_000,
	installed: false,
	install: null,
};

// jsdom has no matchMedia, which the loaders read to honour reduced motion.
beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

function renderInstallPage(benchmark: Benchmark) {
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	client.setQueryData(benchmarkKeys.list(), [benchmark]);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	render(
		<QueryClientProvider client={client}>
			<RouterContextProvider router={router}>
				<BenchmarkInstallPage benchmarkId="frames" />
			</RouterContextProvider>
		</QueryClientProvider>,
	);
}

test("shows the size, the estimate of tokens and the license before the install", () => {
	renderInstallPage(FRAMES);

	expect(screen.getByRole("button", { name: "Install · 41 MB" })).toBeEnabled();
	expect(screen.getByText("~21M")).toBeInTheDocument();
	expect(screen.getByText(FRAMES.license)).toBeInTheDocument();
	expect(screen.getByText(FRAMES.attribution)).toBeInTheDocument();
});

test("names the running step while the install runs", () => {
	renderInstallPage({
		...FRAMES,
		install: {
			status: "installing",
			progress: { step: "unpacking", done: 1, total: 4 },
			error: null,
		},
	});

	expect(
		screen.getByRole("button", { name: "Install · 41 MB" }),
	).toBeDisabled();
	expect(screen.getByText(/Unpacking the bundle · 1 \/ 4/)).toBeInTheDocument();
});

test("names the cause of a failed install and offers to try again", () => {
	renderInstallPage({
		...FRAMES,
		install: { status: "failed", progress: null, error: "download refused" },
	});

	expect(screen.getByText(/download refused/)).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

test("after the install, offers Build index for the benchmark", () => {
	renderInstallPage({ ...FRAMES, installed: true });

	expect(screen.queryByRole("button", { name: /Install/ })).toBeNull();
	expect(screen.getByRole("link", { name: "Build index" })).toHaveAttribute(
		"href",
		"/knowledge-bases/new-index?knowledgeBaseId=benchmark_frames",
	);
});
