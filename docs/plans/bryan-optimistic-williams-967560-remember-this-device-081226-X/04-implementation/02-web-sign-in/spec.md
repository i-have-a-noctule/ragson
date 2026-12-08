# Web sign-in

| | |
|---|---|
| **What changes** | The sign-in and setup forms show a "Remember this device for N days" checkbox that starts selected. |
| **Who notices** | The admin on `/sign-in` and on `/setup`. |
| **Files** | 0 new · 4 edited · 0 deleted |
| **Depends on** | [Server session](../01-server-session/spec.md) |

## Today → Proposed

**Today.** The forms send the username and the password only. Every sign-in is remembered for 7 days.

**Proposed.** The forms also send `remember_device`. The label reads the number of days from `GET /auth/session`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+3 −0` | Regenerate with `pnpm generate:api`. Never edit by hand. |
| `apps/web-frontend-ui/src/features/auth/api/auth-mutations.ts` | `EDIT` | `~+6 −5` | The signed-out session keeps `remember_device_days` from the cache. |
| `apps/web-frontend-ui/src/features/auth/ui/SignInPage.tsx` | `EDIT` | `+11 −0` | Add the checkbox state, the control and the body field. |
| `apps/web-frontend-ui/src/features/auth/ui/SetupPage.tsx` | `EDIT` | `~+14 −0` | The same checkbox above the submit button. |

## What the user sees

```text
BEFORE                              AFTER
┌──────────────────────────┐        ┌──────────────────────────┐
│ Username  [            ] │        │ Username  [            ] │
│ Password  [          👁] │        │ Password  [          👁] │
│                          │        │ [✓] Remember this device │
│                          │        │     for 7 days           │
│ [→ Sign in             ] │        │ [→ Sign in             ] │
└──────────────────────────┘        └──────────────────────────┘
Every sign-in lasts 7 days          Clear the box for a 24-hour session
```

## Steps

### Unit 2 — `feat(web): add the remember this device checkbox to sign-in and setup`

- [x] **7. Regenerate the API types.** Run `pnpm generate:api` from the repo root after Unit 1.
    - *Done when* `SignInBody`, `SetupBody` and `AuthSessionResponse` in `schema.gen.ts` show the new fields.
- [x] **8. Keep the days on sign-out.** Change `useSignOut` to update the cached session with `signed_in: false` and `username: null`, and keep `remember_device_days`.
    - *Done when* `pnpm tsc` passes and `SIGNED_OUT_SESSION` no longer needs a number.
- [x] **9. Add the checkbox to sign-in.** Hold `rememberDevice` in `useState(true)`. Render `OptionCheckbox` between the password field and the submit button. Send `remember_device: rememberDevice`.
    - *Done when* clearing the box and signing in sets a cookie without `Max-Age` in the browser.
- [x] **10. Add the checkbox to setup.** Repeat step 9 in `SetupPage` with its own field id.
    - *Done when* setup sends `remember_device` and the label shows the days.

> [!WARNING]
> Read the days with `useQuery(authQueries.session())`. Hide the "for N days" part while the query loads. Never show a number the API did not report.

> [!NOTE]
> The gate screens are outside the three navigation levels. The checkbox is a control, so its frame is earned (`DESIGN.md` section 4). It adds no button.

## Changes

### `apps/web-frontend-ui/src/features/auth/ui/SignInPage.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/auth/ui/SignInPage.tsx
+++ b/apps/web-frontend-ui/src/features/auth/ui/SignInPage.tsx
@@ -1,4 +1,6 @@
+import { useQuery } from "@tanstack/react-query";
 import { LogIn, UserRound } from "lucide-react";
 import { type SyntheticEvent, useState } from "react";
 
+import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
 import { Button } from "@/shared/ui/button";
@@ -22,3 +24,6 @@ export function SignInPage
 	const signIn = useSignIn();
 	const [failure, setFailure] = useState<AuthFailure | null>(null);
+	const [rememberDevice, setRememberDevice] = useState(true);
+	const rememberDays = useQuery(authQueries.session()).data?.remember_device_days;
 
@@ -31,4 +36,5 @@ async function submit
 				username: formText(form, FIELD.username),
 				password: formText(form, FIELD.password),
+				remember_device: rememberDevice,
 			});
@@ -66,2 +72,8 @@ export function SignInPage
 					autoComplete="current-password"
 				/>
+				<OptionCheckbox
+					id="sign-in-remember-device"
+					title={rememberDays ? `Remember this device for ${rememberDays} days` : "Remember this device"}
+					checked={rememberDevice}
+					onCheckedChange={setRememberDevice}
+				/>
 				<Button
```

> [!DECISION]
> Hold the checkbox in `useState`. The form reads its other fields through `FormData`, but `OptionCheckbox` is a controlled component.

## Contracts

The web module consumes the contract in [Server session › Contracts](../01-server-session/spec.md#contracts).
