# Turning on Social Posting in the CRM (one-time, about 15 minutes)

Social Posting is a tab inside the CRM: **sidebar → Social Posting** (`https://YOUR-CRM-DOMAIN.com/dashboard/social`).
Until the steps below are done, that tab shows a "needs a one-time setup" message. The rest of the CRM works normally either way.

You'll use two websites you already have: **Supabase** (your CRM's database) and **Vercel** (where the CRM is hosted).

---

## Step 1: Create the Social Posting tables (Supabase)

**Why:** the tool needs its own tables. They're created in a separate area (a schema called `social`), so they can't touch any CRM table.

1. Open [supabase.com/dashboard](https://supabase.com/dashboard) → your **CRM project**.
2. Left menu → **SQL Editor** → **New query**.
3. In GitHub, open the file `supabase/migrations/20261104_social_posting.sql`, click **Raw**, select all and copy.
4. Paste it into the SQL Editor and click **Run**. You should see "Success. No rows returned".

This also creates a public storage bucket called **`social-media`** for post images and videos.

## Step 2: Give the CRM the database address (Vercel)

**Why:** the tool talks to the database directly (the CRM's existing keys can't do that), so it needs the database connection address.

1. In Supabase: click **Connect** (top of the project page) → **Transaction pooler**. Copy the URI. It looks like
   `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`
2. Replace `[YOUR-PASSWORD]` with your database password. (Forgot it? Supabase → **Project Settings → Database → Reset database password**. The CRM itself doesn't use this password, so resetting it is safe.)
3. **Add this to the end** of the address: `?pgbouncer=true&connection_limit=1&schema=social`
4. In [vercel.com](https://vercel.com) → your CRM project → **Settings → Environment Variables** → **Add**:
   - Name: `SOCIAL_DATABASE_URL`
   - Value: the full address from step 3
   - Environments: **Production** (and Preview if you like)
5. Recommended: add one more variable, **`SOCIAL_TOKEN_ENCRYPTION_KEY`**, set to 64 random hex characters (on a Mac: `openssl rand -hex 32` in Terminal). It encrypts connected social accounts. If you skip it, a key is derived from your Supabase service key, but then rotating that key would force you to reconnect every social account.
6. Go to **Deployments** → the latest one → **⋯ → Redeploy**.

## Step 3: Open it

1. Log in to the CRM as an **admin** → sidebar → **Social Posting**.
   CRM admins get Social Posting **Admin** access automatically. No extra password, since it uses your CRM login (including two-factor).
2. Go to **Settings → Brands** and create your first brand (a client).
3. Go to **Accounts** → click **Add demo** to try the whole flow without real social accounts.

**Updates need no SQL:** when a new version adds database changes, Social Posting applies them by itself the next time it's opened.

To give someone else access: **Social Posting → Team → Add person**, using the **same email as their CRM login** and choosing their role and brands. (They need a CRM account first: CRM → Users.)

## Step 4: Switch on the every-minute scheduler (Supabase)

**Why:** Vercel only runs code when someone visits a page, so it can't publish posts at 3 am by itself. Supabase has a free built-in timer (pg_cron) that can knock on the CRM's door every minute.

1. In the CRM: **Social Posting → Settings → Scheduler**. You'll see a short SQL snippet that already contains your CRM address and a private key.
2. Copy it → Supabase → **SQL Editor → New query** → paste → **Run**.
3. Back in Settings → Scheduler, "Last run" should update within a minute.

(If Supabase says the extension isn't available: Supabase → **Database → Extensions**, enable **pg_cron** and **pg_net**, then run the snippet again.)

Until this is done, posts still go out when someone has the tool open, and immediately on "Publish now", but scheduled posts at night would wait.

## Step 5: Real platforms (when you're ready)

- Follow **SETUP-PLATFORMS.md** to create the Facebook/Instagram, LinkedIn and Pinterest apps, and add their keys in Vercel → Environment Variables.
- Add `SOCIAL_PUBLISH_MODE` = `live` in Vercel and redeploy. (Until then everything is "dry-run": simulated, nothing is posted.)
- Remove the simulated accounts and connect the real ones on the Accounts page.

## All settings (Vercel → Environment Variables)

| Name | Needed? | What it is |
|---|---|---|
| `SOCIAL_DATABASE_URL` | **yes** | Supabase transaction-pooler address + `?pgbouncer=true&connection_limit=1&schema=social` |
| `SOCIAL_TOKEN_ENCRYPTION_KEY` | recommended | 64 hex characters; encrypts social logins. Never change it later. |
| `SOCIAL_PUBLISH_MODE` | later | `dry-run` (default, simulated) or `live` |
| `SOCIAL_APP_URL` | optional | Your CRM address, e.g. `https://YOUR-CRM-DOMAIN.com` (detected automatically on Vercel) |
| `SOCIAL_CONTACT_EMAIL` | optional | Shown on the public privacy/terms pages |
| `SOCIAL_MAX_UPLOAD_MB` | optional | Max upload size, default 50 (Supabase free plan limit) |
| `META_APP_ID`, `META_APP_SECRET` | for Facebook/Instagram | see SETUP-PLATFORMS.md |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | for LinkedIn | see SETUP-PLATFORMS.md |
| `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` | for Pinterest | see SETUP-PLATFORMS.md |

The CRM's existing variables (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, …) are reused; nothing existing changes.

## Images and videos: Amazon S3

Uploaded images and videos are stored in your **Amazon S3 bucket** (in a `social-media/` folder). The bucket stays **private**: the tool shows files, and lets Instagram/Facebook/LinkedIn/Pinterest download them when publishing, through temporary signed links (valid up to 7 days).

**1. Settings on your hosting** (the same place as `SOCIAL_DATABASE_URL`), then redeploy:

| Name | Value |
|---|---|
| `SOCIAL_S3_BUCKET` | your bucket name |
| `SOCIAL_S3_REGION` | e.g. `eu-north-1` |
| `SOCIAL_S3_ACCESS_KEY_ID` | the access key ID |
| `SOCIAL_S3_SECRET_ACCESS_KEY` | the secret access key |

Never name these `NEXT_PUBLIC_…`: that prefix publishes a value into the website's code where anyone can read it.

**2. Allow uploads from the CRM (CORS), once:** AWS Console → S3 → your bucket → **Permissions** → **Cross-origin resource sharing (CORS)** → **Edit** → paste → **Save changes**:

```json
[
  {
    "AllowedOrigins": ["https://YOUR-CRM-DOMAIN.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

Keep **Block all public access ON**. Nothing needs to be public.

**3. Recommended: a key that can only touch this folder.** AWS Console → **IAM → Users → Create user** (e.g. `crm-social-media`, no console access) → **Attach policies directly → Create policy → JSON**, paste (replace `YOUR-BUCKET`), save, attach, then **Security credentials → Create access key** (use case: "Application running outside AWS"):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET/social-media/*"
    },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::YOUR-BUCKET" }
  ]
}
```

Without S3 settings, the tool falls back to Supabase Storage (bucket `social-media`). Files uploaded earlier keep working either way.

## Limits of the CRM version

- **Uploads:** up to 500 MB per file with S3 (`SOCIAL_MAX_UPLOAD_MB` to change). Each platform has its own limits, which the composer checks.
- **Time per request:** Vercel stops a request after about 60 seconds. Big videos that platforms take a while to process are handled over several scheduler runs automatically (you may see "Retrying soon" for a few minutes).
