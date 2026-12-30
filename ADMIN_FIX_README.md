# Admin access fix
1. Supabase SQL Editor: run `supabase/migrations/20261008_admin_access.sql` once.
2. Verify: `SELECT email, role FROM public.profiles;` — traheel05@gmail.com should be admin.
3. Sign out of the CRM, then sign in as traheel05@gmail.com. Admin controls are driven by `profiles.role`.
4. Open Dashboard > Sites > Add Site, or Clients & Access.
5. Keep `SUPABASE_SERVICE_ROLE_KEY` only in server environment variables. Never prefix it with NEXT_PUBLIC_.

Security note: The legacy `/api/admin/users` and `/api/admin/users/password` routes in the supplied application need authenticated server-side admin authorization before any public deployment. A dashboard-only role check does not protect those routes. Do not expose this build publicly until those endpoints are secured.
