# Model Selector UI Implementation

## Overview

The model combobox shows, per option, the benchmark value and price (API models) or estimated memory (local models); the local-model download dialog shows full benchmark + hardware facts. The all-models table is **not** changed.

## Files to Modify/Create

- `apps/web-frontend-ui/src/features/providers/model/provider-types.ts` — alias `ModelBenchmark`, `LocalModelHardware`.
- `apps/web-frontend-ui/src/features/providers/model/model-option-facts.ts` (new) + `model-option-facts.test.ts` — pure formatters (below).
- `apps/web-frontend-ui/src/features/providers/model/model-catalog.ts` — `describeModelOption` (`:309-319`) delegates to `modelOptionFacts`; keep the existing local/live/context-window wording as the fallback when no metadata exists.
- `apps/web-frontend-ui/src/features/providers/model/provider-descriptions.test.ts` — update the `describeModelOption` expectations (`:53-80`).
- `apps/web-frontend-ui/src/features/providers/ui/ModelCombobox.tsx` (`:142-178`) — item meta becomes up to two `menu-item-meta` spans (benchmark, then price-or-memory) with `title={describeBenchmarkSource(...)}`; a sources footnote under the `CommandList`.
- `apps/web-frontend-ui/src/features/providers/ui/LocalModelConfirmDialog.tsx` — `ModelFacts` (`:25-52`) gains "Benchmark", "Parameters", "Memory (estimated)", "Runs on".
- `apps/web-frontend-ui/src/shared/styles/sections/providers.css` — `.model-combobox-facts` (inline-flex, gap 8px, `tabular-nums`); `.model-combobox-sources` (`hint`, label size, padding inside the popover).

## Implementation Guidelines

```ts
// model/model-option-facts.ts (orientative)
export const MISSING_FACT = "—";

export function formatBenchmark(benchmark: ModelBenchmark | null | undefined): string {
  if (!benchmark) return MISSING_FACT;
  return `${BENCHMARK_SHORT_LABELS[benchmark.name]} ${formatBenchmarkValue(benchmark)}`;
}
// BENCHMARK_SHORT_LABELS: mteb_retrieval "MTEB", ettin_rerank "nDCG", agentset_elo "ELO",
// jevbench "JevBench", artificial_analysis_intelligence "AA index"
// formatBenchmarkValue: ELO → integer; others → one decimal

export function describeBenchmarkSource(benchmark: ModelBenchmark): string {
  // "MTEB(Multilingual, v2) Retrieval · nDCG@10 — MTEB, retrieved 2026-10-23"
}

export function formatModelPrice(option: ProviderModelOption): string {
  if (option.cost_per_thousand_queries != null) return `${usd(option.cost_per_thousand_queries)}/1K queries`;
  const input = option.input_cost_per_million_tokens, output = option.output_cost_per_million_tokens;
  if (input == null) return MISSING_FACT;
  if (input === 0 && !output) return "Free";
  return output ? `${usd(input)} / ${usd(output)} per M` : `${usd(input)}/M tokens`;
}

export function formatHardware(hardware: LocalModelHardware | null | undefined): string {
  if (!hardware) return MISSING_FACT;
  return `~${formatBytes(hardware.estimated_memory_megabytes * 1_000_000)} RAM`;
}

export function modelOptionFacts(option: ProviderModelOption): { benchmark: string; cost: string } {
  return { benchmark: formatBenchmark(option.benchmark),
           cost: option.source === "local" ? formatHardware(option.hardware) : formatModelPrice(option) };
}

export function benchmarkSourcesOf(options: readonly ProviderModelOption[]): string[];
// distinct source_label values in display order; when any is Artificial Analysis, the entry is
// "Source: Artificial Analysis (artificialanalysis.ai)" (the attribution the AA terms require).
```

- `usd(n)`: up to 3 significant decimals without trailing zeros (`$0.02`, `$0.042`, `$4`). Keep it in `model-option-facts.ts` (one feature uses it, rule 1); `shared/lib/format.ts#formatCost` has fixed 4 decimals and a different purpose.
- Combobox item:

```tsx
<CommandItem value={option.model} onSelect={chooseModel}>
  <span className="model-combobox-id">{option.model}</span>
  <span className="model-combobox-facts">
    <span className="menu-item-meta" title={option.benchmark ? describeBenchmarkSource(option.benchmark) : undefined}>{facts.benchmark}</span>
    <span className="menu-item-meta">{facts.cost}</span>
  </span>
</CommandItem>
```

- Keep the existing order from `arrangeModelOptions` (user decision: scores don't sort).
- `CommandItem value` stays `option.model` so cmdk filtering is unchanged (facts are not searchable).
- Download-group items (`Not downloaded`) show `formatHardware` next to the Download button so users see the cost before downloading.
- Sources footnote: `<p className="hint model-combobox-sources">Scores: {benchmarkSourcesOf(options).join(" · ")}</p>`, only when at least one option has a benchmark.
- Dialog facts: "Benchmark" → `describeBenchmarkSource` or "Not benchmarked"; "Parameters" → `formatInt(hardware.parameter_count)`; "Memory (estimated)" → `formatHardware`; "Runs on" → `cpu_ok: "CPU is fine"`, `gpu_recommended: "GPU recommended for large corpora"`.

Tests (`model-option-facts.test.ts`): each benchmark name's short label; ELO integer vs decimal; per-query vs per-token vs free vs missing price; local option uses hardware; AA attribution string present when an AA benchmark exists.

## Dependencies

Module 06 wire fields and regenerated `schema.gen.ts`.

## Integration Notes

- `ModelCombobox` is used by `ProviderRolePickers`, `LanguageModelPicker` (datasets) and `EmbeddingPicker` (knowledge bases); all get the facts with no prop change.
- Popover width: if facts overflow, widen `.model-combobox` content to `min(560px, 100vw - 32px)`; never wrap the model id.
