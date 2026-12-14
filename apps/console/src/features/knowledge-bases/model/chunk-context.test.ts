import { expect, test } from "vitest";
import type { LocalModelInfo } from "@/features/providers";
import {
	chunkContextReadiness,
	describeContextCalls,
	lateChunkingProblem,
} from "./chunk-context";

const localModel = (
	modelId: string,
	supportsLateChunking: boolean,
): LocalModelInfo => ({
	model_id: modelId,
	capability: "embedding",
	display_name: modelId,
	curated: true,
	huggingface_url: "",
	remote_code_accepted: false,
	requires_remote_code: false,
	size_is_approximate: true,
	state: "ready",
	supports_late_chunking: supportsLateChunking,
});
const LOCAL_MODELS = [localModel("nomic", true), localModel("bge-m3", false)];
const local = (model: string) => ({ connection_id: "builtin:local", model });

test("late chunking names the model that can not do it", () => {
	expect(lateChunkingProblem(local("nomic"), LOCAL_MODELS)).toBeNull();
	expect(lateChunkingProblem(local("bge-m3"), LOCAL_MODELS)).toMatch(/^bge-m3/);
	expect(
		lateChunkingProblem(
			{ connection_id: "env:openai", model: "nomic" },
			LOCAL_MODELS,
		),
	).toMatch(/does not give token vectors/);
	expect(lateChunkingProblem(local("nomic"), undefined)).toBeNull();
});

test("the calls say their size, or say that each chunk is one call", () => {
	expect(describeContextCalls({ calls: 1412 })).toBe(
		"Up to 1,412 paid model calls. Chunks that did not change are free.",
	);
	expect(describeContextCalls({ calls: 1 })).toMatch(/1 paid model call\./);
	expect(describeContextCalls({ calls: 0 })).toMatch(/^No model calls/);
	expect(describeContextCalls({ calls: null })).toMatch(
		/^One paid model call per chunk/,
	);
});

test("a contextual build waits for its model and its count", () => {
	const counted = { status: "counted", calls: 12 } as const;
	expect(
		chunkContextReadiness("contextual", "gpt", { status: "counting" }).ready,
	).toBe(false);
	expect(chunkContextReadiness("contextual", null, counted).ready).toBe(false);
	expect(chunkContextReadiness("contextual", "gpt", counted).ready).toBe(true);
	expect(
		chunkContextReadiness("none", null, { status: "counting" }).ready,
	).toBe(true);
});
