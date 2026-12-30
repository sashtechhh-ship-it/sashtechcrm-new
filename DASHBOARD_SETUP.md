# CRM dashboard

The dashboard uses the supplied admin-dashboard/admin-dashboard.html design with a collapsible sidebar, account dropdown, mobile navigation and light/dark themes. Existing site, meeting and client-access pages use the same shell.

## Data and access

- Overview counts come from Supabase profiles, site_dashboard, leads and booking_requests. Website/date filters apply to leads and bookings; the user directory and user counts remain account-wide.
- User search, role filters and pagination use real profiles and website assignments. Client creation/password/access management remains at Clients & Access.
- Roles and Capabilities display the existing server/database Admin and Client permission rules. They do not create custom database roles or change enforcement.
- Activity shows actual lead submissions and website connections. It is not a complete audit log of administrator actions.
- Client sessions retain their assigned-site restrictions. Admin-only routes are guarded, and sensitive API actions still enforce server authorization.

## Profile photos

Settings saves the current user's display name, designation and profile photo through the authenticated /api/profile endpoint. It cannot change another user or promote a role. Uploads are cropped/re-encoded to JPEG in the browser and validated on the server. The server creates the public crm-avatars Storage bucket on the first upload, using the existing SUPABASE_SERVICE_ROLE_KEY. Photos use public image URLs; passwords and integration credentials are never stored there. Account metadata stores only the image URL.

No additional environment variables or SQL migration are required for this UI. Existing CRM security migrations and Supabase service-role configuration must already be present.

## Validation

- npm run typecheck
- npm run build
- node scripts/dashboard-check.cjs
- node scripts/dashboard-ui-check.cjs (local Next server on port 3020, Chrome installed)

The browser check uses intercepted Supabase fixtures, never production writes. It verifies navigation, mobile sizing, theme, overview filtering and admin/client page guards. Set CHROME_PATH if Chrome is installed elsewhere. Screenshots are written to the system temporary directory.

If a development server is running, set CRM_BUILD_DIR=.next-verify for npm run build to keep its output separate. The default production/development output remains .next.
