# Real GA4 setup
1. Keep the G- measurement tag installed on the website. Verify a visit in Google Analytics Realtime.
2. Google Analytics Admin > Property details: copy the numeric Property ID and save it in the CRM website GA4 Property ID field (not G-).
3. Google Cloud Console: select/create a project and enable Google Analytics Data API.
4. IAM & Admin > Service Accounts > Create service account. Project-wide Cloud roles are not needed just to read GA4.
5. Open the service account > Keys > Add key > Create new key > JSON. Keep the downloaded file private; never commit/share it.
6. Google Analytics Admin > Property access management > Add users: add JSON client_email with Viewer access. Repeat for every property/website this shared account should read.
7. Vercel Settings > Environment Variables: GA4_CLIENT_EMAIL = JSON client_email; GA4_PRIVATE_KEY = JSON private_key including BEGIN/END lines. Multiline or literal backslash-n form is supported. Set Production (and Preview if needed), then redeploy.
8. Local testing: add those private variables to .env/.env.local and restart npm run dev.
9. Open the CRM website and select a date range. Until configuration works, the dashboard shows unavailable/error rather than random traffic.

Chart/table shows all-traffic daily activeUsers, sessions and screenPageViews. Organic Traffic uses whole-range activeUsers filtered to sessionDefaultChannelGroup = Organic Search. Whole-range users are fetched separately, not summed from daily unique users.
Lead / session ratio = active CRM leads / all GA4 sessions; it is not GA4 session key-event conversion rate because CRM submissions are not tied to analytics sessions.
Ranges up to 366 days are supported. GA4 property timezone is shown; lead filtering uses browser timezone. Reporting delays, identity and thresholding may affect comparisons.
No SQL migration is needed.

References:
https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart
https://developers.google.com/analytics/devguides/reporting/data/v1/property-id
https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
