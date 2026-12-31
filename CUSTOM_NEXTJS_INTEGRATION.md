# Sash Technologies CRM — Next.js form integration

## One-time CRM setup
1. Add your Supabase server secret to `SUPABASE_SERVICE_ROLE_KEY` in the CRM deployment environment. Never prefix this with `NEXT_PUBLIC_`.
2. For a fresh Supabase project, create your owner account in Supabase Authentication, replace `set-owner-email@example.com` in `supabase/SASH_TECH_CRM_FRESH_INSTALL.sql` with that email, and run the complete file once in the SQL Editor.
3. Deploy the CRM. Sign in, open Sites > Add Site, select Next.js / Custom Website, enter URL, and copy the site-specific API key.
4. Add these variables to your **custom website's server environment**:

```env
CRM_BASE_URL=https://YOUR-CRM-DOMAIN.com
CRM_SITE_API_KEY=YOUR_SITE_SPECIFIC_API_KEY
```

## Next.js SMTP contact route integration
In your existing `app/api/contact/route.ts`, after validating and parsing your form data, and alongside your SMTP send logic, use:

```ts
const crmResponse = await fetch(`${process.env.CRM_BASE_URL}/api/custom-lead`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-crm-api-key': process.env.CRM_SITE_API_KEY!,
    // The visitor's own address and location, so the CRM records the visitor, not this server.
    ...visitorHeaders(req),
  },
  body: JSON.stringify({
    type: 'form',
    source: 'nextjs-contact-form',
    data: {
      name: body.yourName,
      email: body.email,
      phone: body.phoneNo,
      company: body.companyName,
      services: body.services,
      message: body.projectDetails,
    },
  }),
});
if (!crmResponse.ok) {
  console.error('CRM lead delivery failed:', crmResponse.status);
  // Decide whether to retry; do not claim CRM saved the lead on failure.
}
```

Copy [`lib/client-ip.ts`](lib/client-ip.ts) from the CRM into the website (it has no dependencies) and import it:

```ts
import { visitorHeaders } from '@/lib/client-ip';
```

Your route runs on your server, so the CRM cannot see the visitor's address unless you forward it. `visitorHeaders(req)` works out the real visitor address on Vercel, Hostinger, behind Cloudflare and behind other proxies:

- X-Forwarded-For is read **from the right**, skipping private addresses, Cloudflare's ranges and anything in `TRUSTED_PROXY_CIDRS` (comma-separated CIDRs). The left side of that header is written by the visitor and is never believed.
- `CF-Connecting-IP` is used only when Cloudflare really is in the path; on Vercel `x-vercel-forwarded-for` is used.
- It adds the location the platform already knows (Vercel's `x-vercel-ip-*` or Cloudflare's `cf-ipcountry` / `cf-ipcity` / `cf-region` / `cf-timezone`) as `x-visitor-country/region/city/timezone`; the CRM fills in the rest itself.

The headers it sends: `x-visitor-ip`, `x-visitor-user-agent`, and when known `x-visitor-country`, `x-visitor-region`, `x-visitor-city`, `x-visitor-timezone` (URL-encoded). The same values can be sent in the JSON body instead, as `visitor: { ip, user_agent, country, region, city, timezone }`.

### PHP websites and WordPress
- WordPress: install the CRM Connector plugin 1.6.0 or later; it does this for every supported form plugin.
- Other PHP sites: copy [`integrations/php/visitor-ip.php`](integrations/php/visitor-ip.php), `require` it, and add `Crm_Visitor_Ip::headers()` to the request headers you send to `/api/custom-lead` (as `"Name: value"` lines for cURL). It trusts `REMOTE_ADDR` when the server is reached directly and otherwise applies the same proxy rules. Define `CRM_TRUSTED_PROXIES` (constant or environment variable) for a proxy of your own.

Leads without a forwarded IP show "Unknown" location in the CRM.

### How the CRM locates an IP
The CRM looks up public IP addresses with ipwho.is (fallback: ipapi.co) right after saving the lead: country, region, city, time zone, coordinates and network. Set `IPWHOIS_KEY` in the CRM's environment to use a paid ipwhois.pro plan, or `CRM_GEO_LOOKUP=off` to never send visitor IPs to a lookup service (only locations sent by the website, or Vercel's own for the CRM booking page, are then stored).

Keep your existing Nodemailer/SMTP logic unchanged. Do **not** call the CRM endpoint from the browser: the site key belongs on the server only. For production, use a retry queue and an idempotency strategy to avoid losing or duplicating leads during outages. The included endpoint has no built-in rate limiting; add edge/WAF limits before public production deployment.

## Google Analytics
GA4 requires its own Google Analytics Data API service-account credentials and property access. In the CRM deployment environment, set `GA4_CLIENT_EMAIL` and `GA4_PRIVATE_KEY` (PEM with escaped newlines). This is independent of CRM form submissions. The legacy analytics route also needs authentication/authorization hardening before being exposed publicly.

## Notes
The new Supabase project does not inherit the old project's users or data automatically. The all-in-one SQL creates the CRM tables and access controls but does not copy data. Update the CRM environment variables to the new project's URL, anon key and service-role key, then verify authentication, RLS and test leads after deployment.
