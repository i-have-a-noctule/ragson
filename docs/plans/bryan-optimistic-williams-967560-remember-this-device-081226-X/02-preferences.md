# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Solo crítico
- **Detail Level**: Pseudocode

## 💬 Q&A and Rationale

### 🏷️ Approach
**Q:** Which approach from the tri-approach report?
**A:** Approach 1, the "Remember this device" checkbox (Gitea pattern).
**Decision:** Keep the stateless JWT model and `session_version`. Add one claim and one setting.
**Rejected:** A duration select and stored devices add more than one local admin needs.

### 🏷️ Short session
**Q:** If the user does not select the checkbox, how long does the short token last?
**A:** 24 hours.
**Decision:** Add the setting `session_unremembered_hours`, default 24, range 1 to 168. The token never renews, so the limit counts from sign-in.
**Rejected:** 8 and 12 hours can end a long experiment session.

### 🏷️ Checkbox start state
**Q:** What is the start state of the checkbox?
**A:** Selected.
**Decision:** A user who does not look at the box keeps today's behaviour.
**Rejected:** Not selected changes the behaviour for every user after the upgrade.

### 🏷️ Setup screen
**Q:** Does `/setup` also get the checkbox?
**A:** Yes, the same checkbox.
**Decision:** Setup also signs in, so `SetupBody` gets `remember_device` too.
**Rejected:** A setup that always remembers gives two rules for one action.

### 🏷️ Old tokens
**Q:** How does the server read a token without the new claim?
**A:** As remembered.
**Decision:** `SessionTokenPayload.rem` defaults to `true`. `rem` is not in `REQUIRED_CLAIMS`.
**Rejected:** Rejecting old tokens signs out every user once for no security gain.

### 🏷️ Decisions taken by the agent
- **Where the choice lives.** `AdminCredentials` gets `remember_device`. The `set_up` and `sign_in` signatures stay the same.
- **Password change.** The new token keeps the mode of the current session. The router passes `session.remember_device`.
- **Renewal.** Only a remembered session renews. `needs_renewal` is `remember_device and age >= 24h`.
- **Label days.** The server reports `remember_device_days` in `AuthSessionResponse`. The form does not hard-code 7.
- **Control.** The checkbox is the existing `shared/ui/OptionCheckbox`. It is a control, so its frame is earned.
