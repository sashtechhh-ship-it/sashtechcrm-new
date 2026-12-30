# Security rollout

These changes close unauthenticated client creation/password resets, lock legacy LeadConnector data behind verified administrator sessions, disable the legacy token-disclosure endpoint, restrict analytics to assigned properties, and mask site API keys for clients.

## Required before production verification

1. Apply supabase/migrations/20261009_security_hardening.sql after existing migrations. Deploy matching code immediately afterwards. The SQL preserves data, replaces policies, adds a safe site_dashboard read view, and a service-only persistent rate limiter.
2. Rate-limited APIs fail closed with 503 until this migration exists. Dashboard reads require the new view.
3. In Supabase Auth disable public signups if accounts are only admin-created. Enable email confirmation, minimum password length 12, leaked-password protection where available, login rate limits and CAPTCHA. Restrict Auth redirect URLs to production and explicitly required local URLs.
4. Enable MFA for administrator logins, and protect Supabase, GitHub, Vercel, Google and WordPress admin accounts with MFA. This code does not enforce Supabase AAL2; enrolled MFA alone does not enforce it.
5. Rotate secrets previously exposed in screenshots/chat or older builds: CRM site API keys (update website connectors), LeadConnector tokens and any previously committed GA4 service-account private key. If NEXT_PUBLIC_LEADCONNECTOR_API_KEY was ever deployed, rotate it and rename the server env to LEADCONNECTOR_API_KEY. Rotation cannot be inferred from deleting source code.
6. Do NOT rotate SMTP_ENCRYPTION_KEY without re-encrypting existing SMTP/Webflow/Google records; that would break decryption.
7. Configure Vercel WAF/rate limits for public booking and webhook endpoints. The application limiter is per site/user, not a replacement for network DDoS controls. Public booking forms remain anonymous by design.
8. Install the updated WordPress plugin on connected sites. It rejects non-HTTPS/private endpoints, disables redirects, validates API keys and checks response status.
9. Review npm audit after dependency changes; retain routine supported-framework updates. The Next 15 upgrade and dependency patches address audited vulnerabilities from the original 13.5.1 installation, but does not constitute a permanent security guarantee.

## Verify in production (no real data deletion needed)

- No Authorization: admin create/reset, analytics, and LeadConnector endpoints must return 401.
- Valid client token: admin endpoints and raw sites table must deny access.
- Assigned client: site_dashboard exposes only assigned sites with an empty API key; leads/traffic from another site must be inaccessible.
- Client role/assignment changes must fail. Only admins manage assignments and booking pages.
- Anonymous access to profiles, sites, leads, traffic, SMTP, Webflow secrets, Google tokens and rate-limit tables must fail.
- Booking iframe loads normally on another website; dashboard cannot be framed.
- Modified/expired Webflow signatures fail; valid submissions still arrive.
- Run node scripts/security-check.cjs, npm run typecheck, npm run build.
- Run database verification in supabase/tests/security_verification.sql in SQL Editor after the migration.

Local tests use mocked authorization/database responses. A local production build does not verify deployed database policies, credential rotation, provider settings or existing incident history. No live penetration test was performed.

If any of the previously unauthenticated endpoints were live with configured secrets, review provider access logs and account/assignment history for unexpected changes.

## Dependency scan limits

Some high-severity development-tool findings remain in the Tailwind 3 / ESLint glob chain (braces pattern recursion). These are not fixed by pinning the same libraries; resolving them requires replacing the affected tooling or migrating to Tailwind 4 / newer lint tooling. Do not treat a clean production dependency scan as a clean full-toolchain scan. Build only trusted repository content in CI.