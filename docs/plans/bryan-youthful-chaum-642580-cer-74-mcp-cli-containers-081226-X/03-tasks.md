# Implementation Tasks

## Task Breakdown

### [Experiment report API](04-implementation/01-experiment-report-api/spec.md)
- [ ] 1. Add the report DTOs
- [ ] 2. Port the run quality rules
- [ ] 3. Port the verdict
- [ ] 4. Port the tournament
- [ ] 5. Port the quality frontier
- [ ] 6. Build the report
- [ ] **Commit.** `feat(experiments): compute experiment reports on the server` ← after steps 1-6
- [ ] 7. Add the two routes
- [ ] 8. Refuse a wrong pairing
- [ ] 9. Regenerate the wire types
- [ ] **Commit.** `feat(experiments): serve the report and duel endpoints` ← after steps 7-9

### [Web experiment report](04-implementation/02-web-experiment-report/spec.md)
- [ ] 10. Add the report and duel queries
- [ ] 11. Add the type aliases and the contender join
- [ ] 12. Move the per-run rules and labels
- [ ] 13. Switch the panels to the report
- [ ] 14. Switch the duel drawer
- [ ] **Commit.** `refactor(web): read experiment results from the report endpoint` ← after steps 10-14
- [ ] 15. Delete the ported logic and its tests
- [ ] **Commit.** `refactor(web): remove the client-side tournament logic` ← after step 15

### [Agent package](04-implementation/03-agent-package/spec.md)
- [ ] 16. Create the package
- [ ] 17. Add the dependencies
- [ ] 18. Register the package in the tooling
- [ ] **Commit.** `build(agent): add the ragson-agent workspace package` ← after steps 16-18
- [ ] 19. Write `AgentSettings`
- [ ] 20. Write `RagsonApi`
- [ ] 21. Write `UiUrls` and `Inbox`
- [ ] **Commit.** `feat(agent): add the api client, settings and ui urls` ← after steps 19-21

### [MCP tools](04-implementation/04-mcp-tools/spec.md)
- [ ] 22. Write the server shell
- [ ] 23. Map API errors to tool errors
- [ ] 24. Add the status and catalog tools
- [ ] 25. Add the knowledge base tools
- [ ] **Commit.** `feat(mcp): serve status, catalog and knowledge base tools` ← after steps 22-25
- [ ] 26. Add the index tools
- [ ] 27. Add the testset tools
- [ ] **Commit.** `feat(mcp): add index and testset tools` ← after steps 26-27
- [ ] 28. Add `create_experiment`
- [ ] 29. Add `get_experiment`
- [ ] 30. Add the case tools
- [ ] 31. Add `get_duel`, `compare_experiments` and `rescore_experiment`
- [ ] 32. Add `create_parameter_sweep`
- [ ] 33. Add `ask_question`
- [ ] **Commit.** `feat(mcp): add experiment, sweep and query tools` ← after steps 28-33
- [ ] 34. Add the provider tools
- [ ] 35. Add the infrastructure tools
- [ ] **Commit.** `feat(mcp): add provider and infrastructure tools` ← after steps 34-35
- [ ] 36. Add the prompt and the resource
- [ ] **Commit.** `feat(mcp): publish the workflow prompt and status resource` ← after step 36

### [CLI and admin setup](04-implementation/05-cli-and-setup/spec.md)
- [ ] 37. Write the token file
- [ ] 38. Pass the path from composition
- [ ] **Commit.** `feat(auth): write the setup token to a file for the cli` ← after steps 37-38
- [ ] 39. Write the Typer app
- [ ] 40. Write `ragson setup`
- [ ] 41. Write `read_secrets`
- [ ] 42. Write the connection commands
- [ ] 43. Write `ragson mcp-command`
- [ ] **Commit.** `feat(cli): add ragson setup and connection commands` ← after steps 39-43

### [Containers and make](04-implementation/06-containers-and-make/spec.md)
- [ ] 44. Write the server image
- [ ] 45. Write the web image and the Caddyfile
- [ ] 46. Write the agent image and `.dockerignore`
- [ ] **Commit.** `build(docker): add images for the server, the web ui and the agent` ← after steps 44-46
- [ ] 47. Rework the compose services
- [ ] 48. Add the app services
- [ ] 49. Update `.env.example`
- [ ] **Commit.** `build(compose): run the full stack with qdrant as the default store` ← after steps 47-49
- [ ] 50. Write `ensure-env.sh`
- [ ] 51. Extend `dev-check.sh`
- [ ] 52. Add the make targets
- [ ] **Commit.** `build(make): add make up and start the mcp server in make dev` ← after steps 50-52

### Post-Implementation Quality Gate
- [ ] Run a two-subagent quality pass over the recently-applied change:
  - [ ] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [ ] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [ ] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  M1[01 Report API] --> M2[02 Web report]
  M3[03 Agent package] --> M4[04 MCP tools]
  M1 --> M4
  M3 --> M5[05 CLI and setup]
  M4 --> M6[06 Containers and make]
  M5 --> M6
  CER102{{CER-102 merged}} -.rebase.-> M6
```

Modules 01 and 03 have no dependency on each other. They can start at the same time.
