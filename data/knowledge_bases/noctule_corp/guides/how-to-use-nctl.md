---
type: guide
title: How to use nctl
description: Engineer-oriented guide to the nctl command-line tool, covering login, status, logs, deploys, flags and incident declaration.
tags: [guide, engineering, tools]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-22T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# How to use nctl

`nctl` is the internal command-line tool for engineering and operations tasks. Engineers get it with the
monorepo bootstrap; see [local development setup](../engineering/local-development-setup.md).

1. Run `nctl login`. It opens the Roost sign-in with MFA and stores a token valid for **12 hours**. The
   identity service is described in [Roost identity service](../engineering/roost-identity-service.md).
2. The tool is **read-only by default**. Status and log commands work for everyone; anything that changes
   a service needs a scope granted by the service owner.
3. Check a service with `nctl status --service <name>`: it prints the deployed version, the replica count
   and any open incidents for services in the [service catalog](../engineering/service-catalog.md).
4. Read logs with `nctl logs --service <name> --since 2h`. Logs are structured JSON and are kept hot for
   **30 days**. Filter with `--grep <pattern>`, not with `jq`.
5. Deploy with `nctl deploy --service <name> --env staging`. Production deploys go through the release
   train: the canary takes **5%** of traffic and moves to 100% after **60 minutes** if the SLOs hold. A
   burned SLO rolls the deploy back automatically. See
   [deployment tooling](../engineering/deployment-tooling.md).
6. Manage flags with `nctl flags list --team <team>` and `nctl flags set <flag> --on`. Flag names follow
   `team.feature.intent` and expire after **90 days**; the conventions are in
   [feature flags](../engineering/feature-flags-lantern.md).
7. Declare an incident with `nctl incident declare --severity <1-4>`. This opens the bridge and the
   incident document, as described in the
   [incident response process](../operations/incident-response-process.md).

`nctl --help` documents every command. nctl never asks for your password; anything that does is
phishing, reported as described in [how to report a phishing email](how-to-report-a-phishing-email.md).
