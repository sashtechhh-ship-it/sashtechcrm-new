# Required authenticator sign-in

1. In Supabase Authentication MFA settings enable TOTP enrollment and verification.
2. Run supabase/migrations/20261022_required_mfa_manager.sql after earlier migrations in Supabase SQL Editor. This blocks existing password-only sessions until verification; schedule the rollout with users.
3. Deploy the updated app. No Google OAuth credentials or Gmail-specific setup is required.
4. Admin creates Client or Manager with assigned websites in Client Access. Both roles read assigned sites; only Admin manages CRM configuration and client access.
5. First login: email/password -> authenticator QR -> six-digit code -> dashboard. Subsequent password logins: authenticator code -> dashboard. Verified sessions remain signed in until sign-out/expiry.
6. Test with an admin and a fresh client/manager, incorrect codes, reload during enrollment, sign-out/sign-in, direct dashboard navigation and password-only API/database requests. These requests must not expose CRM data before MFA.

## Lost authenticator
An administrator must verify the person's identity out of band before deleting their MFA factors through Supabase Auth user management or the Admin MFA API. Password resets do not bypass MFA. Next sign-in enrolls a new authenticator. Do not delete the account or share QR/secret keys. Maintain a second trusted project administrator for recovery.

Supabase documentation: https://supabase.com/docs/guides/auth/auth-mfa/totp
