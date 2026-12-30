# Social Posting (CRM module)

Write a post once, choose which social accounts it goes to, get it approved, schedule or publish it, and see whether it worked. Platforms: **Facebook Pages, Instagram (Business/Creator), LinkedIn (profiles + company pages), Pinterest**.

It lives **inside the CRM**: sidebar → **Social Posting** (`/dashboard/social`). It uses the CRM's login (including two-factor); CRM admins automatically become Social Admins.

**Start here:** [SETUP-IN-CRM.md](SETUP-IN-CRM.md) (one-time setup, about 15 minutes) → [SETUP-PLATFORMS.md](SETUP-PLATFORMS.md) (Meta, LinkedIn, Pinterest apps) → [USER-GUIDE.md](USER-GUIDE.md) (daily use per role).

## Roles

| | Admin | Manager | Editor | Viewer |
|---|---|---|---|---|
| See brands | all | assigned | assigned | assigned |
| Create brands | ✓ | if Admin allows | – | – |
| Connect accounts, posting slots | ✓ | ✓ (own brands) | – | – |
| Write posts, drafts | ✓ | ✓ | ✓ (own) | – |
| Publish without approval | ✓ | ✓ | only if brand setting ON | – |
| Approve / reject | ✓ | ✓ (own brands) | – | – |
| Manage people | everyone | Editors & Viewers in own brands | – | – |
| Activity log | all | own brands | – | – |

Every rule is enforced on the server (`social/lib/permissions.ts`) and covered by tests.

## How it fits into the CRM (for developers)

| Part | Where | Notes |
|---|---|---|
| Pages | `app/dashboard/social/*` | inside the CRM dashboard layout (sidebar, top bar, CRM login + 2FA) |
| API | `app/api/social/*` | session, uploads, OAuth, cron, Meta data deletion |
| Public legal pages | `app/social-legal/[page]` | privacy, terms, data deletion (required by the platforms) |
| Code | `social/` | `lib` (permissions, adapters, scheduler, storage), `actions`, `components`, `prisma`, `tests`, `docs` |
| Database | Supabase, schema **`social`** | created by `supabase/migrations/20261104_social_posting.sql`; reached through Prisma with `SOCIAL_DATABASE_URL` |
| Media | Amazon S3 (`social-media/` folder, private bucket); Supabase Storage as fallback | browser uploads directly with a one-time signed link; server verifies the real file type; files are shown/shared via 7-day signed links |
| Scheduler | `/api/social/cron` | woken every minute by Supabase pg_cron (Settings → Scheduler); also runs after "Publish now" |
| Login | `/api/social/session` | verifies the CRM's Supabase token (aal2) and sets a signed `sp_session` cookie |

Changes to existing CRM files are minimal: a **Social Posting** link in `components/dashboard/nav.tsx` (and sign-out also ends the Social session), `social/**` added to `tailwind.config.ts`, new packages + `prisma generate` in `package.json`.

**Safety:** if `SOCIAL_DATABASE_URL` isn't set, the CRM builds and runs normally and the tab shows setup instructions instead of an error.

## Tests

```bash
npm run test:social
```

Permission rules, validation of every platform, encryption, session cookie and time-zone tests run immediately. The scheduler-locking (no double publish) and retry tests also need `TEST_DATABASE_URL` in `.env` pointing at a **throwaway** Postgres database (the tests wipe its `social` schema). Never point it at the real database.

## Dry-run vs live

`SOCIAL_PUBLISH_MODE` defaults to `dry-run`: everything works, but nothing is sent to the platforms ("Published (simulated)"). In dry-run, put `#simulate-error` or `#simulate-temporary-error` in a post's text to see failures and retries. Set it to `live` once the platform apps are set up.

## Limits

- Instagram: Business/Creator accounts linked to a Facebook Page only; JPG images only; Meta's limit of 100 API posts per account per day.
- Letting clients connect their own Facebook/Instagram requires Meta App Review + Business Verification; LinkedIn company pages need the Community Management API approval. Until then, people with a role on your Meta app (your team) can connect.
- LinkedIn logins expire after 60 days (Managers are warned a week before).
- Pinterest: new apps start in Trial access (sandbox); request Standard access to post publicly.
- Uploads up to 500 MB with S3.
- Not included on purpose: analytics, AI writing, video editing, link shortening, payments.
