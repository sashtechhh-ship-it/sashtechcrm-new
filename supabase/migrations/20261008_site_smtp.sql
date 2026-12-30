CREATE TABLE public.site_email_settings (
 site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
 encrypted_config text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.site_email_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_email_settings FROM anon, authenticated;
GRANT ALL ON public.site_email_settings TO service_role;
