# Connecting the platforms (click-by-click)

You create one "developer app" per platform. The app gives you keys, which you add in **Vercel → Environment Variables**. Then you click **Connect** in Social Posting.

Throughout this guide, replace **`YOUR-CRM-DOMAIN.com`** with your deployed CRM address. Do the one-time setup in SETUP-IN-CRM.md first.

> **Platforms change their menus often.** If a button has a slightly different name, look for the closest match. The *ideas* below (app → permissions → redirect URL → keys → test users) stay the same.

### The URLs you'll paste (copy from here)

| What | Production | On your computer |
|---|---|---|
| Facebook redirect | `https://YOUR-CRM-DOMAIN.com/api/social/oauth/facebook/callback` | `http://localhost:3000/api/social/oauth/facebook/callback` |
| LinkedIn redirect | `https://YOUR-CRM-DOMAIN.com/api/social/oauth/linkedin/callback` | `http://localhost:3000/api/social/oauth/linkedin/callback` |
| Pinterest redirect | `https://YOUR-CRM-DOMAIN.com/api/social/oauth/pinterest/callback` | |
| Privacy Policy | `https://YOUR-CRM-DOMAIN.com/social-legal/privacy` | |
| Terms of Service | `https://YOUR-CRM-DOMAIN.com/social-legal/terms` | |
| Data Deletion Instructions | `https://YOUR-CRM-DOMAIN.com/social-legal/data-deletion` | |
| Meta Data Deletion Callback | `https://YOUR-CRM-DOMAIN.com/api/social/meta/data-deletion` | |

The tool builds these from your CRM address (or `SOCIAL_APP_URL` if you set it). You can see them anytime in **Social Posting → Settings → Legal pages**. Edit the legal texts there before you submit any app for review.

> **Where keys go:** every key below goes into **Vercel → your CRM project → Settings → Environment Variables**. After adding or changing any, **redeploy** (Deployments → ⋯ → Redeploy). Media is stored in Supabase Storage with a public https address, so Instagram and Facebook can download it.

---

## 1. Meta: Facebook Pages + Instagram

One Meta app covers both. Instagram must be a **Business or Creator** account **linked to a Facebook Page** you manage. That's Meta's rule, not ours. Personal Instagram accounts can't publish via any app; the tool shows a clear message if it finds none.

### 1.1 Prepare your accounts (once per client)
1. In the **Instagram app**: Profile → ☰ → Settings → *Account type and tools* → **Switch to professional account** (Business or Creator).
2. Link it to the client's **Facebook Page**: in the Page's settings → *Linked accounts* → Instagram → Connect (or from Instagram: Edit profile → Page).
3. Make sure **your** Facebook account is an admin of that Page (Page → Settings → Page access / Business Suite → Settings → People).

