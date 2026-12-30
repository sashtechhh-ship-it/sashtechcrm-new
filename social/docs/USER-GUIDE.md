# User guide

Social Posting is the **Social Posting** item in the CRM sidebar. You use your normal CRM login; there's no separate password. A short guide for each role: Every time in the tool is shown in the **brand's timezone**, with a label like "(GMT)" or "(EST)" next to it.

**The Social Posting header:** tabs (Calendar, Posts, Compose…), the **brand switcher** (which client you're working on) and the **bell** (notifications).

**Post statuses:**
Draft → Pending approval → Scheduled → Publishing → **Published** (or *Partly published* / *Failed*), plus *Rejected* when a Manager sends it back.

---

## Editor: writing posts

**Daily workflow**
1. Pick the brand in the brand switcher → **Compose**.
2. Tick the accounts to post to.
3. Write the text. Want a different version for one platform (e.g. Pinterest)? Click its tab above the text box and write it there. Empty tabs use the main text.
4. Watch the coloured **character counters**. Red means too long for that platform.
5. **Upload** images (JPG/PNG) or a video (MP4), or **Choose from library**. Several images = a carousel. Drag thumbnails (or use the arrows) to change the order.
6. If anything breaks a platform's rules (e.g. a PNG for Instagram, wrong image shape), a yellow box tells you exactly what to fix. You can't submit until it's fixed. The tool never edits your media; it only checks it.
7. Optional: a **first comment** (posted right after publishing on Facebook, Instagram, LinkedIn).
8. Optional: suggest a **date and time**.
9. Click **Submit for approval**. Or **Save draft** to finish later.

**After submitting:** the bell tells you when it's **approved** or **rejected**. A rejected post shows the Manager's comment at the top. Open it (**Posts** → the post → **Edit**), change it, and submit again.

If your brand has *"Editors can publish without approval"* switched on, you'll see **Schedule**, **Add to queue** and **Publish now** instead of *Submit for approval*.

---

## Manager: running brands

Everything an Editor can do, plus:

**Approvals** tab (the number shows how many are waiting)
- Read the post, then choose *When should it go out?* (the proposed time, a time you pick, the next queue slot, or now) → **Approve**.
- Want to tweak it first? **Edit before approving**, then click **Approve & schedule** / **Approve & publish now** in the composer.
- **Reject** needs a comment that tells the author what to change.

**Overview** (the first tab): a getting-started checklist, numbers for the week, what's coming up and what needs your attention.

**Accounts**
- **Connect** for the brand: **Facebook & Instagram** (one login connects the Pages and their linked Instagram accounts), **LinkedIn**, **Pinterest** (pick boards).
- **Send connect link to client**: creates a private link for this brand. Send it to the client; they log in to their own accounts and pick what to connect, without a CRM login or sharing passwords. You get a notification. Cancel links anytime under "Active client links".
- A red **Needs reconnect** badge means the platform login expired or was removed. Click **Reconnect**. You also get a bell notification (LinkedIn: a week in advance).
- **Queue times** (under each account): add weekly times (e.g. Mon 09:00, Wed 13:00). **Add to queue** in the composer puts a post into the next free slot.

**When something fails**
- The bell tells you. Open the post: each account shows its own result and the reason in plain English.
- **Retry** sends it again (use it for temporary problems).
- **Fix & reschedule** reopens the post for editing. If some accounts already succeeded, it creates a new draft with only the failed accounts, so nothing is posted twice.
- The tool retries temporary problems (platform busy, network) by itself up to 3 times.

**Calendar:** month / week / day. Drag a post to another day (or hour in week/day view) to reschedule it. Published posts can't be moved.

**Team:** add Editors and Viewers to your brands (use the email of their CRM login), deactivate people who leave.

**Settings:** the brand's timezone, logo, and the *Editors can publish without approval* switch (off = everything goes through you).

**Activity:** a read-only history of who did what in your brands.

---

## Admin: the whole tool

Everything a Manager can do, for **all** brands, plus:
- **Settings → Brands:** create brands, archive old clients (their scheduled posts pause and go back to drafts; restore anytime).
- **Settings → App settings:** tool name, default timezone, whether Managers may create brands.
- **Settings → Legal pages:** edit the Privacy Policy, Terms and Data Deletion texts the platforms require.
- **Team:** create Managers and Admins, assign brands, deactivate. (There's always at least one active Admin.) CRM admins automatically get Social Admin access the first time they open the tab.
- **Settings → Scheduler:** the one-time Supabase snippet that makes scheduled posts go out every minute.
- **All brands** in the brand switcher: one calendar and post list across every client.

---

## Viewer: read-only

Pick the brand in the brand switcher and use **Calendar** and **Posts** to see what's planned and what went out. Click a post for details and links to the live posts. You can't change anything.

---

## Everyone
- Your password and two-factor login are the CRM's (CRM → Change password).
- **Deleting a published post** in the tool only removes it from the tool. It stays live on Facebook, Instagram, LinkedIn or Pinterest; delete it there if needed.
