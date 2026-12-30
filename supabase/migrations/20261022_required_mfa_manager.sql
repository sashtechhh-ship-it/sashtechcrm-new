-- Apply after all existing migrations. All CRM accounts must enroll TOTP.
BEGIN;
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.profiles'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ '\mrole\M' LOOP
 EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $$;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK(role IN ('admin','user','manager'));
CREATE OR REPLACE FUNCTION public.is_crm_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin');
$$;
CREATE OR REPLACE FUNCTION public.can_read_crm_site(p_site uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND (public.is_crm_admin() OR EXISTS(SELECT 1 FROM public.user_site_access WHERE site_id=p_site AND user_id=auth.uid()));
$$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','sites','leads','traffic','user_site_access','booking_pages','booking_requests','site_email_settings','site_webflow_settings','google_calendar_connection','google_oauth_states','lead_read_receipts'] LOOP
 IF to_regclass('public.'||t) IS NOT NULL THEN
 EXECUTE format('DROP POLICY IF EXISTS secure_require_mfa ON public.%I',t);
 EXECUTE format('CREATE POLICY secure_require_mfa ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select auth.jwt()->>''aal'') = ''aal2'') WITH CHECK ((select auth.jwt()->>''aal'') = ''aal2'')',t);
 END IF; END LOOP;
END $$;
COMMIT;
