import crypto from "node:crypto";

// Central place to read the Social Posting settings (environment variables).
// All of them start with SOCIAL_ (or the platform name) so they can never be
// confused with the CRM's own settings.

function get(name: string, fallback = ""): string {
  // Tolerate values pasted with quotes or spaces (e.g. "eu-north-1"), a very
  // common copy-paste slip in hosting panels.
  const v = (process.env[name] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return v === "" ? fallback : v;
}

/** Derives a stable secret from the CRM's Supabase service key when no explicit one is set. */
function derived(purpose: string): string {
  const base = get("SUPABASE_SERVICE_ROLE_KEY");
  return base ? crypto.createHmac("sha256", base).update(`social-posting:${purpose}`).digest("hex") : "";
}

export const env = {
  /** Public https address of the CRM, used for OAuth redirects. */
  get appUrl() {
    const explicit = get("SOCIAL_APP_URL");
    if (explicit) return explicit.replace(/\/+$/, "");
    const vercel = get("VERCEL_PROJECT_PRODUCTION_URL");
    return vercel ? `https://${vercel}` : "http://localhost:3000";
  },
  get databaseConfigured() {
    return Boolean(get("SOCIAL_DATABASE_URL"));
  },
  get publishMode(): "dry-run" | "live" {
    return get("SOCIAL_PUBLISH_MODE", "dry-run") === "live" ? "live" : "dry-run";
  },
  /** 64 hex chars. Falls back to a key derived from the Supabase service key. */
  get encryptionKey() {
    return get("SOCIAL_TOKEN_ENCRYPTION_KEY") || derived("token-encryption");
  },
  get sessionSecret() {
    return get("SOCIAL_SESSION_SECRET") || derived("session");
  },
  get supabaseUrl() {
    return get("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
  },
  get supabaseServiceKey() {
    return get("SUPABASE_SERVICE_ROLE_KEY");
  },
  get storageBucket() {
    return get("SOCIAL_STORAGE_BUCKET", "social-media");
  },
  // Amazon S3 for images/videos (server-only: never use NEXT_PUBLIC_ for these).
  get s3Bucket() {
    return get("SOCIAL_S3_BUCKET");
  },
  get s3Region() {
    return get("SOCIAL_S3_REGION");
  },
  get s3AccessKeyId() {
    return get("SOCIAL_S3_ACCESS_KEY_ID");
  },
  get s3SecretAccessKey() {
    return get("SOCIAL_S3_SECRET_ACCESS_KEY");
  },
  /** Max upload size: 50 MB on Supabase's free plan; S3 handles much more. */
  get maxUploadMb() {
    const s3 = Boolean(get("SOCIAL_S3_BUCKET") && get("SOCIAL_S3_ACCESS_KEY_ID"));
    return Number(get("SOCIAL_MAX_UPLOAD_MB", s3 ? "500" : "50"));
  },
  get publishGapSeconds() {
    return Number(get("SOCIAL_PUBLISH_MIN_GAP_SECONDS", "20"));
  },
  get contactEmail() {
    return get("SOCIAL_CONTACT_EMAIL", "the agency's contact email");
  },
  // Meta (Facebook + Instagram)
  get metaAppId() {
    return get("META_APP_ID");
  },
  get metaAppSecret() {
    return get("META_APP_SECRET");
  },
  get metaGraphVersion() {
    return get("META_GRAPH_VERSION", "v23.0");
  },
  // LinkedIn
  get linkedinClientId() {
    return get("LINKEDIN_CLIENT_ID");
  },
  get linkedinClientSecret() {
    return get("LINKEDIN_CLIENT_SECRET");
  },
  // Company-page posting may need its own LinkedIn app (Community Management API).
  get linkedinOrgClientId() {
    return get("LINKEDIN_ORG_CLIENT_ID", get("LINKEDIN_CLIENT_ID"));
  },
  get linkedinOrgClientSecret() {
    return get("LINKEDIN_ORG_CLIENT_SECRET", get("LINKEDIN_CLIENT_SECRET"));
  },
  get linkedinApiVersion() {
    return get("LINKEDIN_API_VERSION", "202509");
  },
  get linkedinOrgEnabled() {
    return get("LINKEDIN_ORG_POSTING", "false") === "true";
  },
  // Pinterest
  get pinterestClientId() {
    return get("PINTEREST_APP_ID");
  },
  get pinterestClientSecret() {
    return get("PINTEREST_APP_SECRET");
  },
};

export function redirectUri(platform: string) {
  return `${env.appUrl}/api/social/oauth/${platform.toLowerCase()}/callback`;
}

/** Where the module lives inside the CRM. */
export const BASE = "/dashboard/social";
