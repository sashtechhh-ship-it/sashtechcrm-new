=== SEO Dashboard Connector ===
Contributors: yourcompany
Tags: seo, analytics, lead tracking, conversion tracking
Requires at least: 5.0
Tested up to: 6.4
Requires PHP: 7.2
Stable tag: 1.6.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Connect your WordPress site to the SEO Dashboard for automated lead and traffic tracking.

== Description ==

SEO Dashboard Connector automatically tracks form submissions from your WordPress site and sends them to your SEO Dashboard for comprehensive analytics and reporting.

**Features:**

* Automatic lead tracking for popular form plugins
* Real-time data synchronization
* Traffic source detection (organic, social, direct, referral)
* Secure API key authentication
* Zero configuration after setup

**Supported Form Plugins:**

* Contact Form 7
* Gravity Forms
* WPForms
* Elementor Pro Forms

== Installation ==

1. Upload the plugin files to `/wp-content/plugins/seo-dashboard-connector/`
2. Activate the plugin through the 'Plugins' menu in WordPress
3. Go to Settings > SEO Dashboard
4. Enter your API key (get it from your SEO Dashboard)
5. Save settings

== Frequently Asked Questions ==

= Where do I get my API key? =

Log in to your SEO Dashboard, go to Sites, add your WordPress site, and copy the generated API key.

= Which form plugins are supported? =

Currently supported: Contact Form 7, Gravity Forms, WPForms, and Elementor Pro Forms.

= Is my data secure? =

Yes. All data is transmitted over HTTPS and authenticated using your unique API key.

= Does this affect site performance? =

No. Lead tracking happens asynchronously and has minimal impact on your site's performance.

== Changelog ==

= 1.6.0 =
* Finds the visitor's real IP the safe way: proxies are skipped from the right of X-Forwarded-For, and Cloudflare's headers are only believed when the request really came through Cloudflare.
* Sends the IP, browser and Cloudflare location in x-visitor-* headers, so the CRM shows country, region, city and time zone for every form plugin (Gravity Forms included).
* Optional: define CRM_TRUSTED_PROXIES in wp-config.php (comma-separated CIDRs) for a proxy of your own.

= 1.5.0 =
* Sends the visitor's real IP address (also behind Cloudflare or a proxy) so the CRM can show each lead's country and city.

= 1.4.0 =
* Automatically load source-page tracking for embedded CRM bookings.
* Clear page caches after upgrading; exclude crm-source.js from delayed JavaScript if enabled.

= 1.0.0 =
* Initial release
* Support for Contact Form 7, Gravity Forms, WPForms, Elementor Pro
* Traffic source detection
* Secure API authentication