# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Solo crítico
- **Detail Level**: Pseudocode

## 💬 Q&A and Rationale

### 🏷️ Default reranker

**Q:** Which local reranker is the default, and how does it arrive on disk?
**A:** MiniLM, auto-download.
**Decision:** The rerank role defaults to `builtin:local` with `cross-encoder/ms-marco-MiniLM-L-6-v2` (91 MB). The server downloads it on boot when the effective rerank default uses it and the model is not ready.
**Rejected:** `BAAI/bge-reranker-v2-m3` is about 570 MB and slow on a CPU. A manual download leaves the architecture unavailable after a fresh install.

### 🏷️ Second reranking option

**Q:** How does the user choose the kind of reranker?
**A:** Strategy parameter. A later message changed the second option: no LLM reranker, only reranker models and decision models.
**Decision:** Add `reranker: RerankerKind` (`model` | `decision`, default `model`) to `HybridBM25RerankParameters`. `decision` uses a new `DecisionReranker` on the decision role. Remove `LLMListwiseReranker`.
**Rejected:** An LLM reranker costs a chat call per question and is not necessary.

### 🏷️ Silent LLM fallback

**Q:** What happens when no rerank model resolves?
**A:** Remove the fallback.
**Decision:** The rerank role resolves only to a connection with the `RERANK` capability. Without one, `reranker = "model"` is unavailable with a reason. `reranker = "decision"` still runs, because the decision role always resolves.
**Rejected:** A labelled fallback still produces surprise LLM cost.

### 🏷️ Hosted rerank cost

**Q:** Fix the zero cost of LiteLLM and Vercel rerank calls in this change?
**A:** Yes.
**Decision:** `LiteLLMReranker` and `VercelAIGatewayReranker` fill `ModelUsage.cost_usd` from the cost that the provider response reports.
**Rejected:** A separate issue keeps the cost comparison wrong for hosted rerankers.

### 🏷️ Decisions taken by the agent

- **The decision reranker uses the shared decision role.** `AGENTS.md` keeps the decision role in the shared selections only. So every contender with `reranker = "decision"` uses the same decision model, which is also the correctness judge. A per-contender decision model is out of scope.
- **One decision call per rerank.** `DecisionReranker` sends one `DecisionQuestion` per passage in one `DecisionRequest`. The probability of each question is the score of that passage.
- **The `RERANKER` requirement stays guaranteed.** The decision role always resolves, so Hybrid + rerank is always buildable. The builder raises `StrategyUnavailableError` only for `model` without a rerank model.
- **Remove `LLMListwiseReranker` and `LLMListwiseRerankPrompt`.** Nothing else uses them. Keep `passage_prompt_request`: the evidence judge uses it. Keep the enum members for stored data.
- **The evidence judge architecture does not change.** It is a separate architecture that judges evidence with the judge LLM.
- **The latency stage stays `reranking`.** Its chart group stays as it is.
- **Environment overrides still win.** `RERANK_CONNECTION_ID` and `RERANK_MODEL` in `.env` replace the local default.
