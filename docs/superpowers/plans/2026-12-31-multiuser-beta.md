# Multi-user beta implementation plan

Goal: Render-hosted invitation beta, independent Supabase accounts and private libraries.
Architecture: same-origin Node frontend/API; request-scoped Auth clients; server-side verified user ID on every data operation. Database-backed jobs and quotas. No payment, no unrestricted signup, no automatic migration of local personal data.

The user approved Render + Supabase and multi-user isolation. Latest correction: username/email + password login; email codes only for registration and recovery. Supabase Auth sends through the existing careerpilot@163.com SMTP account with LoreNest branding. SMTP settings/templates are prepared and locally tested, not yet applied remotely. Do not implement the superseded passwordless-login tests as the desired UI.

Remaining implementation choices: comma-separated APP_ALLOWED_EMAILS (deny when missing), unique server-owned username mapping, 50 AI attempts/user/day and 500/site/day, one polling process per deployment with database leases for recovery. Access cookies expire with Supabase JWT; reauthentication uses password, no browser token persistence. Public email delivery requires custom SMTP configured in Supabase (Render Free blocks SMTP).

- [ ] Add failing tests for second account login, uninvited/unconfirmed denial, owned retrieval and same-ID cross-account isolation.
- [ ] Implement invitation auth, OTP request/verify, per-email/global auth throttles and session identity.
- [ ] Enforce global AI cap, direct database write restriction, retry consent and background polling independent of page visits.
- [ ] Add generic HTTP adapter, Render blueprint, Docker deployment and clean static build.
- [ ] Update account-aware browser session/draft handling, OTP login UI and accurate beta copy.
- [ ] Run typecheck, build, complete tests and independent review. Document actual cloud blockers.

Acceptance: two users may save the same URL/ID but cannot read/update/delete/cancel/analyze the other's data; expired sessions cannot submit stale browser content after account switch; API never sends secret keys to browser; background jobs survive process restart via leases; model requests stop at daily limits.

External validation still required: Supabase service key, SQL applied, SMTP/template configured, invited test emails, Render account/site URL, real two-account and AI smoke tests. No deployment or paid resource creation inferred from local success.
