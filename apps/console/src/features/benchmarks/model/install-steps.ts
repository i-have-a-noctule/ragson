import { type ProgressUpdate, progressCaption } from "@/shared/lib/progress";
import type { Benchmark } from "./benchmark-types";

// Wire contract with INSTALL_STEPS in ragson_server/application/benchmarks/service.py.
export const INSTALL_STEP_LABELS: Readonly<Record<string, string>> = {
	downloading: "Downloading the documents",
	unpacking: "Unpacking the bundle",
	publishing: "Publishing the knowledge base",
	seeding_testset: "Creating the test set",
};

export const installCaption = (progress: ProgressUpdate | null | undefined) =>
	progressCaption(progress, INSTALL_STEP_LABELS);

export const isInstalling = (benchmark: Pick<Benchmark, "install">) =>
	benchmark.install?.status === "installing";

export const isAnyInstalling = (benchmarks: readonly Benchmark[] | undefined) =>
	benchmarks?.some(isInstalling) ?? false;
