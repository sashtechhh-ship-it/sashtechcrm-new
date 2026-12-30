## Current workflow: manual meeting links

Embedded CRM booking pages no longer create Google Calendar events or Google Meet links automatically.
On booking, the customer and the website receiving email get a confirmation; the customer is told the meeting link will arrive shortly.

Apply supabase/migrations/20261013_manual_meeting_links.sql, then deploy the matching code.
Open the website in CRM, expand the embedded booking lead, paste an HTTPS meeting link and click Send meeting link.
This sends the branded meeting-details email through that website's SMTP to the saved customer email and website receiving address.
Only admins can send. The server checks that the lead belongs to a real booking request.
The same successfully sent link is not emailed again; partial delivery retries only the missing recipient.
Changing the link sends the updated link to both recipients.
Other WordPress, Webflow and Next.js contact/newsletter/schedule integrations keep their existing lead flow.
Sending emails does not create or cancel an external calendar event.

# Embeddable meeting pages
1. Run supabase/migrations/20261008_booking_pages.sql in the CRM Supabase SQL Editor (admin access migration must already exist).
2. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and ADMIN_EMAIL from your mail provider to the CRM hosting environment.
3. Deploy the CRM. Open Dashboard > Meetings, choose a website, add title/logo and duration. Availability is Monday–Friday, 9 AM–9 PM in the schedule timezone, with a rolling 60-day window. Booked slots remain visible and disabled. Choose the schedule timezone and whether visitors can change the display timezone.
4. Save, preview, then copy the iframe into a Next.js page or WordPress Custom HTML block. Use the production CRM domain when copying.
Requests save as site form leads, reserve the selected slot atomically and email the team and visitor. These are meeting requests; there is no external calendar synchronization or video-link generation.
The timezone selector controls display only; hidden selectors use the schedule timezone. Email failures do not remove saved requests; admins can inspect booking_requests.email_status in Supabase.
Unpublish a page to disable new bookings. Delete a booking_requests row in Supabase to release a reserved slot.

If the booking migration has already been run, also run supabase/migrations/20261008_booking_weekday_hours.sql to update server-side slot validation.

## Per-website email
Run supabase/migrations/20261008_site_smtp.sql. Add SMTP_ENCRYPTION_KEY from local CRM .env to the CRM host; keep the same value permanently or saved SMTP credentials become unreadable. Open Sites > website > Website email integration, save that website's SMTP credentials and receiving email, then send a test email. Every meeting associated with the website uses these settings. Global SMTP variables are no longer used for embedded booking emails. Bookings still save when SMTP is missing or delivery fails.

## Source page URLs
New Copy embed codes include crm-source.js. Add that script once on the host website (existing iframes can stay).
The iframe receives the host page URL through an origin-checked postMessage exchange.
Direct booking-page visits capture their own URL. Without host-script support the browser may provide only an origin via document.referrer.
Source URLs are client-reported metadata, not proof of identity. Old missing URLs cannot be reconstructed.
### Booking form layout
Run `supabase/migrations/20261015_booking_layout_style.sql` before deploying the layout selector. Existing pages default to Horizontal. Select Horizontal or Vertical when creating or editing a meeting; saving updates the same booking URL and iframe. For an existing fixed-height iframe switched to Vertical, copy its updated embed code (1200px height) or increase the host iframe height to avoid extra scrolling.
