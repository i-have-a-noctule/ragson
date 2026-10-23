import type { ProviderModelOption, ProviderType } from "./provider-types";

// Ordered by how widely each provider is used, so the common choices are always first.
export const PROVIDER_POPULARITY: readonly ProviderType[] = [
	"openai",
	"anthropic",
	"openrouter",
	"gemini",
	"vertex_ai",
	"azure_openai",
	"bedrock",
	"mistral",
	"xai",
	"deepseek",
	"groq",
	"cohere",
	"voyage",
	"together_ai",
	"fireworks_ai",
	"jina_ai",
	"cerebras",
	"azure_ai",
	"ollama",
	"openai_compatible",
	"anthropic_compatible",
	"local",
];

// OpenRouter and similar routers prefix every model id with the lab that made it.
export const MODEL_CREATOR_POPULARITY: readonly string[] = [
	"openai",
	"anthropic",
	"google",
	"meta-llama",
	"mistralai",
	"x-ai",
	"deepseek",
	"qwen",
	"cohere",
	"amazon",
	"microsoft",
	"nvidia",
];

export const MODEL_CREATOR_LABELS: Readonly<Record<string, string>> = {
	openai: "OpenAI",
	anthropic: "Anthropic",
	google: "Google",
	"meta-llama": "Meta",
	mistralai: "Mistral",
	"x-ai": "xAI",
	deepseek: "DeepSeek",
	qwen: "Qwen",
	cohere: "Cohere",
	amazon: "Amazon",
	microsoft: "Microsoft",
	nvidia: "NVIDIA",
};

const MAX_LISTED_CREATORS = 8;
const CREATOR_SEPARATOR = "/";

function popularityRank<Name>(ranking: readonly Name[], name: Name): number {
	const rank = ranking.indexOf(name);
	return rank === -1 ? ranking.length : rank;
}

export const compareProviderPopularity = (
	first: ProviderType,
	second: ProviderType,
) =>
	popularityRank(PROVIDER_POPULARITY, first) -
	popularityRank(PROVIDER_POPULARITY, second);

export function byProviderPopularity<Item>(
	items: readonly Item[],
	providerTypeOf: (item: Item) => ProviderType,
): Item[] {
	return [...items].sort((first, second) =>
		compareProviderPopularity(providerTypeOf(first), providerTypeOf(second)),
	);
}

export function modelCreatorOf(modelId: string): string | null {
	const separatorIndex = modelId.indexOf(CREATOR_SEPARATOR);
	return separatorIndex > 0 ? modelId.slice(0, separatorIndex) : null;
}

export const modelCreatorLabel = (creator: string) =>
	MODEL_CREATOR_LABELS[creator] ?? creator;

export function modelCreatorsOf(
	options: readonly ProviderModelOption[],
): string[] {
	const modelCountByCreator = new Map<string, number>();
	for (const option of options) {
		const creator = modelCreatorOf(option.model);
		if (creator)
			modelCountByCreator.set(
				creator,
				(modelCountByCreator.get(creator) ?? 0) + 1,
			);
	}
	return [...modelCountByCreator.keys()]
		.sort(
			(first, second) =>
				popularityRank(MODEL_CREATOR_POPULARITY, first) -
					popularityRank(MODEL_CREATOR_POPULARITY, second) ||
				(modelCountByCreator.get(second) ?? 0) -
					(modelCountByCreator.get(first) ?? 0) ||
				first.localeCompare(second),
		)
		.slice(0, MAX_LISTED_CREATORS);
}

export const isFromCreator = (
	option: ProviderModelOption,
	creator: string | null,
) => creator === null || modelCreatorOf(option.model) === creator;
