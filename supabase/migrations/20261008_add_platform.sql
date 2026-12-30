ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'wordpress';
ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_platform_check;
ALTER TABLE public.sites ADD CONSTRAINT sites_platform_check CHECK (platform IN ('wordpress','nextjs','other'));
