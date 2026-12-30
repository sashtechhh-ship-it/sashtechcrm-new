-- Read-only deployment verification: every failed assertion raises an exception.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sites','leads','traffic','profiles','user_site_access','booking_pages','booking_requests','site_email_settings','site_webflow_settings','google_calendar_connection','google_oauth_states','api_rate_limits','crm_attendance']
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN RAISE EXCEPTION 'RLS missing: %',t; END IF;
  IF has_table_privilege('anon','public.'||t,'SELECT') THEN RAISE EXCEPTION 'Anonymous SELECT granted: %',t; END IF;
  IF has_table_privilege('authenticated','public.'||t,'TRUNCATE') THEN RAISE EXCEPTION 'Client TRUNCATE granted: %',t; END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['site_email_settings','site_webflow_settings','google_calendar_connection','google_oauth_states','api_rate_limits']
 LOOP
  IF has_table_privilege('authenticated','public.'||t,'SELECT') THEN RAISE EXCEPTION 'Client secret access: %',t; END IF;
 END LOOP;
 IF has_function_privilege('authenticated','public.submit_booking(uuid,timestamptz,text,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Public booking RPC exposed'; END IF;
 IF has_function_privilege('anon','public.consume_api_rate_limit(text,integer)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous rate-limit RPC exposed'; END IF;
 IF has_function_privilege('authenticated','public.crm_clock_in(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.crm_clock_out(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Attendance clock RPC exposed to clients'; END IF;
 IF has_function_privilege('anon','public.crm_clock_in(uuid)','EXECUTE') OR has_function_privilege('anon','public.crm_clock_out(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Attendance clock RPC exposed to anonymous users'; END IF;
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN ('sites','leads','profiles','traffic','user_site_access') AND policyname NOT LIKE 'secure_%') THEN RAISE EXCEPTION 'Unexpected CRM access policy'; END IF;
END $$;
