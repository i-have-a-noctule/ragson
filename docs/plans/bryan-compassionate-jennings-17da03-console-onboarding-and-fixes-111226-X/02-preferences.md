# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Startup logo

**Q:** How does the server get the art?
**A:** Static art.
**Decision:** Generate the `ragson` letters once with a figlet web tool, draw the bowler hat by hand, and keep both as a string constant. No new dependency.
**Rejected:** pyfiglet adds a dependency and cannot draw the hat.

**Q:** Where must the logo print?
**A:** Server lifespan, `make dev` / `make up`, and the MCP server start.
**Decision:** All three places print it.
**Rejected:** None.

**Q:** In `make dev` all three print to one terminal. What happens?
**A:** Makefile only in dev.
**Decision:** `make dev` prints the logo once and sets `RAGSON_STARTUP_BANNER=false` for the server and the MCP. A direct or Docker start prints from the process.
**Rejected:** Three logos plus one per hot reload is noise.

### 🏷️ Onboarding

**Q:** Where does the checklist show?
**A:** Sidebar block.
**Decision:** A "Get started" block in the section rail, like "Running now". It is visible on every screen.
**Rejected:** A panel on Experiments shows only on one screen.

**Q:** An experiment needs a test set. Add a step?
**A:** Add the test set step.
**Decision:** Six steps: providers, agent, knowledge base, index, test set, experiment.
**Rejected:** Five steps hide a required prerequisite.

**Q:** Where is the dismiss choice saved?
**A:** Browser.
**Decision:** A `storedValue` flag in localStorage (`rag-arena.onboarding-hidden.v1`).
**Rejected:** A server setting needs a new router and a new feature folder for one flag.

**Q:** When is "Configure your AI providers" done?
**A:** LLM and embedding usable.
**Decision:** The `llm` and `embedding` role defaults have the source `user` or `environment`, and their connections have the state `ok`.
**Rejected:** "Any user connection" is true for a connection that no role uses.

### 🏷️ Temperature

**Q:** Which steps get a temperature?
**A:** Answer generation, agentic turns, query enrichment, evidence judge.
**Decision:** Four strategy parameters: `answer_temperature`, `agent_turn_temperature`, `enrichment_temperature`, `judge_temperature`.
**Rejected:** None.

**Q:** Where does the user change it?
**A:** Both.
**Decision:** The Models screen saves four default temperatures in `app_settings`. Each contender can override each value in its pipeline. The server fills every value that the request does not set with the saved default.
**Rejected:** None.

**Q:** What are the defaults?
**A:** 0.1 for the answer, 0.3 for enrichment.
**Decision:** Answer 0.1, agent turn 0.1, evidence judge 0.1, enrichment 0.3.
**Rejected:** 0 removes all variety from expansion and hypothetical answers.

**Q:** Some models refuse a temperature other than 1. What happens?
**A:** Omit and record.
**Decision:** The server reads the LiteLLM catalog per model. It sends no temperature to a model that refuses it, and the contender records this, so Setup shows "Model default".
**Rejected:** A refusal blocks valid models; `drop_params` makes Setup show a value that the model did not use.

### 🏷️ CER-108 GLM pricing

**Q:** How do GLM calls get a price?
**A:** Both.
**Decision:** Add a native `zai` provider type (LiteLLM `zai`, catalog prices). Add an optional "Model prices" field to the OpenAI-compatible and Anthropic-compatible types.
**Rejected:** One of the two leaves a gap: the Z.ai coding plan uses the Anthropic endpoint.

### 🏷️ CER-109 Cold start

**Q:** Which fixes go in?
**A:** Warm imports at boot, and parallel readiness checks.
**Decision:** A daemon thread builds the hallucination detector and imports the sentence-transformers integration after startup. The router checks all required indexes at the same time.
**Rejected (by the user):** The awaited list refetch and the cache of store versions stay as they are.

### 🏷️ CER-107 Markdown

**Q:** How does the console render markdown?
**A:** react-markdown and remark-gfm.
**Decision:** A shared `Markdown` component with GitHub markdown and no raw HTML. Citations stay chips through a link renderer.
**Rejected:** The hand-written parser cannot render tables, headings or nested lists.

**Q:** Which screens render markdown?
**A:** Compare drawer passages, testset case cells, knowledge base file summaries, testset plan text.
**Decision:** These four, plus the Compare drawer answers and expected answers.
**Rejected:** None.

### 🏷️ Git

**Q:** How do the six changes ship?
**A:** One branch, one PR.
**Decision:** All units of work are commits on `bryan/compassionate-jennings-17da03`.
**Rejected:** Six branches add six reviews for one release.

### 🏷️ Decisions taken by the agent

- **Logo text.** The art reads `ragson` in lowercase, because the brand wordmark is lowercase.
- **Logo colour.** Signal Violet (`#b6abff`) as a truecolor escape, only when stderr is a TTY and `NO_COLOR` is not set.
- **Step order.** The current step is the first step that is not done. The user can open any step.
- **Built-in data.** Built-in knowledge bases and seeded test sets do not count as done, because the user did not create them.
- **Old experiments.** A new field `Contender.temperatures` records the applied values. Stored contenders without it show "Not recorded".
- **Prices format.** One line per model: `model-id: input / output`, in USD per million tokens.
- **Cost of compatible calls.** Ragson computes the cost from the tokens and the connection prices. It does not call `litellm.register_model`, because that changes the price of the model for the whole process.
