# Sash Tech Digital CRM Setup Guide

## Overview

Sash Tech Digital CRM for tracking leads, traffic, customers and team work.

## Features

- User authentication (email/password)
- WordPress site management with API key generation
- Automatic lead tracking (forms + calls)
- Dashboard analytics with metrics:
  - Total leads (forms and calls)
  - Estimated monthly revenue
  - Site-specific performance
- Seller clock-in/out with attendance reports for admins and managers
- WordPress plugin for automatic tracking
- Support for popular form plugins:
  - Contact Form 7
  - Gravity Forms
  - WPForms
  - Elementor Pro Forms

## Architecture

### Database (Supabase)

Three main tables:
- `sites` - WordPress sites with API keys and configuration
- `leads` - Form submissions and phone calls
- `traffic` - Monthly organic traffic data (GA4 ready)

### Frontend (Next.js 13 App Router)

- Authentication pages (login/register)
- Dashboard with overview metrics
- Site management (add/view/delete sites)
- API key generation and display

### API Endpoints

- `POST /api/sites` - Create new site with API key
- `POST /api/wp-lead` - Receive leads from WordPress (webhook)

### WordPress Plugin

- Simple plugin that tracks form submissions
- Sends data to dashboard via webhook
- Supports 4 major form plugins out of the box

## Installation

### 1. Setup Supabase

For a new project:

1. Create a Supabase project and create the owner account in **Authentication → Users**.
2. Open `supabase/SASH_TECH_CRM_FRESH_INSTALL.sql`, replace `set-owner-email@example.com` with the owner's exact email, and run the whole file once in **SQL Editor**.
3. Copy the new project's URL, anon key and service-role key to `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-server-only-service-role-key
```

The script creates an empty schema; it does not transfer users or records from another Supabase project. Configure other integration secrets from `.env.example` as needed.

For an existing CRM, run `supabase/migrations/20261230_attendance_clock.sql` once in the Supabase SQL Editor to enable seller clock-in/out and admin/manager attendance reports.

### 2. Install Dependencies

```bash
npm install
```

### 3. Run Development Server

```bash
npm run dev
```

Visit `https://YOUR-CRM-DOMAIN.com/`

### 4. Deploy

Deploy to Vercel, Netlify, or any Node.js hosting:

```bash
npm run build
npm run start
```

## WordPress Plugin Installation

### Option 1: Manual Upload

1. Zip the `wordpress-plugin` folder:
```bash
cd wordpress-plugin
zip -r seo-dashboard-connector.zip .
```

2. Upload to WordPress:
   - Go to Plugins → Add New → Upload Plugin
   - Upload the ZIP file
   - Activate the plugin

### Option 2: FTP Upload

1. Upload the `wordpress-plugin` folder to `/wp-content/plugins/`
2. Rename to `seo-dashboard-connector`
3. Activate in WordPress admin

### Plugin Configuration

1. Go to Settings → Sash Tech Digital CRM in WordPress
2. Get your API key from the dashboard (Sites page)
3. Paste the API key into the plugin settings
4. Save settings

The plugin will now automatically track all form submissions!

## Usage Workflow

### For Dashboard Admin

1. **Register/Login** - Create your account at `/register`
2. **Add WordPress Site** - Go to Dashboard → Sites → Add Site
3. **Copy API Key** - Copy the generated API key
4. **Install Plugin** - Install WordPress plugin on client site
5. **Enter API Key** - Configure plugin with the API key
6. **Monitor Leads** - View leads and metrics in dashboard

### For Clients

Once configured, the system automatically:
- Tracks all form submissions
- Detects traffic source (organic, social, direct, referral)
- Calculates estimated revenue based on lead value
- Displays metrics in real-time dashboard

## API Webhook Format

The WordPress plugin sends data to `POST /api/wp-lead`:

```json
{
  "api_key": "your-site-api-key",
  "type": "form",
  "source": "organic",
  "data": {
    "form_type": "Contact Form 7",
    "form_id": 123,
    "fields": {
      "name": "John Doe",
      "email": "john@example.com"
    },
    "url": "https://example.com/contact",
    "ip_address": "192.168.1.1",
    "user_agent": "Mozilla/5.0..."
  }
}
```

## GA4 Integration (Future Enhancement)

The `traffic` table is ready for GA4 integration. To add:

1. Install `@google-analytics/data`
2. Create endpoint to fetch organic traffic
3. Store in `traffic` table monthly
4. Calculate conversion rates automatically

Example query:

```javascript
import { BetaAnalyticsDataClient } from "@google-analytics/data";

const analytics = new BetaAnalyticsDataClient();
const [response] = await analytics.runReport({
  property: `properties/${ga4_property_id}`,
  dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
  dimensions: [{ name: "sessionDefaultChannelGroup" }],
  metrics: [{ name: "sessions" }],
  dimensionFilter: {
    filter: {
      fieldName: "sessionDefaultChannelGroup",
      stringFilter: { value: "Organic Search" }
    }
  }
});
```

## Security Notes

- All API routes validate API keys before accepting data
- Row Level Security (RLS) enabled on all Supabase tables
- Users can only access their own sites and data
- API keys are unique per site and securely stored

## Customization

### Adding Call Tracking

To track phone calls:

1. Integrate with CallRail, Twilio, or WP Call Tracking plugin
2. Send webhook to `/api/wp-lead` with `type: "call"`
3. Dashboard will automatically count and display

### Custom Form Plugins

To support additional form plugins, edit `wordpress-plugin/seo-dashboard-connector.php`:

```php
public function __construct() {
    // Add your hook here
    add_action('your_form_plugin_hook', array($this, 'track_your_form'), 10, 2);
}

public function track_your_form($entry, $form) {
    $data = array(
        'form_type' => 'Your Plugin',
        'form_id' => $form['id'],
        'fields' => $entry,
    );
    $this->send_lead($data);
}
```

## Support

For issues or questions:
- Check Supabase logs for database errors
- Check WordPress debug.log for plugin errors
- Verify API key is correct in WordPress settings

## Next Steps

1. Add GA4 traffic tracking
2. Add email notifications for new leads
3. Export data to CSV/Excel
4. Add team member access management
5. Create Looker Studio integration for advanced reporting

---

Built with Next.js 13, Supabase, and WordPress.