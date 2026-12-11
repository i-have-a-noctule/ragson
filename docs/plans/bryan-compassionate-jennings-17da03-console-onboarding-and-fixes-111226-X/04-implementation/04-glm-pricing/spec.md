# GLM pricing (CER-108)

| | |
|---|---|
| **What changes** | GLM calls get a cost: through a native Z.ai provider type, or through prices that the user types on a compatible connection. |
| **Who notices** | The user who compares a GLM contender: the cost column, the cheapest contender and the cost axis come back. |
| **Files** | 1 new · ~14 edited · 0 deleted |
| **Depends on** | [Temperature](../03-temperature/spec.md) (both edit the `LiteLLMLanguageModel` constructor) |

## Today → Proposed

**Today.** A GLM model on an Anthropic-compatible connection routes as `anthropic/glm-5.3-flash`. The LiteLLM price map has no such key, so every run has `cost_usd: null`.

**Proposed.** The Models screen offers a "Z.ai" connection type. Its calls route as `zai/<model>` and LiteLLM prices them. A compatible connection gets an optional "Model prices" field; Ragson prices its calls from the tokens and those prices.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/catalogs/schemas.py` | `EDIT` | `+1 −0` | `ProviderType.ZAI = "zai"`. |
| `apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py` | `EDIT` | `+22 −0` | The `zai` entry and a `model_prices` field on both compatible types. |
| `apps/server/src/rag_server/infrastructure/connections/schemas.py` | `EDIT` | `~+1` | `CredentialFieldKind.MODEL_PRICES`. |
| `apps/server/src/rag_server/infrastructure/connections/credentials.py` | `EDIT` | `~+30` | `parse_model_prices`, `configured_model_price`; the field never reaches LiteLLM. |
| `apps/server/src/rag_server/application/connections/validation.py` | `EDIT` | `~+6` | Normalizes and validates the prices text. |
| `packages/rag-sdk/src/rag_sdk/core/schemas.py` | `EDIT` | `~+12` | `ModelPrice` with `cost_usd(usage)`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/costs.py` | `EDIT` | `+9 −2` | `reported_cost_usd` falls back to a `ModelPrice`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py` | `EDIT` | `~+4 −1` | Constructor kwarg `price: ModelPrice \| None`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/decision_model.py`, `embedding_model.py` | `EDIT` | `~+8 −2` | The same kwarg. |
| `apps/server/src/rag_server/application/providers/factory.py` | `EDIT` | `~+8` | Passes the connection price of the model. |
| `apps/server/src/rag_server/application/providers/model_options.py` | `EDIT` | `~+10 −2` | `configured_option` shows the connection prices. |
| `apps/web-frontend-ui/src/features/providers/ui/CredentialInput.tsx` | `EDIT` | `~+20` | A `model_prices` field is a `Textarea` with a hint. |
| `apps/web-frontend-ui/src/features/providers/model/connection-form.ts` | `EDIT` | `~+1 −1` | Adds `zai` to a provider group. |
| `apps/web-frontend-ui/src/features/providers/model/provider-logos.ts`, `provider-popularity.ts` | `EDIT` | `~+2` | Logo `z-ai.svg` and a popularity slot for `zai`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | generated | `pnpm generate:api`. |

## What the user sees

```text
ADD CONNECTION · Anthropic compatible
 API base      https://api.z.ai/api/anthropic
 API key       ••••••••
 Model ids     glm-5.4, glm-5.3-flash
 Model prices  ┌─────────────────────────────────┐
               │ glm-5.4: 1.40 / 4.40            │
               │ glm-5.3-flash: 0.15 / 0.50      │
               └─────────────────────────────────┘
               USD per million tokens, input / output. One model per line.
               Leave a model out and its cost stays unknown.
```

## Steps

### Unit 1 — `feat(providers): add z.ai as a provider type`

- [ ] **1. Add the type.** Add `ProviderType.ZAI` and an `_api_key_provider(ProviderType.ZAI, "Z.ai", frozenset({LLM}), "ZAI_API_KEY", openrouter_creator="z-ai", ...)` entry.
    - *Done when* `GET /providers/types` lists "Z.ai" and its model list shows `glm-5.3-flash` with $0.15 / $0.50.
- [ ] **2. Show it in the console.** Add `zai` to `PROVIDER_LOGOS` (`/logos/z-ai.svg`), to `PROVIDER_POPULARITY` and to the hosted group of `PROVIDER_GROUPS`. Regenerate the wire types.
    - *Done when* Add connection offers Z.ai with its logo.

> [!WARNING]
> Name the env variable `ZAI_API_KEY`. LiteLLM's `zai` provider reads that name, and the catalog activates the environment connection from it.

### Unit 2 — `feat(providers): price compatible models from the connection (CER-108)`

