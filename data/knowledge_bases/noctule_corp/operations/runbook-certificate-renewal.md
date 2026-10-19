---
type: guide
title: Runbook — certificate renewal
description: TLS certificate renewal rules for Halcyon-managed and self-managed certificates, and what to do when a renewal fails.
tags: [operations, runbook, tls, security]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-21T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — certificate renewal

TLS certificates are renewed **60 days** before expiry. Alerts fire at 60, 30 and 14 days. A
certificate with fewer than 14 days left is a SEV-3, and fewer than 3 days is a SEV-2, because
customer integrations reject connections before our own monitoring does.

## Halcyon-managed certificates

Certificates for customer-facing endpoints (`api.noctule.example`, `status.noctule.example`) are issued
and rotated by Halcyon Cloud. Renewal is automatic; the duty is to confirm the rotation succeeded:

1. `nctl cert status --endpoint <host>` prints the current not-after date.
2. If a rotation is stuck, raise a P2 with Halcyon support (see
   [vendor incident contacts](vendor-incident-contacts.md)) while the certificate still has more than
   30 days left.

## Self-managed certificates

Mutual-TLS certificates for the gateway fleet and the Ledgerbat webhook signer are issued by the
internal CA and renewed by hand:

1. Request the new certificate through the pipeline described in
   [secrets management](../engineering/secrets-management.md).
2. Deploy with `nctl deploy cert --service <service> --bundle <file>`, rolling at 5% canary.
3. Verify the old certificate is no longer served, then revoke it. Never delete a certificate from KMS
   before its replacement is live in both regions.

## After a failed renewal

If a certificate expires anyway, stop sending the endpoint to the load balancer rather than letting
customers see TLS errors, and declare an incident using the
[severity levels](incident-severity-levels.md). Every failed renewal gets a postmortem under the
[postmortem process](postmortem-process.md).
