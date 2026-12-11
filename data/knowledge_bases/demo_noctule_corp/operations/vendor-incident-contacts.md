---
type: concept
title: Vendor incident contacts
description: How to reach Halcyon Cloud support, Heron Metrics and the Atlas travel desk when a vendor is part of an incident.
tags: [operations, vendors, incidents]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-29T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Vendor incident contacts

During an incident only the incident commander or the on-call lead opens vendor tickets, so Noctule has
one thread per incident. The security review status of each vendor is in
[approved vendors](approved-vendors.md).

| Vendor | Used for | Contact | P1 response |
|---|---|---|---|
| Halcyon Cloud | Infrastructure in eu-south-1 and eu-west-3 | Support portal, Enterprise tier; phone bridge on request | **15 minutes**, 24/7 |
| Heron Metrics | Error tracking (sub-processor) | status.heronmetrics.example and the support portal | 1 hour, 24/7 |
| Atlas Travel | Employee travel | Travel desk phone line | Immediate for stranded travellers, 24/7 |
| Corvina Health | Employee insurance | Account portal | Next business day |

## Working with Halcyon support

Open the ticket with the account id, the affected region and the incident channel address; the
Enterprise tier assigns a named engineer to P1s. Ask for a provider incident reference in the first
reply. Postmortems need it: the [July 2026 network event](postmortem-2026-07-08-madrid-network-event.md)
showed how much slower the review is without one. The provider's own platform status is mirrored into
[Ember](status-page-ember.md) wording during provider incidents.

## Atlas travel desk

The desk rebooks travellers who are stuck. Cancellation fees are charged to the traveller's cost centre
and disputed through [Wren](../guides/how-to-submit-an-expense.md), not with the desk. The 24/7 line is
for stranded travellers only; routine booking changes in working hours go through Nest.

Contacts are re-checked every January and after any vendor change; corrections go to the Platform lead.
