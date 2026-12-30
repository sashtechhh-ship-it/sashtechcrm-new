-- Apply after all existing CRM migrations. Transactional; no lead data is deleted.
BEGIN;
-- Remove permissive legacy policies: multiple permissive policies combine with OR.
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT schemaname,tablename,policyname FROM pg_policies WHERE schemaname='public' AND tablename IN ('sites','leads','traffic','profiles','user_site_access','booking_pages','booking_requests','site_email_settings','site_webflow_settings','google_calendar_connection','google_oauth_states')
 LOOP EXECUTE format('DROP POLICY %I ON %I.%I',p.policyname,p.schemaname,p.tablename); END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.can_read_crm_site(p_site uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.is_crm_admin() OR EXISTS(SELECT 1 FROM public.user_site_access WHERE site_id=p_site AND user_id=auth.uid());
$$;
REVOKE ALL ON FUNCTION public.can_read_crm_site(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_crm_site(uuid) TO authenticated;
CREATE POLICY secure_profiles_read ON public.profiles FOR SELECT TO authenticated USING(id=auth.uid() OR public.is_crm_admin());
CREATE POLICY secure_profiles_admin ON public.profiles FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
CREATE POLICY secure_assignments_read ON public.user_site_access FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.is_crm_admin());
CREATE POLICY secure_assignments_admin ON public.user_site_access FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
-- Raw sites includes API keys, so only admins may query it directly.
CREATE POLICY secure_sites_admin ON public.sites FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
CREATE POLICY secure_leads_read ON public.leads FOR SELECT TO authenticated USING(public.can_read_crm_site(site_id));
CREATE POLICY secure_leads_admin ON public.leads FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
CREATE POLICY secure_traffic_read ON public.traffic FOR SELECT TO authenticated USING(public.can_read_crm_site(site_id));
CREATE POLICY secure_traffic_admin ON public.traffic FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
CREATE POLICY secure_booking_pages_admin ON public.booking_pages FOR ALL TO authenticated USING(public.is_crm_admin()) WITH CHECK(public.is_crm_admin());
CREATE POLICY secure_booking_requests_admin ON public.booking_requests FOR SELECT TO authenticated USING(public.is_crm_admin());
-- This deliberate owner-executed view enforces access explicitly and masks keys.
CREATE OR REPLACE VIEW public.site_dashboard WITH (security_barrier=true) AS
 SELECT s.id,s.user_id,s.site_url,CASE WHEN public.is_crm_admin() THEN s.api_key ELSE '' END AS api_key,
 s.ga4_property_id,s.lead_value,s.created_at,s.platform FROM public.sites s
 WHERE auth.uid() IS NOT NULL AND public.can_read_crm_site(s.id);
REVOKE ALL ON public.site_dashboard FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.site_dashboard TO authenticated;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sites','leads','traffic','profiles','user_site_access','booking_pages','booking_requests','site_email_settings','site_webflow_settings','google_calendar_connection','google_oauth_states']
 LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sites,public.leads,public.traffic,public.profiles,public.user_site_access,public.booking_pages TO authenticated;
GRANT SELECT ON public.booking_requests TO authenticated;
REVOKE ALL ON public.site_email_settings,public.site_webflow_settings,public.google_calendar_connection,public.google_oauth_states FROM PUBLIC,authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) TO service_role;
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
 key_hash text PRIMARY KEY,
 window_start timestamptz NOT NULL,
 hits integer NOT NULL
);
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.api_rate_limits TO service_role;
CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(p_key text,p_limit integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; w timestamptz:=date_trunc('minute',clock_timestamp());
BEGIN
 IF length(p_key)<>64 OR p_limit NOT BETWEEN 1 AND 1000 THEN RETURN false; END IF;
 DELETE FROM public.api_rate_limits WHERE window_start < w - interval '1 day';
 INSERT INTO public.api_rate_limits(key_hash,window_start,hits) VALUES(p_key,w,1)
 ON CONFLICT(key_hash) DO UPDATE SET window_start=w,hits=CASE WHEN api_rate_limits.window_start=w THEN least(api_rate_limits.hits+1,p_limit+1) ELSE 1 END
 RETURNING hits INTO n;
 RETURN n<=p_limit;
END $$;
REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(text,integer) TO service_role;
COMMIT;
