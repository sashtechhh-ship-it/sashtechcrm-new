// Plain-English starting drafts for the public pages that Meta, LinkedIn and X
// ask for during app review. Admins can edit them in Settings → Legal pages.
// {APP_NAME} and {CONTACT_EMAIL} are replaced when the page is shown.
// These are drafts, not legal advice: have them checked for your country.

export const DEFAULT_PRIVACY = `# Privacy Policy

{APP_NAME} is a social media scheduling tool used by our agency team to prepare and publish posts on behalf of the brands we work with.

# What we collect
- Team member accounts: name, email address and a securely hashed password.
- Connected social accounts: the account or page name, profile picture, platform ID, and the access tokens the platform gives us when you click "Connect". Tokens are encrypted before they are stored.
- Content you create: post text, images and videos you upload, schedules and approval comments.
- An activity log of actions taken in the tool (for example "post approved").

# How we use it
We use this information only to let the team create, approve, schedule and publish posts to the social accounts that were connected, and to show whether publishing succeeded. We do not sell data, show ads, or use the data for any other purpose.

# Data from social platforms
When you connect a Facebook Page, Instagram account, LinkedIn profile or page, or X account, we receive only the permissions you approve in the platform's own window. We use them only to publish the posts you schedule and to post an optional first comment. You can disconnect an account at any time in the tool, and you can also remove the app's access in the platform's own settings.

# Storage and security
Data is stored on our own server. Access tokens are encrypted (AES-256). Uploaded media is stored with random, unguessable file names so the platforms can fetch it when publishing.

# Retention and deletion
We keep data while the brand is a client of ours. To delete your data, see our Data Deletion Instructions page or contact us at {CONTACT_EMAIL}.

# Contact
Questions: {CONTACT_EMAIL}`;

export const DEFAULT_TERMS = `# Terms of Service

These terms apply to {APP_NAME}, a tool operated by our agency for scheduling and publishing social media posts.

# Who may use it
Only people invited by an administrator may use the tool. You are responsible for keeping your password private.

# Your content
You (or the brand you work for) own the content you create. You confirm you have the right to publish it and that it follows each social platform's own rules and terms.

# Connected accounts
By connecting a social account you allow the tool to publish the posts you or your team schedule on that account. You can disconnect it at any time.

# No guarantee
We work hard to publish every post on time, but social platforms can reject, delay or remove posts. The tool is provided "as is", and we are not liable for posts that fail or for decisions made by the platforms.

# Changes
We may update these terms. The latest version is always on this page.

# Contact
{CONTACT_EMAIL}`;

export const DEFAULT_DATA_DELETION = `# Data Deletion Instructions

You can ask us to delete the data {APP_NAME} holds about you or your connected social accounts at any time.

# Remove a connected account yourself
1. Log in to {APP_NAME} and open Accounts.
2. Click "Disconnect" next to the account. Its access tokens are deleted immediately.

# Remove access from Facebook or Instagram
1. On Facebook go to Settings & privacy → Settings → Business integrations (or Apps and websites).
2. Find {APP_NAME} and click Remove.
Facebook then tells us automatically, and we delete the connected account data. You will receive a confirmation code you can check on this page.

# Ask us to delete everything
Email {CONTACT_EMAIL} with the subject "Data deletion request" and tell us which account or brand it is about. We will delete the data within 30 days and confirm by email.`;