- [ ] **3. Add the field kind.** Add `CredentialFieldKind.MODEL_PRICES` and a `model_prices_field(env)` helper. Add the field to `OPENAI_COMPATIBLE` and `ANTHROPIC_COMPATIBLE`, not required.
    - *Done when* `GET /providers/types` shows the field on both types.
- [ ] **4. Parse and validate the prices.** Add `parse_model_prices(text) -> dict[str, ModelPrice]`. Each line is `id: input / output`. A malformed line rejects the save with its line number.
    - *Done when* `"glm-5.3-flash: 0.15 / 0.50"` gives input 1.5e-7 and output 5e-7 per token, and `"glm: x"` returns HTTP 422 that names line 1.
- [ ] **5. Keep the prices out of LiteLLM.** Skip `MODEL_PRICES` in `credential_field_arguments`, as `MODEL_LIST` is skipped.
    - *Done when* a call to a compatible connection gets no `model_prices` keyword.
- [ ] **6. Compute the cost.** Add `ModelPrice.cost_usd(usage)`. Give `reported_cost_usd` a `fallback_price`. It uses the price when LiteLLM reports no cost. Pass the price through the language, decision and embedding model constructors.
    - *Done when* a fake completion with 1000 prompt and 200 completion tokens and no `response_cost` reports $0.00025 at $0.15 / $0.50.
- [ ] **7. Show the prices in the model list.** In `configured_option`, take the prices of the connection before the LiteLLM catalog.
    - *Done when* the model picker shows "$0.15 in · $0.50 out" for `glm-5.3-flash`.
- [ ] **8. Edit the prices in the form.** In `CredentialInput`, render `model_prices` as a `Textarea` with the `Coins` label icon and the hint above. Regenerate the wire types.
    - *Done when* a save and a reload keep the text.

> [!DECISION]
> Ragson prices the call itself. It does not pass `input_cost_per_token` to `litellm.completion`, because LiteLLM then registers the price under `anthropic/<model>` for the whole process. Two connections with the same model id would overwrite each other.

> [!WARNING]
> Keep the LiteLLM cost first. Use the connection price only when `reported_cost_usd` gives `None`, so a mapped model keeps its cached-token pricing.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/integrations/litellm/costs.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/integrations/litellm/costs.py
+++ b/packages/rag-sdk/src/rag_sdk/integrations/litellm/costs.py
@@ -15,10 +15,17 @@
 def reported_cost_usd(
-    hidden_params: Mapping[str, object] | None, routed_model: str
+    hidden_params: Mapping[str, object] | None,
+    routed_model: str,
+    *,
+    usage: ModelUsage,
+    fallback_price: ModelPrice | None = None,
 ) -> float | None:
     raw_cost = (hidden_params or {}).get(RESPONSE_COST_HIDDEN_PARAM)
-    if not isinstance(raw_cost, int | float):
-        return None
-    is_unpriced_model = raw_cost == 0 and not _is_mapped_model(routed_model)
-    if is_unpriced_model:
-        return None
-    return float(raw_cost)
+    is_reported = isinstance(raw_cost, int | float) and not (
+        raw_cost == 0 and not _is_mapped_model(routed_model)
+    )
+    if is_reported:
+        return float(raw_cost)
+    return fallback_price.cost_usd(usage) if fallback_price else None
```

### `apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py
+++ b/apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py
@@ -388,6 +388,7 @@
     ProviderTypeSpec(
         provider_type=ProviderType.OPENAI_COMPATIBLE,
         ...
         credential_fields=(
             ...,
             model_ids_field("OPENAI_COMPATIBLE_MODELS"),
+            model_prices_field("OPENAI_COMPATIBLE_MODEL_PRICES"),
         ),
@@ -406,6 +407,7 @@
     ProviderTypeSpec(
         provider_type=ProviderType.ANTHROPIC_COMPATIBLE,
         ...
             model_ids_field("ANTHROPIC_COMPATIBLE_MODELS"),
+            model_prices_field("ANTHROPIC_COMPATIBLE_MODEL_PRICES"),
         ),
+    _api_key_provider(
+        ProviderType.ZAI,
+        "Z.ai",
+        frozenset({ProviderCapability.LLM}),
+        "ZAI_API_KEY",
+        documentation_url="https://docs.z.ai/",
+        openrouter_creator="z-ai",
+    ),
```

## Contracts

```python
class ModelPrice(FrozenModel):
    input_cost_per_token: float = Field(ge=0)
    output_cost_per_token: float = Field(ge=0)

    def cost_usd(self, usage: ModelUsage) -> float:
        return (
            usage.prompt_tokens * self.input_cost_per_token
            + usage.completion_tokens * self.output_cost_per_token
        )
```

Prices text, one line per model, USD per million tokens:

```text
<model id>: <input price> / <output price>
```
