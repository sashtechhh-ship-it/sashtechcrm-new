ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_platform_check;
ALTER TABLE public.sites ADD CONSTRAINT sites_platform_check CHECK (platform IN ('wordpress','nextjs','webflow','other'));
CREATE TABLE IF NOT EXISTS public.site_webflow_settings (
 site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
 webflow_site_id text NOT NULL CHECK (webflow_site_id ~ '^[a-f0-9]{24}$'),
 encrypted_secret text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.site_webflow_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_webflow_settings FROM anon, authenticated;
GRANT ALL ON public.site_webflow_settings TO service_role;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS webflow_submission_id text;
CREATE UNIQUE INDEX IF NOT EXISTS leads_webflow_submission_unique ON public.leads(site_id,webflow_submission_id) WHERE webflow_submission_id IS NOT NULL;
