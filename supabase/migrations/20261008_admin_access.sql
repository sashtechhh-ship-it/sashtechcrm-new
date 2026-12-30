-- Run once in Supabase SQL Editor. Existing leads/sites/traffic remain intact.
CREATE TABLE IF NOT EXISTS public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 email text UNIQUE NOT NULL,
 role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
 full_name text
);
CREATE TABLE IF NOT EXISTS public.user_site_access (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
 UNIQUE(user_id,site_id)
);
INSERT INTO public.profiles(id,email,role)
SELECT id,lower(email),'user' FROM auth.users WHERE email IS NOT NULL
ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email;
-- Only the designated existing login is promoted.
UPDATE public.profiles SET role='admin' WHERE lower(email)='traheel05@gmail.com';
CREATE OR REPLACE FUNCTION public.is_crm_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin');
$$;
REVOKE ALL ON FUNCTION public.is_crm_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_crm_admin() TO authenticated;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_site_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Profiles visible to self or admin" ON public.profiles;
CREATE POLICY "Profiles visible to self or admin" ON public.profiles FOR SELECT TO authenticated USING (id=auth.uid() OR (SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "Admin manages profiles" ON public.profiles;
CREATE POLICY "Admin manages profiles" ON public.profiles FOR ALL TO authenticated USING ((SELECT public.is_crm_admin())) WITH CHECK ((SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "Access visible to assignee or admin" ON public.user_site_access;
CREATE POLICY "Access visible to assignee or admin" ON public.user_site_access FOR SELECT TO authenticated USING (user_id=auth.uid() OR (SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "Admin manages assignments" ON public.user_site_access;
CREATE POLICY "Admin manages assignments" ON public.user_site_access FOR ALL TO authenticated USING ((SELECT public.is_crm_admin())) WITH CHECK ((SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "CRM admins view sites" ON public.sites;
CREATE POLICY "CRM admins view sites" ON public.sites FOR SELECT TO authenticated USING ((SELECT public.is_crm_admin()) OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.site_id=sites.id AND a.user_id=auth.uid()));
DROP POLICY IF EXISTS "CRM admins insert sites" ON public.sites;
CREATE POLICY "CRM admins insert sites" ON public.sites FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "CRM admins update sites" ON public.sites;
CREATE POLICY "CRM admins update sites" ON public.sites FOR UPDATE TO authenticated USING ((SELECT public.is_crm_admin())) WITH CHECK ((SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "CRM admins delete sites" ON public.sites;
CREATE POLICY "CRM admins delete sites" ON public.sites FOR DELETE TO authenticated USING ((SELECT public.is_crm_admin()));
DROP POLICY IF EXISTS "CRM readers view leads" ON public.leads;
CREATE POLICY "CRM readers view leads" ON public.leads FOR SELECT TO authenticated USING ((SELECT public.is_crm_admin()) OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.site_id=leads.site_id AND a.user_id=auth.uid()));
DROP POLICY IF EXISTS "CRM readers view traffic" ON public.traffic;
CREATE POLICY "CRM readers view traffic" ON public.traffic FOR SELECT TO authenticated USING ((SELECT public.is_crm_admin()) OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.site_id=traffic.site_id AND a.user_id=auth.uid()));
