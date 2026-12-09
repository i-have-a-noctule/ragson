# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Solo crítico
- **Detail Level**: Pseudocode

## 💬 Q&A and Rationale

### 🏷️ Weight shape
**Q:** How should the user set the weight of the semantic list and the lexical list?
**A:** Two independent weights, each with a slider in the frontend.
**Decision:** Add `semantic_fusion_weight` and `lexical_fusion_weight`, float, 0 to 10, default 1. The UI draws each one as a `NumberSetting` / `CompactNumberSetting` slider from the catalog.
**Rejected:** One semantic weight from 0 to 1, because the user wants two separate sliders.

### 🏷️ Fusion methods
**Q:** Which fusion methods must honor the weights?
**A:** Both methods.
**Decision:** Weighted reciprocal rank fusion and weighted relative score fusion. The weights work with any fusion method that the contender picks.
**Rejected:** Reciprocal rank only, because the weight would silently do nothing with relative score.

### 🏷️ Agentic strategy
**Q:** Must the weights reach the search tool of the agentic strategy?
**A:** No, keep the defaults.
**Decision:** Scope is `hybrid_bm25`, `hybrid_bm25_rerank` and `evidence_judge`. The agentic search tool keeps 1 and 1, as it keeps every other fusion default.
**Rejected:** Adding the weights to `AgenticParameters`, because agentic has no Rank fusion stage.

## 🤖 Agent decisions (non-critical)

| Topic | Decision | Reason |
|---|---|---|
| Names | `semantic_fusion_weight`, `lexical_fusion_weight` | `lexical_*_weight` already names the BM25 column weights. The `fusion` part keeps the two families apart. |
| Titles | "Semantic weight", "Lexical weight" | Short slider labels in the contender row. |
| Bounds | `ge=0`, `le=10`, recommended range `"0.5-2"` | Matches the bounds of the lexical column weights. Same UI step (0.05). |
| Both zero | A `model_validator` refuses it | The fusion has no meaning without weight. |
| Weights in the SDK | Optional tuple on `FusionRequest`, aligned to `ranked_lists` | The fusers stay generic. `None` means equal weights, so `multi_query` does not change. |
| Trace | `RankedList.weight` and a `weights` map in the `fuse.*` step | The cause of a ranking must show without manual work. |
| Stage | New `HYBRID_FUSION` stage in `pipeline.py` | `multi_query` keeps the plain `FUSION` stage. |
| Explainer animation | No change | It shows the default 1/1, which stays correct. |
