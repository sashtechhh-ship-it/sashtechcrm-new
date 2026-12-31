# Sash Technologies CRM — setup

## Branding
- Brand colors: violet `#7954f7` and deep navy `#050816`, based on Sash Technologies's website.
- Logo: `public/images/sash-tech-logo.webp`, used on the sign-in page and dashboard navigation.
- Light mode is the default. The theme switch remains available.

## Admin access
Your screenshot shows a standard user account, so admin-only Add Site and Clients & Access links are hidden.
1. Sign in or create your account through Supabase Authentication.
2. Open Supabase SQL Editor and review `ADMIN_SETUP.sql`. Replace `YOUR_LOGIN_EMAIL_HERE` with your exact login email, then run it **only if the profiles schema matches**.
3. Sign out and sign in again (or refresh dashboard).
4. Admin navigation will show **Add Site** (`/dashboard/sites/new`) and **Clients & Access** (`/dashboard/addaccess`).

Do not make all new signups admins. Existing accounts with admin role retain it.

## Environment
Copy `.env.example` to `.env.local` and fill your own values. Do not commit `.env.local` or service role secrets.

## Notes
Site leads and analytics require the existing database tables, RLS policies, and integration configuration. This package changes branding and signup default; it does not bypass Supabase authorization.
