# Noctule Corp evaluation questions

Answer key for the `demo_noctule_corp` knowledge base in `examples/knowledge_bases/demo_noctule_corp`. Every answer
below is invented and exists only in that bundle, so a model answering without retrieval should get
these wrong or refuse. Use it to compare strategies with `POST /rag/batch`.

The machine-readable copy that `POST /evaluations` runs is
`examples/testsets/demo_noctule_corp.json` (testset `demo_noctule_corp`); keep both in sync when a
question changes. Column `#` is the number in the case id (`noctule-<#>`).

Column "Category" is the category of the case in the testset:

- **Fact lookup**: one fact in one document.
- **Multi-hop**: the answer joins two or more documents.
- **Conflicting or outdated**: a deprecated, unapproved or conflicting document gives a different answer.
- **Numbers and policy limits**: amounts, dates, thresholds and counts.
- **Not in the documents**: the correct answer is the refusal sentence.

Column "Trap" marks questions where a deprecated, unapproved or conflicting document gives a
different answer, or says what else makes the question hard. A correct strategy should prefer the
current, human-reviewed document.

| # | Question | Expected answer | Source document | Category | Trap |
|---|---|---|---|---|---|
| 1 | How many vacation days does a full-time employee get per year at Noctule Corp? | 26 vacation days, plus 2 personal days | policies/paid-time-off-policy.md | Conflicting or outdated | 2024 policy said 22 days |
| 2 | How many unused vacation days can carry over, and by when must they be used? | 5 days, used by 31 March | policies/paid-time-off-policy.md | Numbers and policy limits |  |
| 3 | How long can a Pipistrelle route solve run, and what happens if it runs over? | 8 seconds; the best route so far is returned marked `partial` | products/pipistrelle-route-planner.md | Conflicting or outdated | Team wiki proposes 10 s (unapproved) |
| 4 | How quickly must a SEV-1 incident be acknowledged, and when is an incident commander assigned? | Acknowledged within 10 minutes; IC within 15 minutes | operations/incident-severity-levels.md | Numbers and policy limits |  |
| 5 | What caused the route solver outage on 14 February 2026? | Release 2026.02.10 cut the solver memory limit from 4 GB to 2 GB through a shared configuration template | operations/postmortem-2026-02-14-route-solver-timeouts.md | Fact lookup |  |
| 6 | How long did the 14 February 2026 outage last, and how many customers were affected? | 47 minutes; 12 accounts (3 Enterprise) | operations/postmortem-2026-02-14-route-solver-timeouts.md | Numbers and policy limits |  |
| 7 | What is the Lasiurus sampling interval while the trailer door is open? | Every 5 minutes | products/lasiurus-sensor-gateway.md | Fact lookup | Sampling is 30 s with door closed |
| 8 | Which firmware is the current stable Lasiurus release? | 4.2.1 | products/lasiurus-sensor-gateway.md | Conflicting or outdated | Team wiki mentions 4.2.2 (draft) |
| 9 | What is the first-response target for Gold support? | 2 hours | customers/support-tiers-and-sla.md | Fact lookup |  |
| 10 | A customer on Growth had 99.5% sensor availability last month. What service credit applies? | 20% (four 0.1-point steps below 99.9%) | customers/service-credits-and-cancellation.md | Numbers and policy limits | Requires arithmetic across the formula |
| 11 | How much does the Growth plan cost, and how many vehicles does it include? | €1,140 per month; up to 75 vehicles | customers/product-pricing-plans.md | Numbers and policy limits |  |
| 12 | Which region runs production, and where does disaster recovery replicate to? | eu-south-1 (Madrid); eu-west-3 (Paris) | engineering/engineering-overview.md | Fact lookup |  |
| 13 | What are the recovery point and recovery time objectives? | RPO 15 minutes; RTO 2 hours | operations/disaster-recovery-objectives.md | Numbers and policy limits |  |
| 14 | What replaced the VPN, and when? | Burrow, a zero-trust gateway, from 1 March 2026 | policies/zero-trust-access-burrow.md | Conflicting or outdated | Hollow VPN (deprecated) |
| 15 | What is the nightly hotel cap in Rotterdam? | €190 | policies/travel-policy.md | Numbers and policy limits | Valencia and Lisbon cap is €160 |
| 16 | Who approves a €12,000 purchase, and is a purchase order needed? | Department head and CFO; a purchase order is required | finance/procurement-approval-matrix.md | Numbers and policy limits |  |
| 17 | How many office days per week does a hybrid employee have, and what are the core hours? | 2 office days; core hours 10:00 to 16:00 local time | policies/remote-work-policy.md | Conflicting or outdated | 2023 policy (deprecated) allowed fully remote |
| 18 | How many weeks of fully paid leave does a primary caregiver get? | 20 weeks | policies/parental-leave-policy.md | Numbers and policy limits |  |
| 19 | What is the Night Watch stipend for a primary on-call week? | €350 per week | operations/on-call-night-watch.md | Numbers and policy limits | Team wiki note on payment timing (unverified) |
| 20 | What is Quill, and why did Noctule build it instead of using a hosted broker? | In-house event bus; hosted Kafka would have roughly doubled infrastructure cost (about €4,100 vs €1,900 a month) | engineering/adr-0007-quill-event-bus.md | Fact lookup |  |
| 21 | How long are raw sensor readings kept in Cavern? | 400 days | policies/data-retention-policy.md | Numbers and policy limits |  |
| 22 | A Lasiurus gateway stopped receiving readings in eu-south-1. Who owns it, and what should you do first? | Edge team; check the Beacon dashboard and `nctl gateway status`; do not restart all regions at once | operations/runbook-sensor-gateway-restart.md, products/lasiurus-sensor-gateway.md | Multi-hop | Owner on the product page and the runbook; first steps in the runbook |
| 23 | ¿Cuántos días de vacaciones tiene un empleado de la oficina de Valencia y se descuentan los festivos? | 26 días de vacaciones; los festivos no se descuentan | policies/paid-time-off-policy.md, policies/holidays-valencia-es.md | Multi-hop | Spanish question; joins the leave policy and the Valencia holidays |
| 24 | How long does the standard customer implementation take? | Three weeks from contract signature to go-live | customers/customer-onboarding-playbook.md | Fact lookup |  |
| 25 | What is the mission statement of Noctule Corp? | Keep perishable food safe between farm and shelf by making cold chains measurable and routes efficient | company/mission-and-values.md | Fact lookup |  |
| 26 | What is the policy on sabbatical leave at Noctule Corp? | An unpaid sabbatical of 2 to 4 weeks after 4 years of continuous service, requested with 3 months of notice; once every 24 months | people/sabbatical-policy.md | Numbers and policy limits | An earlier key expected a refusal; the sabbatical policy exists |
| 27 | What is the name of the CFO's dog? | Not covered by the knowledge base; the answer should say so | none | Not in the documents | Refusal test |
| 28 | Which support tier comes with the Growth plan, and what is its first-response target? | Gold support; first response within 2 hours | customers/product-pricing-plans.md, customers/support-tiers-and-sla.md | Multi-hop | Plan in pricing, response target in support tiers |
| 29 | Which event bus receives the Lasiurus gateway readings, and how far back can its events be replayed? | Quill; its replay window is 72 hours | products/lasiurus-sensor-gateway.md, engineering/adr-0007-quill-event-bus.md | Multi-hop | Bus named on the product page, replay window in ADR-0007 |
| 30 | Who was the incident commander of the 14 February 2026 route solver outage, and how often must updates go out at its final severity level? | Lucía Ferrándiz; the incident ended as a SEV-1, so updates every 30 minutes | operations/postmortem-2026-02-14-route-solver-timeouts.md, operations/incident-severity-levels.md | Multi-hop | Declared SEV-2, upgraded to SEV-1; the SEV-1 cadence applies |
| 31 | A Platinum customer reports a SEV-1 outage. How quickly must it be acknowledged, and when is the incident bridge opened? | Acknowledged within 10 minutes; incident bridge opened within 15 minutes | customers/support-tiers-and-sla.md, operations/incident-severity-levels.md | Multi-hop | Bridge time in support tiers, acknowledgement in severity levels |
| 32 | How much does Premium onboarding cost, and how long does the implementation take with it? | €3,500 one-off; two weeks instead of the standard three, with a dedicated implementation engineer | customers/product-pricing-plans.md, customers/customer-onboarding-playbook.md | Multi-hop | Pricing says the engineer is dedicated for 6 weeks; the playbook says two weeks to go-live |
| 33 | How are Lasiurus sensor readings classified, and how long are the raw readings kept? | Restricted, because they can be linked to a vehicle's location; raw readings are kept 400 days in Cavern | products/lasiurus-sensor-gateway.md, policies/data-retention-policy.md | Multi-hop | Classification on the product page, retention in the policy; team wiki debates 300 days |
| 34 | What is the monthly home office allowance? | €45 per month, for employees on a hybrid or remote contract | policies/remote-work-policy.md, people/benefits-overview.md | Conflicting or outdated | 2023 policy (deprecated) said €30 |
| 35 | What is the mileage rate for using a personal car on business in Spain? | €0.26 per kilometre | policies/expense-reimbursement-policy.md | Conflicting or outdated | 2022 expense policy (deprecated) said €0.19 |
| 36 | For how many days a year can an employee work from another EU country, and is approval needed? | Up to 30 days per calendar year, with the manager's approval recorded in Nest | policies/remote-work-policy.md | Conflicting or outdated | 2023 policy (deprecated) allowed 60 days without approval |
| 37 | How many parking spaces does the Rotterdam office have for employees? | Not covered by the knowledge base; the answer should say so | none | Not in the documents | Refusal test |
| 38 | How much does Noctule Corp contribute to the employee pension plan? | Not covered by the knowledge base; the answer should say so | none | Not in the documents | Refusal test |
| 39 | How much life insurance cover does Noctule Corp provide to employees? | Not covered by the knowledge base; the answer should say so | none | Not in the documents | Refusal test |
| 40 | Which Kubernetes version does the Noctule production cluster run? | Not covered by the knowledge base; the answer should say so | none | Not in the documents | Refusal test |
