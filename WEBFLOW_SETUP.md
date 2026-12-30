# Flowmelon: Webflow native form integration

Local code supports Webflow v2 form_submission webhooks. Deployment and Webflow registration are required before leads will arrive.

1. Run supabase/migrations/20261009_webflow.sql in the CRM Supabase SQL Editor.
2. Deploy these changes. Keep the existing private SMTP_ENCRYPTION_KEY and SUPABASE_SERVICE_ROLE_KEY configured in Vercel. No new environment variables are needed.
3. Add https://www.flowmelon.com/ in CRM Websites with platform Webflow, or open its existing CRM site.
4. Expand Webflow native forms and copy the destination URL (your production CRM domain plus /api/webflow/CRM_SITE_UUID).
5. In Webflow Site Settings obtain the Webflow Site ID. Create a site API token with the permissions required by the Webflow Create Webhook API.
6. Using the Webflow v2 Create Webhook API register a webhook:
   POST https://api.webflow.com/v2/sites/WEBFLOW_SITE_ID/webhooks
   Authorization: Bearer YOUR_WEBFLOW_SITE_TOKEN
   Content-Type: application/json
   Body: {"triggerType":"form_submission","url":"YOUR_CRM_WEBHOOK_URL"}
   Do not set a form filter if you want all native forms.
7. Copy the webhook signing secret returned for the site-token webhook and save it with the Webflow Site ID in CRM. Use the signing secret, not the site API token and not the CRM API key. Do not put secrets in page custom code.
8. Submit a form on the published Flowmelon site. Open its CRM leads and expand the new Webflow form lead to see all submitted fields and form name.

Saved settings do not prove delivery; only a real published-site submission verifies the integration. Existing Webflow form storage/notifications continue through the native form flow. Past submissions are not imported. Webflow omits visitor IP/page URL from the documented v2 event; we do not invent them.

The endpoint verifies SHA-256 HMAC over timestamp + ":" + JSON.stringify(body), requires a timestamp within five minutes and the configured Webflow Site ID, encrypts signing secrets at rest, and deduplicates submission IDs per CRM website.

Official references:
- https://developers.webflow.com/data/reference/webhooks/create
- https://developers.webflow.com/data/reference/webhooks/events/form-submission
- https://developers.webflow.com/data/docs/working-with-webhooks

## Dynamic source page URL
After deploying CRM, open Webflow native forms > Capture source page URL and copy the tracking script.
Add it once in Webflow Site Settings > Custom Code > Footer / before closing body and publish the site.
Use the production CRM domain, not localhost.
The script adds crm_page_url to each native form before Webflow serializes it; the signed webhook maps it into lead.data.url.
It also supplies the full host-page URL to CRM booking iframes. Without the script browsers may expose only the embedding origin.
Existing leads whose source URL was never collected cannot be backfilled reliably. No IP address is inferred from webhook server addresses.