### 1.2 Create the Meta app
1. Go to [developers.facebook.com](https://developers.facebook.com), log in with your Facebook account, click **My Apps → Create App**.
2. Name it (e.g. "Agency Social Posting"), enter your contact email.
3. **Use cases:** choose **"Manage everything on your Page"**, and also **"Manage messaging & content on Instagram"**. If asked, pick **"API setup with Facebook login"** for Instagram, *not* "Instagram login".
   (If you only see "app types": choose **Business**.)
4. Connect it to your Business portfolio if asked (optional for now).

### 1.3 Add the permissions
In the app dashboard → **Use cases** → *Customize* on each use case → **Permissions**, make sure these are added:

`pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement` (for first comments), `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments` (for first comments).

### 1.4 Login settings and redirect URLs
1. Find **Facebook Login** (or **Facebook Login for Business**) → **Settings**.
2. In **Valid OAuth Redirect URIs** paste the **Facebook** redirect URL from the table. (One login connects both Facebook and Instagram, so that's the only one needed.)
3. Save.
4. **Only if** your app shows *Facebook Login for Business* with **Configurations**: create a configuration (type *User access token*, assets *Pages* and *Instagram accounts*, tick all the permissions above). Copy its **Configuration ID** into Vercel as `META_LOGIN_CONFIG_ID`.

### 1.5 Basic settings
**App settings → Basic:**
- **Privacy Policy URL**, **Terms of Service URL**: from the table.
- **User data deletion** → *Data deletion callback URL* → paste the **Meta Data Deletion Callback** URL.
- **App domains:** `YOUR-CRM-DOMAIN.com`. Add an app icon and category.  
- Copy **App ID** → Vercel variable `META_APP_ID`, and **App secret** (click Show) → `META_APP_SECRET`.

### 1.6 Give your team access, no review needed (Standard Access)
While the app is in **Development mode**, it works for **anyone who has a role on the app**, with all permissions, without Meta's review. That's perfect for accounts you manage.
1. **App roles → Roles → Add people**: add the Facebook accounts of everyone who will click "Connect" (as *Administrator*, *Developer* or *Tester*).
2. They must accept the invite at [developers.facebook.com/requests](https://developers.facebook.com/requests).
3. Those people must be admins of the Pages they connect.

### 1.7 Test it
1. Redeploy the CRM after adding the keys.
2. In the CRM → Social Posting: select a brand → **Accounts → Facebook & Instagram → Connect**. Log in, tick the Page(s) **and** the Instagram account(s) when Facebook asks, accept.
3. Back in the tool, everything found is ticked: Pages and their linked Instagram accounts. Untick anything that isn't this brand's → **Connect selected**.
5. With `SOCIAL_PUBLISH_MODE` = `live`, publish a test post to each.

### 1.8 Later: letting clients connect their own accounts (connect links)
People **without** a role on your app can only connect after you:
1. Complete **Business Verification** (Meta Business Settings → Security Center; needs company documents).
2. Submit **App Review** for each permission above, with a screencast of the tool using it (log in → connect → compose → publish).
3. Switch the app to **Live** mode.
Until then, simply add each client's Facebook user as a *Tester* on the app.

Page tokens obtained this way don't expire, so Facebook/Instagram accounts rarely need reconnecting (only if someone changes their password or removes the app).

---

## 2. LinkedIn

Posting to **your own personal profile** is self-serve. Posting to **company pages** needs LinkedIn's approval (Community Management API).

### 2.1 Create the app
1. Go to [linkedin.com/developers/apps](https://www.linkedin.com/developers/apps) → **Create app**.
2. Name, **LinkedIn Page** (your agency's company page; required, then verify it via the link LinkedIn gives you), privacy policy URL, logo. Create.
3. **Products** tab → **Request access** for:
   - **Share on LinkedIn**
   - **Sign In with LinkedIn using OpenID Connect**
   Both are approved instantly.
4. **Auth** tab:
   - **Authorized redirect URLs** → add both LinkedIn URLs from the table (production + localhost).
   - Copy **Client ID** → `LINKEDIN_CLIENT_ID`, **Primary Client Secret** → `LINKEDIN_CLIENT_SECRET`.
5. Redeploy → Social Posting → Accounts → **LinkedIn profile → Connect**.

### 2.2 Company pages (needs LinkedIn approval)
1. On the **Products** tab, request the **Community Management API**. LinkedIn usually requires this to be the **only product on its app**, so you'll normally **create a second app** just for it (same steps as 2.1, but only this product).
2. Fill in LinkedIn's access form (company details, use case: "schedule and publish posts for company pages we manage"). Start with the *Development tier*; for wider use LinkedIn asks for a review (screen recording) to reach the *Standard tier*.
3. Once approved: add the redirect URLs on that app's Auth tab too, then in Vercel:
   - `LINKEDIN_ORG_POSTING="true"`
   - `LINKEDIN_ORG_CLIENT_ID` / `LINKEDIN_ORG_CLIENT_SECRET` = that second app's keys (leave empty if you got approval on the first app).
4. Redeploy → Accounts → **LinkedIn company page → Connect**. You'll see the pages where you are an **admin**.

### 2.3 Good to know
- LinkedIn logins last **60 days**. Apps without LinkedIn's refresh-token approval can't extend them, so the tool notifies Managers a week before and marks the account "Needs reconnect" when it expires. One click on **Reconnect** fixes it.
- `LINKEDIN_API_VERSION` (e.g. `202509`) is LinkedIn's monthly API version. Each version works for about a year. If posts fail with a version error, change it to a recent month (format `YYYYMM`) in Vercel and redeploy.

---

## 3. Pinterest

Each Pinterest **board** is connected separately (every Pin goes to a board). When connecting you tick the boards you want.

### 3.1 Create the app
1. Log in to Pinterest with a **business account** (free: Settings → Account management → Convert to business).
2. Go to [developers.pinterest.com/apps](https://developers.pinterest.com/apps) → **Connect app** / **Create app**. Fill in the app name, description and your website.
3. Pinterest first gives the app **Trial access**. Request **Standard access** from the app's page (Pinterest reviews it, usually within a few days; they may ask for a short video of the tool).
4. **Redirect URIs:** add the Pinterest URL from the table at the top.
5. Copy the **App ID** → Vercel variable `PINTEREST_APP_ID`, and the **App secret key** → `PINTEREST_APP_SECRET`. Redeploy.

### 3.2 While you only have Trial access
Pinterest asks Trial apps to use its **sandbox** address, where Pins are only visible to you. To test during Trial, add the Vercel variable `PINTEREST_API_BASE` = `https://api-sandbox.pinterest.com`. **Remove it** once Standard access is approved.

### 3.3 Test it
Social Posting → Accounts → **Pinterest → Connect** → log in → tick boards → connect. Publish a test Pin (Pinterest needs an image or video).

---

## After adding keys

Redeploy the CRM in Vercel. A platform shows **Connect** only when its keys are set; otherwise it says "App keys not set up yet".

## Troubleshooting

| You see | Usually means |
|---|---|
| "The connection link expired…" | You took more than 15 minutes, or started in one browser and finished in another. Click Connect again. |
| "The platform refused the connection…" | The redirect URL in the platform app doesn't exactly match (https, no trailing slash), or wrong keys. Vercel → Logs shows the platform's message. |
| Facebook connects but no Pages appear | You didn't tick the Page in Facebook's window, or you're not a Page admin. Remove the app in Facebook settings → Business integrations and connect again. |
| Instagram: "couldn't find a Business or Creator account" | Switch to a professional account and link it to the Page (step 1.1), then reconnect. |
| Instagram: "couldn't download the media" | The `social-media` storage bucket isn't public (re-run the SQL from SETUP-IN-CRM.md). |
| Pinterest: "refused permission… Trial access" | Use the sandbox setting (3.2) or wait for Standard access. |

## Client connect links

On **Accounts → Send connect link to client**, an Admin or Manager creates a private link for one brand. The client opens it (no CRM login), clicks **Connect Facebook & Instagram / LinkedIn / Pinterest**, logs in on the platform's page, and picks which accounts to connect. Managers get a notification. Links expire (1–30 days) and can be cancelled anytime.

For Facebook/Instagram, a client without a role on your Meta app can only complete this after Meta's **App Review + Business Verification** (1.8). LinkedIn profiles and Pinterest (Standard access) work for anyone.
