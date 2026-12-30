# Shared Gmail / Google Meet setup

1. Run supabase/migrations/20261009_google_calendar.sql in the CRM Supabase SQL Editor.
2. In Google Cloud Console, create/select a project and enable Google Calendar API.
3. Configure Google Auth Platform branding, audience (External for Gmail), and data access. Add your testing Gmail as a test user while the app is in Testing.
4. Create an OAuth client of type Web application. Add this exact Authorized redirect URI:
   https://YOUR-CRM-DOMAIN.com/api/google-calendar/callback
5. Add these server environment variables to CRM Vercel:
   GOOGLE_CLIENT_ID
   GOOGLE_CLIENT_SECRET
   GOOGLE_OAUTH_REDIRECT_URI=https://YOUR-CRM-DOMAIN.com/api/google-calendar/callback
   Keep SMTP_ENCRYPTION_KEY identical to the existing CRM encryption key.
6. Deploy the CRM and open Meetings > Connect Google Calendar. Sign in with your testing Gmail and grant Calendar permission.
7. Configure each website's SMTP and receiving email, then make a test booking. The shared Gmail calendar creates the event and Meet conference, invites the visitor and website receiving email, and the website SMTP sends branded emails with the Meet link.
8. Later use Reconnect / change Google account to authorize the client's Google account. New bookings use that account; existing events remain on the old calendar.

This integration requests Calendar events and account email scopes, and encrypts the refresh token. No Google passwords are stored.
The Google account remains the organizer. Business receiving emails are attendees, not automatically meeting hosts.
Testing-mode refresh tokens may expire after 7 days; reconnect during testing. Configure Google publishing/verification as required before client production use.
A failed Calendar operation does not delete the saved booking. calendar_status, google_event_id and meet_url are stored on booking_requests for diagnosis. When conference generation is still pending, the email does not invent a Meet link.
The shared integration creates bookings; it does not yet import unrelated Calendar busy periods. Booking page deletion does not automatically delete Google Calendar events.
