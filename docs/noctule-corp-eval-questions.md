# Noctule Corp evaluation questions

Answer key for the `noctule_corp` knowledge base in `knowledge_bases/noctule_corp`. Every answer
below is invented and exists only in that bundle, so a model answering without retrieval should get
these wrong or refuse. Use it to compare strategies with `POST /rag/batch`.

The machine-readable copy that `POST /evaluations` runs is
`evaluation_testsets/noctule_corp.json`; keep both in sync when a question changes.

Column "Trap" marks questions where a deprecated, unapproved or conflicting document gives a
different answer. A correct strategy should prefer the current, human-reviewed document.

| # | Question | Expected answer | Source document | Trap |
|---|---|---|---|---|
| 1 | How many vacation days does a full-time employee get per year at Noctule Corp? | 26 vacation days, plus 2 personal days | policies/paid-time-off-policy.md | 2024 policy said 22 days |
| 2 | How many unused vacation days can carry over, and by when must they be used? | 5 days, used by 31 March | policies/paid-time-off-policy.md | |
| 3 | How long can a Pipistrelle route solve run, and what happens if it runs over? | 8 seconds; the best route so far is returned marked `partial` | products/pipistrelle-route-planner.md | Team wiki proposes 10 s (unapproved) |
| 4 | How quickly must a SEV-1 incident be acknowledged, and when is an incident commander assigned? | Acknowledged within 10 minutes; IC within 15 minutes | operations/incident-severity-levels.md | |
| 5 | What caused the route solver outage on 14 February 2026? | Release 2026.02.10 cut the solver memory limit from 4 GB to 2 GB through a shared configuration template | operations/postmortem-2026-02-14-route-solver-timeouts.md | |
| 6 | How long did the 14 February 2026 outage last, and how many customers were affected? | 47 minutes; 12 accounts (3 Enterprise) | operations/postmortem-2026-02-14-route-solver-timeouts.md | |
| 7 | What is the Lasiurus sampling interval while the trailer door is open? | Every 5 minutes | products/lasiurus-sensor-gateway.md | Sampling is 30 s with door closed |
| 8 | Which firmware is the current stable Lasiurus release? | 4.2.1 | products/lasiurus-sensor-gateway.md | Team wiki mentions 4.2.2 (draft) |
| 9 | What is the first-response target for Gold support? | 2 hours | customers/support-tiers-and-sla.md | |
| 10 | A customer on Growth had 99.5% sensor availability last month. What service credit applies? | 20% (four 0.1-point steps below 99.9%) | customers/service-credits-and-cancellation.md | Requires arithmetic across the formula |
| 11 | How much does the Growth plan cost, and how many vehicles does it include? | €1,140 per month; up to 75 vehicles | customers/product-pricing-plans.md | |
| 12 | Which region runs production, and where does disaster recovery replicate to? | eu-south-1 (Madrid); eu-west-3 (Paris) | engineering/engineering-overview.md | |
| 13 | What are the recovery point and recovery time objectives? | RPO 15 minutes; RTO 2 hours | operations/disaster-recovery-objectives.md | |
| 14 | What replaced the VPN, and when? | Burrow, a zero-trust gateway, from 1 March 2026 | policies/zero-trust-access-burrow.md | Hollow VPN (deprecated) |
| 15 | What is the nightly hotel cap in Rotterdam? | €190 | policies/travel-policy.md | Valencia and Lisbon cap is €160 |
| 16 | Who approves a €12,000 purchase, and is a purchase order needed? | Department head and CFO; a purchase order is required | finance/procurement-approval-matrix.md | |
| 17 | How many office days per week does a hybrid employee have, and what are the core hours? | 2 office days; core hours 10:00 to 16:00 local time | policies/remote-work-policy.md | 2023 policy (deprecated) allowed fully remote |
| 18 | How many weeks of fully paid leave does a primary caregiver get? | 20 weeks | policies/parental-leave-policy.md | |
| 19 | What is the Night Watch stipend for a primary on-call week? | €350 per week | operations/on-call-night-watch.md | Team wiki note on payment timing (unverified) |
| 20 | What is Quill, and why did Noctule build it instead of using a hosted broker? | In-house event bus; hosted Kafka would have roughly doubled infrastructure cost (about €4,100 vs €1,900 a month) | engineering/adr-0007-quill-event-bus.md | |
| 21 | How long are raw sensor readings kept in Cavern? | 400 days | policies/data-retention-policy.md | |
| 22 | A Lasiurus gateway stopped receiving readings in eu-south-1. Who owns it, and what should you do first? | Edge team; check the Beacon dashboard and `nctl gateway status`; do not restart all regions at once | operations/runbook-sensor-gateway-restart.md | Multi-document answer |
| 23 | ¿Cuántos días de vacaciones tiene un empleado de la oficina de Valencia y se descuentan los festivos? | 26 días de vacaciones; los festivos no se descuentan | policies/paid-time-off-policy.md, policies/holidays-valencia-es.md | Spanish question |
| 24 | How long does the standard customer implementation take? | Three weeks from contract signature to go-live | customers/customer-onboarding-playbook.md | |
| 25 | What is the mission statement of Noctule Corp? | Keep perishable food safe between farm and shelf by making cold chains measurable and routes efficient | company/mission-and-values.md | |
| 26 | What is the policy on sabbatical leave at Noctule Corp? | Not covered by the knowledge base; the answer should say so | none | Refusal test |
| 27 | What is the name of the CFO's dog? | Not covered by the knowledge base; the answer should say so | none | Refusal test |
