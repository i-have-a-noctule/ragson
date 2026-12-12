import { expect, test } from "vitest";

import {
	arrangeModelOptions,
	buildCatalog,
	catalogSummary,
	describeRoleUsage,
	isModelDefaultFor,
	limitConnectionCatalogMatches,
	matchesCatalogSearch,
	scopeCatalog,
} from "./model-catalog";
import type {
	CatalogModel,
	LocalModelInfo,
	ProviderConnectionView,
	RoleDefaultsView,
} from "./provider-types";

const openai: ProviderConnectionView = {
	connection_id: "openai",
	provider_type: "openai",
	provider_display_name: "OpenAI",
	display_name: "OpenAI prod",
	source: "environment",
	editable: false,
	capabilities: ["llm", "embedding"],
	enabled_capabilities: ["llm", "embedding"],
	settings: {},
	secret_hints: {},
	status: { state: "ok", checks: [], checked_at: null },
	default_for_roles: ["llm"],
	created_at: null,
	updated_at: null,
};

const defaults: RoleDefaultsView = {
	defaults: {
		llm: { connection_id: "openai", model: "gpt-5" },
		embedding: { connection_id: "openai", model: "text-embedding-3-small" },
	},
	sources: {
		llm: "user",
		judge_llm: "fallback",
		embedding: "environment",
		decision: "none",
		rerank: "none",
	},
};

const minilm: LocalModelInfo = {
	model_id: "sentence-transformers/all-MiniLM-L6-v2",
	capability: "embedding",
	display_name: "MiniLM",
	curated: true,
	huggingface_url: "",
	remote_code_accepted: false,
	requires_remote_code: false,
	supports_late_chunking: false,
	size_is_approximate: false,
	state: "ready",
};

test("lists role defaults first, then local models, then catalog matches", () => {
	const catalog = buildCatalog({
		defaults,
		connections: [openai],
		localModels: [minilm],
		connectionOptions: [
			{
				connectionId: "openai",
				option: { model: "gpt-5", capability: "llm", source: "catalog" },
			},
			{
				connectionId: "openai",
				option: { model: "gpt-4.1", capability: "llm", source: "catalog" },
			},
		],
	});
	expect(catalog.map((model) => [model.model, model.source])).toEqual([
		["gpt-5", "role_default"],
		["text-embedding-3-small", "role_default"],
		[minilm.model_id, "local"],
		["gpt-4.1", "connection_catalog"],
	]);
	expect(catalog[0].usedBy.map(describeRoleUsage)).toEqual([
		"LLM",
		"Evidence judge LLM (fallback)",
	]);
});

test("matches by capability and by model or connection name", () => {
	const [gpt] = buildCatalog({
		defaults,
		connections: [openai],
		localModels: [],
		connectionOptions: [],
	});
	expect(matchesCatalogSearch(gpt, "llm", "prod")).toBe(true);
	expect(matchesCatalogSearch(gpt, "embedding", "")).toBe(false);
	expect(matchesCatalogSearch(gpt, "all", "claude")).toBe(false);
});

test("a fallback default is not a deliberate choice", () => {
	const [gpt] = buildCatalog({
		defaults,
		connections: [openai],
		localModels: [],
		connectionOptions: [],
	});
	expect(isModelDefaultFor(gpt, "llm", defaults)).toBe(true);
	expect(isModelDefaultFor(gpt, "judge_llm", defaults)).toBe(false);
});

test("caps catalog matches but keeps every model in use", () => {
	const catalogMatch = (index: number): CatalogModel => ({
		key: String(index),
		connectionId: "openai",
		connectionName: "OpenAI",
		connectionState: "ok",
		model: `model-${index}`,
		capability: "llm",
		source: "connection_catalog",
		usedBy: [],
		localModel: null,
	});
	const matches = Array.from({ length: 30 }, (_, index) => catalogMatch(index));
	const { shown, hiddenCount } = limitConnectionCatalogMatches(matches);
	expect(shown).toHaveLength(25);
	expect(hiddenCount).toBe(5);
	expect(catalogSummary(matches, 1)).toBe(
		"0 remote models in use, 1 local model available",
	);
	expect(catalogSummary(matches, 0)).toBe("0 remote models in use");
});

test("scopes the catalog to one connection", () => {
	const catalog = buildCatalog({
		defaults,
		connections: [openai],
		localModels: [minilm],
		connectionOptions: [],
	});
	expect(scopeCatalog(catalog, "openai").map((model) => model.model)).toEqual([
		"gpt-5",
		"text-embedding-3-small",
	]);
	expect(scopeCatalog(catalog, null)).toBe(catalog);
});

test("offers downloaded local models first and the rest only for download", () => {
	const bge = {
		...minilm,
		model_id: "BAAI/bge-small-en-v1.5",
		state: "downloading",
	} as const;
	const { selectable, downloadable } = arrangeModelOptions(
		[
			{
				model: "zeta/e5",
				capability: "embedding",
				source: "local",
				downloaded: false,
			},
			{
				model: bge.model_id,
				capability: "embedding",
				source: "local",
				downloaded: false,
			},
			{
				model: minilm.model_id,
				capability: "embedding",
				source: "local",
				downloaded: false,
			},
		],
		[minilm, bge],
	);
	expect(selectable.map((option) => option.model)).toEqual([minilm.model_id]);
	expect(
		downloadable.map(({ option, isDownloading }) => [
			option.model,
			isDownloading,
		]),
	).toEqual([
		[bge.model_id, true],
		["zeta/e5", false],
	]);
});

test("lists local models best scored first, unscored ones last", () => {
	const scored = (model: string, value: number) => ({
		model,
		capability: "embedding" as const,
		source: "local" as const,
		downloaded: true,
		benchmark: {
			name: "mteb_retrieval" as const,
			label: "MTEB(Multilingual, v2) Retrieval · nDCG@10",
			value,
			source_label: "MTEB",
			source_url: "https://huggingface.co/spaces/mteb/leaderboard",
			retrieved_on: "2026-10-23",
		},
	});
	const { selectable } = arrangeModelOptions(
		[
			scored("BAAI/bge-small-en-v1.5", 36.26),
			{
				model: "acme/unscored",
				capability: "embedding",
				source: "local",
				downloaded: true,
			},
			scored("Qwen/Qwen3-Embedding-0.6B", 64.65),
			scored("BAAI/bge-m3", 54.59),
		],
		[],
	);
	expect(selectable.map((option) => option.model)).toEqual([
		"Qwen/Qwen3-Embedding-0.6B",
		"BAAI/bge-m3",
		"BAAI/bge-small-en-v1.5",
		"acme/unscored",
	]);
});

test("lists remote models newest first", () => {
	const { selectable, downloadable } = arrangeModelOptions(
		[
			{ model: "gpt-4.1", capability: "llm", source: "catalog" },
			{ model: "gpt-5.1", capability: "llm", source: "catalog" },
			{ model: "gpt-5", capability: "llm", source: "live" },
		],
		[],
	);
	expect(selectable.map((option) => option.model)).toEqual([
		"gpt-5.1",
		"gpt-5",
		"gpt-4.1",
	]);
	expect(downloadable).toEqual([]);
});
