# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Naming

**Q:** Which names do you want for the three presets?
**A:** Quick / Balanced / Extensive.
**Decision:** The enum is `TestsetDepth` with the values `quick`, `balanced`, `extensive`. The UI field label is "Depth".
**Rejected:** "Light" and "Focused" say less about time and cost.

### 🏗️ Architecture

**Q:** Where must the preset live?
**A:** Server field.
**Decision:** `TestsetGenerationRequest.depth` replaces `case_count`. The server maps the depth to a `DepthProfile` in `agents/testset_generation/depth.py`.
**Rejected:** A frontend-only mapping cannot change the scenarios or the personas.

**Q:** The request has `case_count`. What happens to it with presets only?
**A:** Remove it.
**Decision:** The request takes `depth` with the default `balanced`. The job `TestsetGeneration` keeps `case_count` as the derived target, because the progress view reads it.
**Rejected:** A hidden override adds a code path that no client uses.

**Q:** Must the Generate screen still accept a custom case count?
**A:** Presets only.
**Decision:** No Custom choice and no number field.
**Rejected:** A fourth choice makes the simple choice less simple.

### 🎯 Preset content

**Q:** What must a preset change, apart from the number of cases?
**A:** Scenario breadth, and persona and style variety.
**Decision:** Each depth has a set of allowed query types and a list of personas and styles. Agent effort (top-up rounds, request limit) stays a server setting.
**Rejected:** Agent effort per depth adds cost knobs that the user did not ask for.

**Q:** Which case counts must the presets use?
**A:** 10 / 30 / 80.
**Decision:** Quick 10, Balanced 30, Extensive 80.
**Rejected:** 15 / 30 / 60 keeps today's sizes; scaling by knowledge base makes the count hard to predict.

**Q:** Which query types must each preset use?
**A:** Grow by preset.
**Decision:** Quick: `single_hop_fact`, `exact_term`, `paraphrase`, `unanswerable`. Balanced adds `multi_hop`, `comparative`, `abstract`. Extensive adds `trust_trap`. The knowledge base can still remove a type that it cannot support.
**Rejected:** The same types in every preset make Quick and Extensive differ only in count.

**Q:** How must the persona and style variety grow by preset?
**A:** Persona list per preset.
**Decision:** Quick: one persona ("everyday user") and one style ("search-like"). Balanced: new hire, manager, expert; search-like and conversational (today's prompt). Extensive: adds auditor, customer and non-native speaker; adds terse, with a typo, and with background context.
**Rejected:** A free prompt sentence lets the model choose, so the result is less predictable.

### ⚙️ Limits

**Q:** Extensive asks for 80 cases, but the cap is 60. How must the cap change?
**A:** Raise the default to 80.
**Decision:** `testset_generation_max_cases` default becomes 80. A lower value in `.env` still refuses Extensive with a 422 that names the depth.
**Rejected:** A silent clamp hides the reason for a smaller testset.

### 🖥️ UI

**Q:** How must the Generate screen show the three presets?
**A:** Option cards.
**Decision:** The same `.options` markup as the method cards on New testset: a title and one meta line per depth. Balanced is selected by default.
**Rejected:** The segmented control has no room to explain cost and scenarios.

**Q:** Must a generated testset record its preset?
**A:** Yes, store depth.
**Decision:** `TestsetGenerationSummary.depth: TestsetDepth | None = None`. The "How it was made" block shows "Depth: Balanced" when the value exists.
**Rejected:** Without it, two testsets of the same size look the same.

### 🤖 Agent decisions (no question asked)

- **Enum location.** `TestsetDepth` lives in `infrastructure/app_database/schemas.py` beside `QueryType`. The application, the agents and the stored summary all read it, and infrastructure is the lowest of these layers.
- **Profile location.** `DEPTH_PROFILES` lives in the agents layer, because it drives the prompts and the quotas. The application imports it to derive `case_count` (application → agents is allowed).
- **Frontend copy.** The meta lines on the cards mirror the server counts. A comment names the server constant.
- **Screen level.** The Generate screen stays a level 2 screen. The depth cards are controls (earned container role 2). No new button.
