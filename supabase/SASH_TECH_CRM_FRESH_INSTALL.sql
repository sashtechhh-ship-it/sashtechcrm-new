-- Sash Tech Digital CRM: fresh Supabase bootstrap (one-time SQL Editor install)
--
-- Before running: create the owner account in Supabase Authentication, then
-- replace the owner-email placeholder in phase 1 with the account's exact email.
-- Run this entire file once in the new project's SQL Editor.
-- This creates the current CRM schema; it does not migrate rows from an old project.
-- The obsolete 20261022 role migration is omitted; the later access migrations
-- below define current roles and enforce MFA.
-- Keep service-role and database credentials out of browser/client code.

-- -----------------------------------------------------------------------------
-- Source migration: 20251127140014_create_seo_dashboard_tables.sql
-- -----------------------------------------------------------------------------
-- SEO Dashboard Database Schema
-- 
-- 1. New Tables
--    - sites: Store client WordPress sites with API keys and GA4 integration
--    - leads: Track form submissions and phone calls from client sites
--    - traffic: Store monthly organic traffic data from GA4
-- 
-- 2. Security
--    - RLS enabled on all tables
--    - Users can only access their own sites and related data

CREATE TABLE IF NOT EXISTS sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  site_url text NOT NULL,
  api_key text UNIQUE NOT NULL,
  ga4_property_id text,
  lead_value numeric DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid REFERENCES sites(id) ON DELETE CASCADE NOT NULL,
  type text NOT NULL CHECK (type IN ('form', 'call')),
  source text DEFAULT 'organic',
  data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS traffic (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid REFERENCES sites(id) ON DELETE CASCADE NOT NULL,
  organic_visits integer DEFAULT 0,
  month date NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(site_id, month)
);

ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE traffic ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own sites"
  ON sites FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own sites"
  ON sites FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own sites"
  ON sites FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own sites"
  ON sites FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view leads for own sites"
  ON leads FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = leads.site_id
      AND sites.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can view traffic for own sites"
  ON traffic FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = traffic.site_id
      AND sites.user_id = auth.uid()
    )
  );

CREATE INDEX IF NOT EXISTS idx_sites_user_id ON sites(user_id);
CREATE INDEX IF NOT EXISTS idx_sites_api_key ON sites(api_key);
CREATE INDEX IF NOT EXISTS idx_leads_site_id ON leads(site_id);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_traffic_site_id ON traffic(site_id);
CREATE INDEX IF NOT EXISTS idx_traffic_month ON traffic(month);

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_admin_access.sql
-- -----------------------------------------------------------------------------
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
-- The owner is provisioned by the Super Admin setup below.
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

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_add_platform.sql
-- -----------------------------------------------------------------------------
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'wordpress';
ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_platform_check;
ALTER TABLE public.sites ADD CONSTRAINT sites_platform_check CHECK (platform IN ('wordpress','nextjs','other'));

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_booking_pages.sql
-- -----------------------------------------------------------------------------
-- Run in the CRM Supabase SQL Editor after the admin access migration.
CREATE TABLE public.booking_pages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
 description text NOT NULL DEFAULT '',
 logo_url text NOT NULL DEFAULT '',
 duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
 time_zone text NOT NULL DEFAULT 'UTC',
 show_timezone boolean NOT NULL DEFAULT true,
 slots jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(slots) = 'array'),
 published boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.booking_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 page_id uuid NOT NULL REFERENCES public.booking_pages(id) ON DELETE CASCADE,
 starts_at timestamptz NOT NULL,
 email text NOT NULL,
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending','sent','failed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(page_id, starts_at)
);
ALTER TABLE public.booking_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage booking pages" ON public.booking_pages FOR ALL TO authenticated
 USING ((SELECT public.is_crm_admin())) WITH CHECK ((SELECT public.is_crm_admin()));
CREATE POLICY "Admins read booking requests" ON public.booking_requests FOR SELECT TO authenticated
 USING ((SELECT public.is_crm_admin()));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.booking_pages TO authenticated;
GRANT SELECT ON public.booking_requests TO authenticated;
CREATE OR REPLACE FUNCTION public.submit_booking(
 p_page_id uuid, p_starts_at timestamptz, p_name text, p_email text, p_notes text, p_time_zone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE page public.booking_pages; new_lead uuid; new_booking uuid;
BEGIN
 SELECT * INTO page FROM public.booking_pages WHERE id=p_page_id AND published=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking page unavailable'; END IF;
 IF p_starts_at <= now() OR p_starts_at>now()+interval '60 days'
 OR extract(isodow FROM p_starts_at AT TIME ZONE page.time_zone) NOT BETWEEN 1 AND 5
 OR (p_starts_at AT TIME ZONE page.time_zone)::time < time '09:00'
 OR ((p_starts_at AT TIME ZONE page.time_zone) + make_interval(mins=>page.duration_minutes)) > date_trunc('day',p_starts_at AT TIME ZONE page.time_zone) + interval '21 hours'
 OR (p_starts_at AT TIME ZONE page.time_zone)::time >= time '21:00'
 OR extract(second FROM p_starts_at) <> 0
 OR mod((extract(hour FROM p_starts_at AT TIME ZONE page.time_zone)::integer*60+extract(minute FROM p_starts_at AT TIME ZONE page.time_zone)::integer)-540,page.duration_minutes)<>0
 THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_requests WHERE page_id=p_page_id AND starts_at=p_starts_at) THEN
  RAISE EXCEPTION 'Slot unavailable';
 END IF;
 IF (SELECT count(*) FROM public.booking_requests WHERE page_id=p_page_id AND email=p_email AND created_at>now()-interval '1 hour') >= 5 THEN
  RAISE EXCEPTION 'Too many requests';
 END IF;
 INSERT INTO public.leads(site_id,type,source,data) VALUES (
  page.site_id,'form','crm-schedule-form',
  jsonb_build_object('form_type','schedule','form_title',page.title,'fields',
   jsonb_build_object('name',p_name,'email',p_email,'message',p_notes,'meeting',page.title,'startsAt',p_starts_at,'timeZone',p_time_zone,'durationMinutes',page.duration_minutes))
 ) RETURNING id INTO new_lead;
 INSERT INTO public.booking_requests(page_id,starts_at,email,lead_id)
 VALUES(p_page_id,p_starts_at,p_email,new_lead) RETURNING id INTO new_booking;
 RETURN new_booking;
END; $$;
REVOKE ALL ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) TO service_role;

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_booking_shadow_color.sql
-- -----------------------------------------------------------------------------
ALTER TABLE public.booking_pages ADD COLUMN IF NOT EXISTS shadow_color text NOT NULL DEFAULT '#8051d8'
 CHECK (shadow_color ~ '^#[0-9a-fA-F]{6}$');

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_booking_utc_default.sql
-- -----------------------------------------------------------------------------
ALTER TABLE public.booking_pages ALTER COLUMN time_zone SET DEFAULT 'UTC';

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_booking_weekday_hours.sql
-- -----------------------------------------------------------------------------
-- Run after the booking pages migration to enable weekday 9 AM–9 PM schedules.
CREATE OR REPLACE FUNCTION public.submit_booking(
 p_page_id uuid, p_starts_at timestamptz, p_name text, p_email text, p_notes text, p_time_zone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE page public.booking_pages; new_lead uuid; new_booking uuid;
BEGIN
 SELECT * INTO page FROM public.booking_pages WHERE id=p_page_id AND published=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking page unavailable'; END IF;
 IF p_starts_at <= now() OR p_starts_at>now()+interval '60 days'
 OR extract(isodow FROM p_starts_at AT TIME ZONE page.time_zone) NOT BETWEEN 1 AND 5
 OR (p_starts_at AT TIME ZONE page.time_zone)::time < time '09:00'
 OR ((p_starts_at AT TIME ZONE page.time_zone) + make_interval(mins=>page.duration_minutes)) > date_trunc('day',p_starts_at AT TIME ZONE page.time_zone) + interval '21 hours'
 OR (p_starts_at AT TIME ZONE page.time_zone)::time >= time '21:00'
 OR extract(second FROM p_starts_at) <> 0
 OR mod((extract(hour FROM p_starts_at AT TIME ZONE page.time_zone)::integer*60+extract(minute FROM p_starts_at AT TIME ZONE page.time_zone)::integer)-540,page.duration_minutes)<>0
 THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_requests WHERE page_id=p_page_id AND starts_at=p_starts_at) THEN
  RAISE EXCEPTION 'Slot unavailable';
 END IF;
 IF (SELECT count(*) FROM public.booking_requests WHERE page_id=p_page_id AND email=p_email AND created_at>now()-interval '1 hour') >= 5 THEN
  RAISE EXCEPTION 'Too many requests';
 END IF;
 INSERT INTO public.leads(site_id,type,source,data) VALUES (
  page.site_id,'form','crm-schedule-form',
  jsonb_build_object('form_type','schedule','form_title',page.title,'fields',
   jsonb_build_object('name',p_name,'email',p_email,'message',p_notes,'meeting',page.title,'startsAt',p_starts_at,'timeZone',p_time_zone,'durationMinutes',page.duration_minutes))
 ) RETURNING id INTO new_lead;
 INSERT INTO public.booking_requests(page_id,starts_at,email,lead_id)
 VALUES(p_page_id,p_starts_at,p_email,new_lead) RETURNING id INTO new_booking;
 RETURN new_booking;
END; $$;
REVOKE ALL ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) TO service_role;

-- -----------------------------------------------------------------------------
-- Source migration: 20261008_site_smtp.sql
-- -----------------------------------------------------------------------------
CREATE TABLE public.site_email_settings (
 site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
 encrypted_config text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.site_email_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_email_settings FROM anon, authenticated;
GRANT ALL ON public.site_email_settings TO service_role;

-- -----------------------------------------------------------------------------
-- Source migration: 20261009_google_calendar.sql
-- -----------------------------------------------------------------------------
CREATE TABLE public.google_calendar_connection (
 id text PRIMARY KEY CHECK (id='shared'), email text NOT NULL, encrypted_token text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.google_oauth_states (
 state_hash text PRIMARY KEY, admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL
);
ALTER TABLE public.google_calendar_connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.google_calendar_connection,public.google_oauth_states FROM anon,authenticated;
GRANT ALL ON public.google_calendar_connection,public.google_oauth_states TO service_role;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS google_event_id text;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS meet_url text;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS calendar_status text NOT NULL DEFAULT 'pending';

-- -----------------------------------------------------------------------------
-- Source migration: 20261009_webflow.sql
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Source migration: 20261009_security_hardening.sql
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Source migration: 20261013_manual_meeting_links.sql
-- -----------------------------------------------------------------------------
-- Apply in Supabase SQL Editor before deploying the manual meeting-link flow.
-- Existing bookings/leads are preserved.
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_locked_at timestamptz;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_customer_sent_at timestamptz;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_admin_sent_at timestamptz;

-- -----------------------------------------------------------------------------
-- Source migration: 20261014_lead_read_receipts.sql
-- -----------------------------------------------------------------------------
-- Apply once before deploying unread lead notifications. No leads are deleted.
BEGIN;
-- Backfill only at first installation; rerunning never marks new leads read.
DO $$ BEGIN
 IF to_regclass('public.lead_read_receipts') IS NULL THEN
CREATE TABLE public.lead_read_receipts (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,lead_id)
);
INSERT INTO public.lead_read_receipts(user_id,lead_id)
 SELECT p.id,l.id FROM public.profiles p JOIN public.leads l
 ON p.role='admin' OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.user_id=p.id AND a.site_id=l.site_id)
 WHERE l.created_at < transaction_timestamp()
 ON CONFLICT DO NOTHING;
 END IF;
END $$;
ALTER TABLE public.lead_read_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_read_receipts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.lead_read_receipts TO authenticated;
GRANT ALL ON public.lead_read_receipts TO service_role;
DROP POLICY IF EXISTS own_lead_receipts_read ON public.lead_read_receipts;
CREATE POLICY own_lead_receipts_read ON public.lead_read_receipts FOR SELECT TO authenticated
 USING(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DROP POLICY IF EXISTS own_lead_receipts_insert ON public.lead_read_receipts;
CREATE POLICY own_lead_receipts_insert ON public.lead_read_receipts FOR INSERT TO authenticated
 WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime')
 AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='leads')
 THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.leads; END IF;
END $$;
COMMIT;

-- -----------------------------------------------------------------------------
-- Source migration: 20261015_booking_layout_style.sql
-- -----------------------------------------------------------------------------
-- Existing booking pages retain the horizontal layout.
BEGIN;
ALTER TABLE public.booking_pages
 ADD COLUMN IF NOT EXISTS layout_style text NOT NULL DEFAULT 'horizontal'
 CHECK (layout_style IN ('horizontal', 'vertical'));
COMMIT;

-- -----------------------------------------------------------------------------
-- Source migration: 20261218_phase1_access_and_leads.sql
-- -----------------------------------------------------------------------------
-- Phase 1: Super Admin protection, staff roles and permissions, website-level and
-- lead-level access, lead management fields, lead notes and activity, audit log.
--
-- Run once in the Supabase SQL Editor, after all earlier migrations.
-- Transactional and re-runnable. Nothing is deleted: no leads, websites, meetings
-- or accounts are removed. Former client and manager accounts are suspended, not
-- deleted.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Profiles: Super Admin flag, staff roles, status, permissions
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS job_title text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.profiles'::regclass AND contype='c'
  AND (pg_get_constraintdef(oid) ~ '\mrole\M' OR pg_get_constraintdef(oid) ~ '\mstatus\M' OR pg_get_constraintdef(oid) ~ '\mpermissions\M') LOOP
  EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $$;
-- 'user' is kept only for former client accounts; it never grants access.
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin','manager','sales','support','custom','user'));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_status_check CHECK (status IN ('active','suspended'));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_permissions_check CHECK (jsonb_typeof(permissions)='object');
ALTER TABLE public.profiles ADD CONSTRAINT profiles_super_admin_role_check CHECK (NOT is_super_admin OR role='admin');

-- Full access, used for existing administrators so nothing changes for them.
CREATE OR REPLACE FUNCTION public.crm_full_permissions() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT '{"sites":"all","leads":{"scope":"all","unassigned":true,"tags":[]},"modules":{"overview":["view"],"leads":["view","create","edit","delete","assign","export"],"meetings":["view","manage"],"websites":["view","manage"],"users":["view","manage"],"social":["access"],"activity":["view"]}}'::jsonb;
$$;

-- One-time data changes are recorded here so running this file again never
-- overwrites access the Super Admin has changed since.
CREATE TABLE IF NOT EXISTS public.crm_schema_versions (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.crm_schema_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_schema_versions FROM PUBLIC,anon,authenticated;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.crm_schema_versions WHERE version='20261218_phase1_profiles') THEN
  -- Existing administrators keep full access.
  UPDATE public.profiles SET permissions=public.crm_full_permissions() WHERE role='admin';
  -- Client access is retired: former client and manager accounts are suspended
  -- (kept, so the Super Admin can review and delete them).
  UPDATE public.profiles SET status='suspended', role='user' WHERE role IN ('user','manager');
  INSERT INTO public.crm_schema_versions(version) VALUES('20261218_phase1_profiles');
 END IF;
END $$;

-- The business owner's account is the protected Super Admin (until one exists).
INSERT INTO public.profiles(id,email,role)
SELECT id,lower(email),'user' FROM auth.users WHERE lower(email)='traheel05@gmail.com'
ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email;
UPDATE public.profiles SET is_super_admin=true, role='admin', status='active', permissions=public.crm_full_permissions()
 WHERE lower(email)='traheel05@gmail.com' AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE is_super_admin);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE is_super_admin AND status='active') THEN
  RAISE EXCEPTION 'Super Admin missing. Create the owner Auth user first and replace the owner-email placeholder in this file.';
 END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Permission functions (used by every database rule below)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_is_super_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND EXISTS(
  SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_super_admin AND status='active');
$$;

-- Can the signed-in user perform an action in a module?
CREATE OR REPLACE FUNCTION public.crm_can(p_module text, p_action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND coalesce((
  SELECT p.is_super_admin OR (p.role<>'user' AND coalesce(p.permissions->'modules'->p_module ? p_action,false))
  FROM public.profiles p WHERE p.id=auth.uid() AND p.status='active'),false);
$$;

-- Administrators in the old sense: Super Admin or an active Admin.
CREATE OR REPLACE FUNCTION public.is_crm_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND EXISTS(
  SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin' AND status='active');
$$;

-- Which websites the user can see data for.
CREATE OR REPLACE FUNCTION public.can_read_crm_site(p_site uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->>'aal'='aal2',false) AND coalesce((
  SELECT p.is_super_admin OR (p.role<>'user' AND (p.permissions->>'sites'='all'
   OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.site_id=p_site AND a.user_id=p.id)))
  FROM public.profiles p WHERE p.id=auth.uid() AND p.status='active'),false);
$$;

-- Which leads the user can see: lead module access, the website, and the lead rule
-- (all leads, or only their own plus optionally unassigned and tagged leads).
CREATE OR REPLACE FUNCTION public.crm_can_see_lead(p_site uuid, p_assigned uuid, p_tags text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.crm_can('leads','view') AND public.can_read_crm_site(p_site) AND coalesce((
  SELECT p.is_super_admin
   OR coalesce(p.permissions->'leads'->>'scope','all')='all'
   OR p_assigned=p.id
   OR (p_assigned IS NULL AND coalesce((p.permissions->'leads'->>'unassigned')::boolean,false))
   OR (ARRAY(SELECT lower(t) FROM unnest(coalesce(p_tags,'{}'::text[])) t) && ARRAY(SELECT lower(jsonb_array_elements_text(coalesce(p.permissions->'leads'->'tags','[]'::jsonb)))))
  FROM public.profiles p WHERE p.id=auth.uid()),false);
$$;

REVOKE ALL ON FUNCTION public.crm_is_super_admin(),public.crm_can(text,text),public.is_crm_admin(),public.can_read_crm_site(uuid),public.crm_can_see_lead(uuid,uuid,text[]),public.crm_full_permissions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_is_super_admin(),public.crm_can(text,text),public.is_crm_admin(),public.can_read_crm_site(uuid),public.crm_can_see_lead(uuid,uuid,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_full_permissions() TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Super Admin protection (database level, in addition to the server checks)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_profiles_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); others integer;
BEGIN
 -- Requests made by a signed-in user (the CRM server acts without a user and
 -- applies the same rules itself before writing).
 IF actor IS NOT NULL THEN
  IF TG_OP='DELETE' THEN
   IF OLD.is_super_admin AND NOT public.crm_is_super_admin() THEN RAISE EXCEPTION 'Only a Super Admin can remove a Super Admin.'; END IF;
   IF NOT public.crm_is_super_admin() AND (OLD.role='admin' OR NOT public.crm_can('users','manage')) THEN RAISE EXCEPTION 'Not allowed to remove this user.'; END IF;
  ELSIF TG_OP='INSERT' THEN
   IF NEW.is_super_admin AND NOT public.crm_is_super_admin() THEN RAISE EXCEPTION 'Only a Super Admin can create a Super Admin.'; END IF;
  ELSE
   IF (OLD.is_super_admin OR NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin) AND NOT public.crm_is_super_admin() THEN
    RAISE EXCEPTION 'Only a Super Admin can change a Super Admin account.';
   END IF;
   IF (NEW.role,NEW.status,NEW.permissions,NEW.email) IS DISTINCT FROM (OLD.role,OLD.status,OLD.permissions,OLD.email) AND NOT public.crm_is_super_admin() THEN
    IF actor=OLD.id THEN RAISE EXCEPTION 'You cannot change your own access.'; END IF;
    IF NOT public.crm_can('users','manage') THEN RAISE EXCEPTION 'Not allowed to manage users.'; END IF;
    IF OLD.role='admin' OR NEW.role='admin' THEN RAISE EXCEPTION 'Only the Super Admin can manage Admin accounts.'; END IF;
   END IF;
  END IF;
 END IF;
 -- Never leave the CRM without an active Super Admin, whoever asks.
 IF TG_OP IN ('UPDATE','DELETE') AND OLD.is_super_admin THEN
  IF TG_OP='DELETE' OR NOT NEW.is_super_admin OR NEW.status<>'active' THEN
   SELECT count(*) INTO others FROM public.profiles WHERE is_super_admin AND status='active' AND id<>OLD.id;
   IF others=0 THEN RAISE EXCEPTION 'The last Super Admin cannot be removed, suspended or demoted.'; END IF;
  END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS crm_profiles_guard ON public.profiles;
CREATE TRIGGER crm_profiles_guard BEFORE INSERT OR UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.crm_profiles_guard();

-- ---------------------------------------------------------------------------
-- 4. Leads: status, owner, priority, tags, value, contact details
-- ---------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS status text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS estimated_value numeric(12,2);
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS contact_name text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS contact_phone text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS assigned_at timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS updated_at timestamptz;

DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.leads'::regclass AND contype='c'
  AND (pg_get_constraintdef(oid) ~ '\mstatus\M' OR pg_get_constraintdef(oid) ~ '\mpriority\M' OR pg_get_constraintdef(oid) ~ '\mestimated_value\M') LOOP
  EXECUTE format('ALTER TABLE public.leads DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $$;
-- Keep any existing archive flags; everything else starts as New.
UPDATE public.leads SET status=CASE WHEN lower(status)='archived' THEN 'archived' ELSE 'new' END
 WHERE status IS NULL OR status NOT IN ('new','contacted','qualified','proposal','negotiation','won','lost','archived');
ALTER TABLE public.leads ALTER COLUMN status SET DEFAULT 'new';
ALTER TABLE public.leads ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_status_check CHECK (status IN ('new','contacted','qualified','proposal','negotiation','won','lost','archived'));
ALTER TABLE public.leads ADD CONSTRAINT leads_priority_check CHECK (priority IN ('low','normal','high'));
ALTER TABLE public.leads ADD CONSTRAINT leads_estimated_value_check CHECK (estimated_value IS NULL OR estimated_value BETWEEN 0 AND 9999999999);
ALTER TABLE public.leads ALTER COLUMN updated_at SET DEFAULT now();

-- Reads name, email and phone from any lead form layout.
CREATE OR REPLACE FUNCTION public.crm_lead_contact(p_data jsonb, OUT name text, OUT email text, OUT phone text) LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE f jsonb; k text; v jsonb; s text; first_name text; last_name text;
BEGIN
 f:=CASE WHEN jsonb_typeof(p_data->'fields')='object' THEN p_data->'fields' WHEN jsonb_typeof(p_data)='object' THEN p_data ELSE '{}'::jsonb END;
 FOR k,v IN SELECT key,value FROM jsonb_each(f) LOOP
  s:=CASE WHEN jsonb_typeof(v)='string' THEN v#>>'{}' WHEN jsonb_typeof(v)='number' THEN v#>>'{}'
          WHEN jsonb_typeof(v)='object' AND jsonb_typeof(v->'value') IN ('string','number') THEN v->>'value' ELSE NULL END;
  s:=nullif(btrim(s),'');
  CONTINUE WHEN s IS NULL OR length(s)>320;
  k:=lower(regexp_replace(k,'[-_]+',' ','g'));
  IF name IS NULL AND k ~ '^(full |your |contact |customer )?name$' THEN name:=s;
  ELSIF first_name IS NULL AND k ~ '^(first|given) ?name$' THEN first_name:=s;
  ELSIF last_name IS NULL AND k ~ '^(last|family|sur) ?name$' THEN last_name:=s;
  ELSIF email IS NULL AND (k ~ 'e ?mail' OR s ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$') AND s ~ '@' THEN email:=lower(s);
  ELSIF phone IS NULL AND k ~ '(phone|mobile|tel|cell|whatsapp|caller|from number)' AND s ~ '[0-9]{3}' THEN phone:=s;
  END IF;
 END LOOP;
 IF name IS NULL AND (first_name IS NOT NULL OR last_name IS NOT NULL) THEN name:=btrim(concat_ws(' ',first_name,last_name)); END IF;
 name:=left(name,200);
END $$;

UPDATE public.leads l SET contact_name=c.name, contact_email=c.email, contact_phone=c.phone
 FROM public.leads x CROSS JOIN LATERAL public.crm_lead_contact(x.data) c
 WHERE l.id=x.id AND l.contact_name IS NULL AND l.contact_email IS NULL AND l.contact_phone IS NULL;
UPDATE public.leads SET updated_at=created_at WHERE updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_assigned_to ON public.leads(assigned_to);
CREATE INDEX IF NOT EXISTS idx_leads_tags ON public.leads USING gin(tags);
CREATE INDEX IF NOT EXISTS idx_leads_contact_email ON public.leads(contact_email);
CREATE INDEX IF NOT EXISTS idx_leads_contact_phone ON public.leads(contact_phone);

-- ---------------------------------------------------------------------------
-- 5. Lead notes, lead activity, audit log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_lead_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 author_name text NOT NULL DEFAULT '',
 body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_lead_notes_lead ON public.crm_lead_notes(lead_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.crm_lead_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 site_id uuid,
 actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 actor_name text NOT NULL DEFAULT 'Website',
 kind text NOT NULL CHECK (kind IN ('created','status','assigned','note','updated')),
 detail jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_lead_activity_lead ON public.crm_lead_activity(lead_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_lead_activity_time ON public.crm_lead_activity(created_at DESC);

CREATE TABLE IF NOT EXISTS public.crm_audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid,
 actor_email text NOT NULL DEFAULT '',
 action text NOT NULL,
 target_id uuid,
 target_email text NOT NULL DEFAULT '',
 detail jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_audit_log_time ON public.crm_audit_log(created_at DESC);

CREATE OR REPLACE FUNCTION public.crm_actor_name() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT coalesce(nullif(full_name,''),split_part(email,'@',1)) FROM public.profiles WHERE id=auth.uid()),
  CASE WHEN auth.uid() IS NULL THEN 'Website' ELSE 'Team member' END);
$$;
REVOKE ALL ON FUNCTION public.crm_actor_name() FROM PUBLIC,anon,authenticated;

-- First activity for existing leads, so timelines and the feed are not empty.
INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_name,kind,created_at)
 SELECT l.id,l.site_id,'Website','created',coalesce(l.created_at,now()) FROM public.leads l
 WHERE NOT EXISTS(SELECT 1 FROM public.crm_lead_activity a WHERE a.lead_id=l.id AND a.kind='created');

-- ---------------------------------------------------------------------------
-- 6. Lead triggers: contact details, assignment rules, history
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_leads_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c record;
BEGIN
 IF TG_OP='INSERT' OR NEW.data IS DISTINCT FROM OLD.data THEN
  SELECT * INTO c FROM public.crm_lead_contact(NEW.data);
  IF TG_OP='INSERT' THEN
   NEW.contact_name:=coalesce(NEW.contact_name,c.name);NEW.contact_email:=coalesce(NEW.contact_email,c.email);NEW.contact_phone:=coalesce(NEW.contact_phone,c.phone);
  ELSE
   IF NEW.contact_name IS NOT DISTINCT FROM OLD.contact_name THEN NEW.contact_name:=coalesce(c.name,OLD.contact_name); END IF;
   IF NEW.contact_email IS NOT DISTINCT FROM OLD.contact_email THEN NEW.contact_email:=coalesce(c.email,OLD.contact_email); END IF;
   IF NEW.contact_phone IS NOT DISTINCT FROM OLD.contact_phone THEN NEW.contact_phone:=coalesce(c.phone,OLD.contact_phone); END IF;
  END IF;
 END IF;
 NEW.contact_email:=lower(nullif(btrim(NEW.contact_email),''));
 NEW.tags:=ARRAY(SELECT DISTINCT left(btrim(t),40) FROM unnest(coalesce(NEW.tags,'{}')) t WHERE btrim(t)<>'' ORDER BY 1);
 IF cardinality(NEW.tags)>20 THEN RAISE EXCEPTION 'A lead can have at most 20 tags.'; END IF;
 IF TG_OP='INSERT' THEN
  NEW.status:=coalesce(NEW.status,'new');NEW.updated_at:=coalesce(NEW.created_at,now());
  IF NEW.assigned_to IS NOT NULL THEN NEW.assigned_at:=now(); END IF;
 ELSE
  NEW.updated_at:=now();
  IF NEW.status IS DISTINCT FROM OLD.status THEN NEW.status_changed_at:=now(); END IF;
 END IF;
 IF NEW.assigned_to IS NOT NULL AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.assigned_to AND status='active' AND role<>'user') THEN
   RAISE EXCEPTION 'Leads can only be assigned to an active team member.';
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
  NEW.assigned_at:=CASE WHEN NEW.assigned_to IS NULL THEN NULL ELSE now() END;
  IF auth.uid() IS NOT NULL AND NOT public.crm_can('leads','assign') THEN RAISE EXCEPTION 'You are not allowed to assign leads.'; END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.assigned_to IS NOT NULL AND auth.uid() IS NOT NULL AND NEW.assigned_to<>auth.uid() AND NOT public.crm_can('leads','assign') THEN
  RAISE EXCEPTION 'You are not allowed to assign leads.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_leads_before ON public.leads;
CREATE TRIGGER crm_leads_before BEFORE INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.crm_leads_before();

CREATE OR REPLACE FUNCTION public.crm_leads_after() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who text:=public.crm_actor_name(); changed text[]:='{}';
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind) VALUES(NEW.id,NEW.site_id,auth.uid(),who,'created');
  RETURN NULL;
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail) VALUES(NEW.id,NEW.site_id,auth.uid(),who,'status',jsonb_build_object('from',OLD.status,'to',NEW.status));
 END IF;
 IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
  INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail) VALUES(NEW.id,NEW.site_id,auth.uid(),who,'assigned',jsonb_build_object(
   'to',NEW.assigned_to,'to_name',(SELECT coalesce(nullif(full_name,''),split_part(email,'@',1)) FROM public.profiles WHERE id=NEW.assigned_to)));
 END IF;
 IF NEW.priority IS DISTINCT FROM OLD.priority THEN changed:=array_append(changed,'priority'); END IF;
 IF NEW.tags IS DISTINCT FROM OLD.tags THEN changed:=array_append(changed,'tags'); END IF;
 IF NEW.estimated_value IS DISTINCT FROM OLD.estimated_value THEN changed:=array_append(changed,'estimated value'); END IF;
 IF (NEW.contact_name,NEW.contact_email,NEW.contact_phone) IS DISTINCT FROM (OLD.contact_name,OLD.contact_email,OLD.contact_phone) THEN changed:=array_append(changed,'contact details'); END IF;
 IF NEW.source IS DISTINCT FROM OLD.source THEN changed:=array_append(changed,'source'); END IF;
 IF cardinality(changed)>0 THEN
  INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail) VALUES(NEW.id,NEW.site_id,auth.uid(),who,'updated',jsonb_build_object('fields',to_jsonb(changed)));
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_leads_after ON public.leads;
CREATE TRIGGER crm_leads_after AFTER INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.crm_leads_after();

CREATE OR REPLACE FUNCTION public.crm_lead_notes_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 NEW.author_id:=coalesce(auth.uid(),NEW.author_id);NEW.author_name:=public.crm_actor_name();NEW.body:=btrim(NEW.body);NEW.created_at:=now();
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_lead_notes_before ON public.crm_lead_notes;
CREATE TRIGGER crm_lead_notes_before BEFORE INSERT ON public.crm_lead_notes FOR EACH ROW EXECUTE FUNCTION public.crm_lead_notes_before();
CREATE OR REPLACE FUNCTION public.crm_lead_notes_after() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail)
  SELECT NEW.lead_id,l.site_id,NEW.author_id,NEW.author_name,'note',jsonb_build_object('preview',left(NEW.body,140)) FROM public.leads l WHERE l.id=NEW.lead_id;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_lead_notes_after ON public.crm_lead_notes;
CREATE TRIGGER crm_lead_notes_after AFTER INSERT ON public.crm_lead_notes FOR EACH ROW EXECUTE FUNCTION public.crm_lead_notes_after();

-- ---------------------------------------------------------------------------
-- 7. Database access rules (row level security)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS secure_profiles_read ON public.profiles;
DROP POLICY IF EXISTS secure_profiles_admin ON public.profiles;
CREATE POLICY secure_profiles_read ON public.profiles FOR SELECT TO authenticated USING(id=auth.uid() OR public.crm_can('users','view'));
-- Users are created and changed only through the CRM server, which checks the
-- Super Admin rules; the browser cannot write profiles or website access.
REVOKE INSERT,UPDATE,DELETE ON public.profiles,public.user_site_access FROM authenticated;

DROP POLICY IF EXISTS secure_assignments_read ON public.user_site_access;
DROP POLICY IF EXISTS secure_assignments_admin ON public.user_site_access;
CREATE POLICY secure_assignments_read ON public.user_site_access FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.crm_can('users','view'));

DROP POLICY IF EXISTS secure_sites_admin ON public.sites;
CREATE POLICY secure_sites_admin ON public.sites FOR ALL TO authenticated USING(public.crm_can('websites','manage')) WITH CHECK(public.crm_can('websites','manage'));

DROP POLICY IF EXISTS secure_leads_read ON public.leads;
DROP POLICY IF EXISTS secure_leads_admin ON public.leads;
DROP POLICY IF EXISTS crm_leads_select ON public.leads;
DROP POLICY IF EXISTS crm_leads_insert ON public.leads;
DROP POLICY IF EXISTS crm_leads_update ON public.leads;
DROP POLICY IF EXISTS crm_leads_delete ON public.leads;
CREATE POLICY crm_leads_select ON public.leads FOR SELECT TO authenticated USING(public.crm_can_see_lead(site_id,assigned_to,tags));
CREATE POLICY crm_leads_insert ON public.leads FOR INSERT TO authenticated WITH CHECK(public.crm_can('leads','create') AND public.can_read_crm_site(site_id));
CREATE POLICY crm_leads_update ON public.leads FOR UPDATE TO authenticated
 USING(public.crm_can('leads','edit') AND public.crm_can_see_lead(site_id,assigned_to,tags))
 WITH CHECK(public.crm_can('leads','edit') AND public.can_read_crm_site(site_id));
CREATE POLICY crm_leads_delete ON public.leads FOR DELETE TO authenticated USING(public.crm_can('leads','delete') AND public.crm_can_see_lead(site_id,assigned_to,tags));

DROP POLICY IF EXISTS secure_traffic_read ON public.traffic;
DROP POLICY IF EXISTS secure_traffic_admin ON public.traffic;
CREATE POLICY secure_traffic_read ON public.traffic FOR SELECT TO authenticated USING(public.can_read_crm_site(site_id));
CREATE POLICY secure_traffic_admin ON public.traffic FOR ALL TO authenticated USING(public.crm_can('websites','manage')) WITH CHECK(public.crm_can('websites','manage'));

DROP POLICY IF EXISTS secure_booking_pages_admin ON public.booking_pages;
DROP POLICY IF EXISTS crm_booking_pages_read ON public.booking_pages;
CREATE POLICY secure_booking_pages_admin ON public.booking_pages FOR ALL TO authenticated USING(public.crm_can('meetings','manage')) WITH CHECK(public.crm_can('meetings','manage'));
CREATE POLICY crm_booking_pages_read ON public.booking_pages FOR SELECT TO authenticated USING(public.crm_can('meetings','view') AND public.can_read_crm_site(site_id));
DROP POLICY IF EXISTS secure_booking_requests_admin ON public.booking_requests;
CREATE POLICY secure_booking_requests_admin ON public.booking_requests FOR SELECT TO authenticated
 USING(public.crm_can('meetings','view') AND EXISTS(SELECT 1 FROM public.booking_pages p WHERE p.id=page_id AND public.can_read_crm_site(p.site_id)));

ALTER TABLE public.crm_lead_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_lead_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_lead_notes,public.crm_lead_activity,public.crm_audit_log FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.crm_lead_notes TO authenticated;
GRANT SELECT ON public.crm_lead_activity,public.crm_audit_log TO authenticated;
GRANT ALL ON public.crm_lead_notes,public.crm_lead_activity,public.crm_audit_log TO service_role;
DROP POLICY IF EXISTS crm_lead_notes_read ON public.crm_lead_notes;
DROP POLICY IF EXISTS crm_lead_notes_add ON public.crm_lead_notes;
CREATE POLICY crm_lead_notes_read ON public.crm_lead_notes FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
CREATE POLICY crm_lead_notes_add ON public.crm_lead_notes FOR INSERT TO authenticated
 WITH CHECK(author_id=auth.uid() AND public.crm_can('leads','edit') AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DROP POLICY IF EXISTS crm_lead_activity_read ON public.crm_lead_activity;
CREATE POLICY crm_lead_activity_read ON public.crm_lead_activity FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DROP POLICY IF EXISTS crm_audit_log_read ON public.crm_audit_log;
CREATE POLICY crm_audit_log_read ON public.crm_audit_log FOR SELECT TO authenticated USING(public.crm_is_super_admin());

-- Two-factor login stays mandatory on the new tables, as on the rest of the CRM.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['crm_lead_notes','crm_lead_activity','crm_audit_log'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS secure_require_mfa ON public.%I',t);
  EXECUTE format('CREATE POLICY secure_require_mfa ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select auth.jwt()->>''aal'') = ''aal2'') WITH CHECK ((select auth.jwt()->>''aal'') = ''aal2'')',t);
 END LOOP;
END $$;

-- Website list for signed-in staff; API keys only for people who manage websites.
CREATE OR REPLACE VIEW public.site_dashboard WITH (security_barrier=true) AS
 SELECT s.id,s.user_id,s.site_url,CASE WHEN public.crm_can('websites','manage') THEN s.api_key ELSE '' END AS api_key,
 s.ga4_property_id,s.lead_value,s.created_at,s.platform FROM public.sites s
 WHERE auth.uid() IS NOT NULL AND public.can_read_crm_site(s.id);
REVOKE ALL ON public.site_dashboard FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.site_dashboard TO authenticated;

-- Team list (names only) so leads can show and pick an owner. No permissions or
-- security details are exposed here.
CREATE OR REPLACE VIEW public.crm_team WITH (security_barrier=true) AS
 SELECT p.id,coalesce(nullif(p.full_name,''),split_part(p.email,'@',1)) AS name,p.email,p.role,p.status,p.is_super_admin
 FROM public.profiles p
 WHERE p.role<>'user' AND auth.uid() IS NOT NULL AND coalesce(auth.jwt()->>'aal'='aal2',false)
  AND EXISTS(SELECT 1 FROM public.profiles me WHERE me.id=auth.uid() AND me.status='active' AND (me.is_super_admin OR me.role<>'user'));
REVOKE ALL ON public.crm_team FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.crm_team TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Overview numbers in one call. Runs with the caller's rights, so every
--    number only counts leads and meetings the caller is allowed to see.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_overview(p_site uuid, p_from timestamptz, p_to timestamptz) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH l AS (
  SELECT x.*, coalesce(x.estimated_value,s.lead_value,0)::numeric AS value FROM public.leads x
  LEFT JOIN public.site_dashboard s ON s.id=x.site_id
  WHERE p_site IS NULL OR x.site_id=p_site
 ), r AS (SELECT * FROM l WHERE created_at>=p_from AND created_at<p_to),
 open_l AS (SELECT * FROM l WHERE status NOT IN ('won','lost','archived'))
 SELECT jsonb_build_object(
  'totals',jsonb_build_object(
   'new_leads',(SELECT count(*) FROM r),
   'forms',(SELECT count(*) FROM r WHERE type='form'),
   'calls',(SELECT count(*) FROM r WHERE type='call'),
   'converted',(SELECT count(*) FROM l WHERE status='won' AND status_changed_at>=p_from AND status_changed_at<p_to),
   'lost',(SELECT count(*) FROM l WHERE status='lost' AND status_changed_at>=p_from AND status_changed_at<p_to),
   'open_leads',(SELECT count(*) FROM open_l),
   'unassigned',(SELECT count(*) FROM open_l WHERE assigned_to IS NULL),
   'mine',(SELECT count(*) FROM open_l WHERE assigned_to=auth.uid()),
   'stale_new',(SELECT count(*) FROM l WHERE status='new' AND created_at<now()-interval '1 day'),
   'pipeline_value',(SELECT coalesce(sum(value),0) FROM open_l),
   'range_value',(SELECT coalesce(sum(value),0) FROM r),
   'unread',(SELECT count(*) FROM l WHERE status NOT IN ('won','lost','archived') AND NOT EXISTS(SELECT 1 FROM public.lead_read_receipts rr WHERE rr.lead_id=l.id AND rr.user_id=auth.uid())),
   'meetings',(SELECT count(*) FROM public.booking_requests b JOIN public.booking_pages bp ON bp.id=b.page_id
               WHERE b.created_at>=p_from AND b.created_at<p_to AND (p_site IS NULL OR bp.site_id=p_site))
  ),
  'sites',coalesce((SELECT jsonb_agg(jsonb_build_object('site_id',s.id,'site_url',s.site_url,'platform',s.platform,
     'leads',(SELECT count(*) FROM r WHERE r.site_id=s.id),
     'forms',(SELECT count(*) FROM r WHERE r.site_id=s.id AND r.type='form'),
     'calls',(SELECT count(*) FROM r WHERE r.site_id=s.id AND r.type='call'),
     'converted',(SELECT count(*) FROM l WHERE l.site_id=s.id AND l.status='won' AND l.status_changed_at>=p_from AND l.status_changed_at<p_to),
     'open',(SELECT count(*) FROM open_l o WHERE o.site_id=s.id),
     'unassigned',(SELECT count(*) FROM open_l o WHERE o.site_id=s.id AND o.assigned_to IS NULL),
     'value',(SELECT coalesce(sum(value),0) FROM r WHERE r.site_id=s.id)) ORDER BY s.site_url)
   FROM public.site_dashboard s WHERE p_site IS NULL OR s.id=p_site),'[]'::jsonb),
  'team',coalesce((SELECT jsonb_agg(t ORDER BY (t->>'open')::int DESC) FROM (
    SELECT jsonb_build_object('user_id',m.id,'name',m.name,
     'open',(SELECT count(*) FROM open_l o WHERE o.assigned_to=m.id),
     'assigned',(SELECT count(*) FROM r WHERE r.assigned_to=m.id),
     'converted',(SELECT count(*) FROM l WHERE l.assigned_to=m.id AND l.status='won' AND l.status_changed_at>=p_from AND l.status_changed_at<p_to)) t
    FROM public.crm_team m WHERE m.status='active') q
   WHERE (t->>'open')::int>0 OR (t->>'assigned')::int>0 OR (t->>'converted')::int>0),'[]'::jsonb)
 );
$$;
REVOKE ALL ON FUNCTION public.crm_overview(uuid,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_overview(uuid,timestamptz,timestamptz) TO authenticated;

-- Sidebar badge: leads the caller can see and has not opened yet.
CREATE OR REPLACE FUNCTION public.crm_unread_leads() RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT count(*)::integer FROM public.leads l WHERE l.status NOT IN ('archived','won','lost')
  AND NOT EXISTS(SELECT 1 FROM public.lead_read_receipts r WHERE r.lead_id=l.id AND r.user_id=auth.uid());
$$;
REVOKE ALL ON FUNCTION public.crm_unread_leads() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_unread_leads() TO authenticated;

-- Trigger functions run automatically; nobody needs to call them directly.
REVOKE ALL ON FUNCTION public.crm_profiles_guard(),public.crm_leads_before(),public.crm_leads_after(),public.crm_lead_notes_before(),public.crm_lead_notes_after() FROM PUBLIC,anon,authenticated;

COMMIT;

-- -----------------------------------------------------------------------------
-- Source migration: 20261221_phase2_contacts_tasks_teams_reports.sql
-- -----------------------------------------------------------------------------
-- Phase 2: contacts, follow-up tasks, in-CRM notifications, lost reasons,
-- sales teams with manager access, bulk lead transfer, reports.
--
-- ADDITIVE ONLY. Safe to run on the live database while the current CRM is in
-- use: it adds new tables, one new empty lead field (lost_reason), new functions
-- and new triggers. No existing row is updated, merged or deleted. The new lead
-- triggers can never stop a website lead from being saved: if they fail, the
-- lead is saved and the problem is only logged.
--
-- The one existing function it replaces, crm_can_see_lead, gains a "team" lead
-- scope that nobody has yet; for every existing account the result is unchanged.
-- Transactional and re-runnable.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Contacts: one profile per email address (or phone number when a lead has
--    no email). Leads are linked to contacts in a separate table, so lead rows
--    are never changed, merged or deleted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_phone_key(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN length(regexp_replace(coalesce(p,''),'\D','','g'))>=7 THEN right(regexp_replace(p,'\D','','g'),10) END;
$$;

CREATE TABLE IF NOT EXISTS public.crm_contacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text CHECK (name IS NULL OR length(name)<=200),
 email text CHECK (email IS NULL OR length(email)<=320),
 phone text CHECK (phone IS NULL OR length(phone)<=40),
 phone_key text,
 company text CHECK (company IS NULL OR length(company)<=200),
 source text NOT NULL DEFAULT 'lead' CHECK (source IN ('lead','import','manual')),
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_email_key ON public.crm_contacts(email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_contacts_phone_key ON public.crm_contacts(phone_key);
CREATE INDEX IF NOT EXISTS idx_crm_contacts_name ON public.crm_contacts(lower(name));

CREATE TABLE IF NOT EXISTS public.crm_contact_leads (
 lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
 contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
 linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_contact_leads_contact ON public.crm_contact_leads(contact_id);

CREATE OR REPLACE FUNCTION public.crm_contacts_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 NEW.name:=nullif(btrim(NEW.name),'');NEW.email:=lower(nullif(btrim(NEW.email),''));NEW.phone:=nullif(btrim(NEW.phone),'');NEW.company:=nullif(btrim(NEW.company),'');
 NEW.phone_key:=public.crm_phone_key(NEW.phone);NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN NEW.created_by:=coalesce(auth.uid(),NEW.created_by); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_contacts_before ON public.crm_contacts;
CREATE TRIGGER crm_contacts_before BEFORE INSERT OR UPDATE ON public.crm_contacts FOR EACH ROW EXECUTE FUNCTION public.crm_contacts_before();

-- Finds or creates the contact for a lead, by exact email, else exact phone.
CREATE OR REPLACE FUNCTION public.crm_link_lead(p_lead uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l record; cid uuid; pk text; em text;
BEGIN
 SELECT cl.contact_id INTO cid FROM public.crm_contact_leads cl WHERE cl.lead_id=p_lead;
 IF cid IS NOT NULL THEN RETURN cid; END IF;
 SELECT x.contact_name,x.contact_email,x.contact_phone,x.created_at INTO l FROM public.leads x WHERE x.id=p_lead;
 IF NOT FOUND THEN RETURN NULL; END IF;
 em:=lower(nullif(btrim(l.contact_email),''));pk:=public.crm_phone_key(l.contact_phone);
 IF em IS NOT NULL THEN SELECT c.id INTO cid FROM public.crm_contacts c WHERE c.email=em;
 ELSIF pk IS NOT NULL THEN SELECT c.id INTO cid FROM public.crm_contacts c WHERE c.phone_key=pk ORDER BY c.created_at LIMIT 1;
 ELSE RETURN NULL; END IF;
 IF cid IS NULL THEN
  INSERT INTO public.crm_contacts(name,email,phone,source,created_at) VALUES(left(l.contact_name,200),em,left(l.contact_phone,40),'lead',coalesce(l.created_at,now()))
   ON CONFLICT (email) WHERE email IS NOT NULL DO UPDATE SET updated_at=now() RETURNING id INTO cid;
 ELSE
  UPDATE public.crm_contacts SET name=coalesce(name,left(l.contact_name,200)),phone=coalesce(phone,left(l.contact_phone,40))
   WHERE id=cid AND ((name IS NULL AND l.contact_name IS NOT NULL) OR (phone IS NULL AND l.contact_phone IS NOT NULL));
 END IF;
 INSERT INTO public.crm_contact_leads(lead_id,contact_id) VALUES(p_lead,cid) ON CONFLICT DO NOTHING;
 RETURN cid;
END $$;

-- New leads are linked automatically. Never blocks saving the lead.
CREATE OR REPLACE FUNCTION public.crm_leads_link_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 BEGIN PERFORM public.crm_link_lead(NEW.id);
 EXCEPTION WHEN others THEN RAISE WARNING 'crm_link_lead failed for lead %: %',NEW.id,SQLERRM; END;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_leads_link_contact ON public.leads;
CREATE TRIGGER crm_leads_link_contact AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.crm_leads_link_contact();

-- Link existing leads (writes only to the new contact tables).
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT x.id FROM public.leads x WHERE NOT EXISTS(SELECT 1 FROM public.crm_contact_leads cl WHERE cl.lead_id=x.id) ORDER BY x.created_at,x.id LOOP
  PERFORM public.crm_link_lead(r.id);
 END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Sales teams. A manager with the "team" lead scope sees the leads of the
--    people in the teams they manage.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_teams (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
 manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_teams_name_key ON public.crm_teams(lower(name));
CREATE TABLE IF NOT EXISTS public.crm_team_members (
 team_id uuid NOT NULL REFERENCES public.crm_teams(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 added_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (team_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_team_members_user ON public.crm_team_members(user_id);

-- Only the Super Admin may put Admins in teams or make themselves a manager.
CREATE OR REPLACE FUNCTION public.crm_teams_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid;
BEGIN
 IF auth.uid() IS NULL OR public.crm_is_super_admin() THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_TABLE_NAME='crm_teams' THEN who:=NEW.manager_id; ELSE who:=NEW.user_id; END IF;
 IF who IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=who AND status='active' AND role<>'user') THEN RAISE EXCEPTION 'Only active team members can be added to teams.'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE id=who AND (role='admin' OR is_super_admin)) THEN RAISE EXCEPTION 'Only the Super Admin can add Admins to teams.'; END IF;
 IF TG_TABLE_NAME='crm_teams' AND who=auth.uid() THEN RAISE EXCEPTION 'You cannot make yourself a team manager.'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_teams_guard ON public.crm_teams;
CREATE TRIGGER crm_teams_guard BEFORE INSERT OR UPDATE ON public.crm_teams FOR EACH ROW EXECUTE FUNCTION public.crm_teams_guard();
DROP TRIGGER IF EXISTS crm_team_members_guard ON public.crm_team_members;
CREATE TRIGGER crm_team_members_guard BEFORE INSERT OR UPDATE ON public.crm_team_members FOR EACH ROW EXECUTE FUNCTION public.crm_teams_guard();

-- Is p_user in a team the signed-in user manages?
CREATE OR REPLACE FUNCTION public.crm_i_manage(p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_user IS NOT NULL AND EXISTS(SELECT 1 FROM public.crm_teams t JOIN public.crm_team_members m ON m.team_id=t.id WHERE t.manager_id=auth.uid() AND m.user_id=p_user);
$$;

-- Lead visibility, now with the "team" scope. Identical results for "all" and "own".
CREATE OR REPLACE FUNCTION public.crm_can_see_lead(p_site uuid, p_assigned uuid, p_tags text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.crm_can('leads','view') AND public.can_read_crm_site(p_site) AND coalesce((
  SELECT p.is_super_admin
   OR coalesce(p.permissions->'leads'->>'scope','all')='all'
   OR p_assigned=p.id
   OR (p_assigned IS NULL AND coalesce((p.permissions->'leads'->>'unassigned')::boolean,false))
   OR (ARRAY(SELECT lower(t) FROM unnest(coalesce(p_tags,'{}'::text[])) t) && ARRAY(SELECT lower(jsonb_array_elements_text(coalesce(p.permissions->'leads'->'tags','[]'::jsonb)))))
   OR (p.permissions->'leads'->>'scope'='team' AND public.crm_i_manage(p_assigned))
  FROM public.profiles p WHERE p.id=auth.uid()),false);
$$;

-- Contacts: visible with any visible linked lead, if you added it, or with access to every lead.
CREATE OR REPLACE FUNCTION public.crm_can_see_contact(p_contact uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.crm_can('leads','view') AND (
  public.crm_is_super_admin()
  OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.permissions->>'sites'='all' AND coalesce(p.permissions->'leads'->>'scope','all')='all')
  OR EXISTS(SELECT 1 FROM public.crm_contacts c WHERE c.id=p_contact AND c.created_by=auth.uid())
  OR EXISTS(SELECT 1 FROM public.crm_contact_leads cl JOIN public.leads l ON l.id=cl.lead_id
            WHERE cl.contact_id=p_contact AND public.crm_can_see_lead(l.site_id,l.assigned_to,l.tags)));
$$;

-- ---------------------------------------------------------------------------
-- 3. Lost reasons (new, empty field; required by the new screens).
-- ---------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lost_reason text;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.leads'::regclass AND conname='leads_lost_reason_check') THEN
  ALTER TABLE public.leads ADD CONSTRAINT leads_lost_reason_check CHECK (lost_reason IS NULL OR length(lost_reason)<=500);
 END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Follow-up tasks and in-CRM notifications.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
 notes text CHECK (notes IS NULL OR length(notes)<=2000),
 due_at timestamptz,
 priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
 lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
 contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
 assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 completed_at timestamptz,
 completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_assigned ON public.crm_tasks(assigned_to,completed_at,due_at);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_lead ON public.crm_tasks(lead_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_contact ON public.crm_tasks(contact_id);

CREATE TABLE IF NOT EXISTS public.crm_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('task_assigned','lead_assigned')),
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 link text NOT NULL DEFAULT '',
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_notifications_user ON public.crm_notifications(user_id,read_at,created_at DESC);

CREATE OR REPLACE FUNCTION public.crm_tasks_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 NEW.title:=btrim(NEW.title);NEW.notes:=nullif(btrim(NEW.notes),'');NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN NEW.created_by:=coalesce(auth.uid(),NEW.created_by);NEW.created_at:=now(); END IF;
 IF NEW.assigned_to IS NOT NULL AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.assigned_to AND status='active' AND role<>'user') THEN RAISE EXCEPTION 'Tasks can only be assigned to an active team member.'; END IF;
  IF auth.uid() IS NOT NULL AND NEW.assigned_to<>auth.uid() AND NOT public.crm_can('leads','assign') THEN RAISE EXCEPTION 'You can only assign tasks to yourself.'; END IF;
 END IF;
 IF NEW.completed_at IS NOT NULL AND (TG_OP='INSERT' OR OLD.completed_at IS NULL) THEN NEW.completed_by:=coalesce(auth.uid(),NEW.completed_by);
 ELSIF NEW.completed_at IS NULL THEN NEW.completed_by:=NULL; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_tasks_before ON public.crm_tasks;
CREATE TRIGGER crm_tasks_before BEFORE INSERT OR UPDATE ON public.crm_tasks FOR EACH ROW EXECUTE FUNCTION public.crm_tasks_before();

CREATE OR REPLACE FUNCTION public.crm_tasks_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM auth.uid() AND NEW.completed_at IS NULL
  AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
  INSERT INTO public.crm_notifications(user_id,kind,title,body,link)
   VALUES(NEW.assigned_to,'task_assigned',public.crm_actor_name()||' assigned you a task',NEW.title,'/dashboard/tasks');
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_tasks_notify ON public.crm_tasks;
CREATE TRIGGER crm_tasks_notify AFTER INSERT OR UPDATE ON public.crm_tasks FOR EACH ROW EXECUTE FUNCTION public.crm_tasks_notify();

-- Lead assigned to someone else: notify them. Never blocks saving the lead.
CREATE OR REPLACE FUNCTION public.crm_leads_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM auth.uid()
  AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
  BEGIN
   INSERT INTO public.crm_notifications(user_id,kind,title,body,link)
    VALUES(NEW.assigned_to,'lead_assigned',public.crm_actor_name()||' assigned you a lead',coalesce(NEW.contact_name,NEW.contact_email,NEW.contact_phone,'New lead'),'/dashboard/leads/'||NEW.id);
  EXCEPTION WHEN others THEN RAISE WARNING 'crm_leads_notify failed for lead %: %',NEW.id,SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_leads_notify ON public.leads;
CREATE TRIGGER crm_leads_notify AFTER INSERT OR UPDATE OF assigned_to ON public.leads FOR EACH ROW EXECUTE FUNCTION public.crm_leads_notify();

-- ---------------------------------------------------------------------------
-- 5. Access rules for the new tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_contact_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_contacts,public.crm_contact_leads,public.crm_teams,public.crm_team_members,public.crm_tasks,public.crm_notifications FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.crm_contacts TO authenticated;
GRANT SELECT ON public.crm_contact_leads TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.crm_teams,public.crm_team_members,public.crm_tasks TO authenticated;
GRANT SELECT ON public.crm_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.crm_notifications TO authenticated;
GRANT ALL ON public.crm_contacts,public.crm_contact_leads,public.crm_teams,public.crm_team_members,public.crm_tasks,public.crm_notifications TO service_role;

DROP POLICY IF EXISTS crm_contacts_read ON public.crm_contacts;
DROP POLICY IF EXISTS crm_contacts_add ON public.crm_contacts;
DROP POLICY IF EXISTS crm_contacts_edit ON public.crm_contacts;
CREATE POLICY crm_contacts_read ON public.crm_contacts FOR SELECT TO authenticated USING(public.crm_can_see_contact(id));
CREATE POLICY crm_contacts_add ON public.crm_contacts FOR INSERT TO authenticated WITH CHECK(public.crm_can('leads','create') AND source IN ('import','manual'));
CREATE POLICY crm_contacts_edit ON public.crm_contacts FOR UPDATE TO authenticated USING(public.crm_can('leads','edit') AND public.crm_can_see_contact(id)) WITH CHECK(public.crm_can('leads','edit'));

DROP POLICY IF EXISTS crm_contact_leads_read ON public.crm_contact_leads;
CREATE POLICY crm_contact_leads_read ON public.crm_contact_leads FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));

DROP POLICY IF EXISTS crm_teams_read ON public.crm_teams;
DROP POLICY IF EXISTS crm_teams_manage ON public.crm_teams;
CREATE POLICY crm_teams_read ON public.crm_teams FOR SELECT TO authenticated USING(public.crm_can('leads','view') OR public.crm_can('users','view'));
CREATE POLICY crm_teams_manage ON public.crm_teams FOR ALL TO authenticated USING(public.crm_can('users','manage')) WITH CHECK(public.crm_can('users','manage'));
DROP POLICY IF EXISTS crm_team_members_read ON public.crm_team_members;
DROP POLICY IF EXISTS crm_team_members_manage ON public.crm_team_members;
CREATE POLICY crm_team_members_read ON public.crm_team_members FOR SELECT TO authenticated USING(public.crm_can('leads','view') OR public.crm_can('users','view'));
CREATE POLICY crm_team_members_manage ON public.crm_team_members FOR ALL TO authenticated USING(public.crm_can('users','manage')) WITH CHECK(public.crm_can('users','manage'));

DROP POLICY IF EXISTS crm_tasks_read ON public.crm_tasks;
DROP POLICY IF EXISTS crm_tasks_add ON public.crm_tasks;
DROP POLICY IF EXISTS crm_tasks_edit ON public.crm_tasks;
DROP POLICY IF EXISTS crm_tasks_remove ON public.crm_tasks;
CREATE POLICY crm_tasks_read ON public.crm_tasks FOR SELECT TO authenticated USING(public.crm_can('leads','view') AND (
 assigned_to=auth.uid() OR created_by=auth.uid() OR public.crm_is_super_admin() OR public.crm_i_manage(assigned_to)
 OR (lead_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id))
 OR (contact_id IS NOT NULL AND public.crm_can_see_contact(contact_id))));
CREATE POLICY crm_tasks_add ON public.crm_tasks FOR INSERT TO authenticated WITH CHECK(public.crm_can('leads','edit')
 AND (lead_id IS NULL OR EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id))
 AND (contact_id IS NULL OR public.crm_can_see_contact(contact_id)));
CREATE POLICY crm_tasks_edit ON public.crm_tasks FOR UPDATE TO authenticated
 USING(public.crm_can('leads','view') AND (assigned_to=auth.uid() OR created_by=auth.uid() OR public.crm_is_super_admin() OR public.crm_i_manage(assigned_to)
  OR (public.crm_can('leads','assign') AND ((lead_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id)) OR (contact_id IS NOT NULL AND public.crm_can_see_contact(contact_id))))))
 WITH CHECK(public.crm_can('leads','view'));
CREATE POLICY crm_tasks_remove ON public.crm_tasks FOR DELETE TO authenticated USING(created_by=auth.uid() OR public.crm_is_super_admin());

DROP POLICY IF EXISTS crm_notifications_own ON public.crm_notifications;
DROP POLICY IF EXISTS crm_notifications_mark ON public.crm_notifications;
CREATE POLICY crm_notifications_own ON public.crm_notifications FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY crm_notifications_mark ON public.crm_notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());

-- Two-factor login stays mandatory on every new table.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['crm_contacts','crm_contact_leads','crm_teams','crm_team_members','crm_tasks','crm_notifications'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS secure_require_mfa ON public.%I',t);
  EXECUTE format('CREATE POLICY secure_require_mfa ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select auth.jwt()->>''aal'') = ''aal2'') WITH CHECK ((select auth.jwt()->>''aal'') = ''aal2'')',t);
 END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Functions the screens call. All run with the caller's own access.
-- ---------------------------------------------------------------------------
-- Possible duplicate contacts (same phone number or same full name). Never merges.
CREATE OR REPLACE FUNCTION public.crm_contact_duplicates() RETURNS TABLE(contact_a uuid,contact_b uuid,reason text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT a.id,b.id,'Same phone number' FROM public.crm_contacts a JOIN public.crm_contacts b ON a.phone_key=b.phone_key AND a.id<b.id WHERE a.phone_key IS NOT NULL
 UNION
 SELECT a.id,b.id,'Same name' FROM public.crm_contacts a JOIN public.crm_contacts b ON lower(a.name)=lower(b.name) AND a.id<b.id
  WHERE length(a.name)>=5 AND a.name ~ '\s' AND (a.phone_key IS NULL OR b.phone_key IS NULL OR a.phone_key<>b.phone_key)
 LIMIT 500;
$$;

-- Import contacts from CSV rows [{name,email,phone,company}]. Existing emails are skipped, never overwritten.
CREATE OR REPLACE FUNCTION public.crm_import_contacts(p_rows jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r jsonb; added int:=0; skipped int:=0; invalid int:=0; em text; nm text; ph text; co text; n int;
BEGIN
 IF NOT public.crm_can('leads','create') THEN RAISE EXCEPTION 'You are not allowed to import contacts.'; END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>5000 THEN RAISE EXCEPTION 'Send at most 5000 rows.'; END IF;
 FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
  em:=lower(nullif(btrim(r->>'email'),''));nm:=left(nullif(btrim(r->>'name'),''),200);ph:=left(nullif(btrim(r->>'phone'),''),40);co:=left(nullif(btrim(r->>'company'),''),200);
  IF (em IS NULL AND nm IS NULL AND ph IS NULL) OR (em IS NOT NULL AND (em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(em)>320)) THEN invalid:=invalid+1; CONTINUE; END IF;
  INSERT INTO public.crm_contacts(name,email,phone,company,source) VALUES(nm,em,ph,co,'import') ON CONFLICT (email) WHERE email IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n=1 THEN added:=added+1; ELSE skipped:=skipped+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('added',added,'skipped',skipped,'invalid',invalid);
END $$;

-- Move leads (and optionally open tasks) from one person to another.
CREATE OR REPLACE FUNCTION public.crm_transfer_leads(p_from uuid, p_to uuid, p_only_open boolean, p_tasks boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE moved int:=0; tasks int:=0;
BEGIN
 IF NOT public.crm_can('leads','assign') THEN RAISE EXCEPTION 'You are not allowed to assign leads.'; END IF;
 IF p_from IS NULL OR p_from=p_to THEN RAISE EXCEPTION 'Choose two different people.'; END IF;
 UPDATE public.leads SET assigned_to=p_to WHERE assigned_to=p_from AND (NOT p_only_open OR status NOT IN ('won','lost','archived'));
 GET DIAGNOSTICS moved=ROW_COUNT;
 IF p_tasks THEN
  UPDATE public.crm_tasks SET assigned_to=p_to WHERE assigned_to=p_from AND completed_at IS NULL;
  GET DIAGNOSTICS tasks=ROW_COUNT;
 END IF;
 RETURN jsonb_build_object('leads',moved,'tasks',tasks);
END $$;

-- Bell counts for the signed-in user.
CREATE OR REPLACE FUNCTION public.crm_my_alerts(p_day_end timestamptz) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object(
  'unread',(SELECT count(*) FROM public.crm_notifications WHERE user_id=auth.uid() AND read_at IS NULL),
  'overdue',(SELECT count(*) FROM public.crm_tasks WHERE assigned_to=auth.uid() AND completed_at IS NULL AND due_at<now()),
  'today',(SELECT count(*) FROM public.crm_tasks WHERE assigned_to=auth.uid() AND completed_at IS NULL AND due_at>=now() AND due_at<p_day_end));
$$;

CREATE OR REPLACE FUNCTION public.crm_stage_rank(p text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE p WHEN 'new' THEN 1 WHEN 'contacted' THEN 2 WHEN 'qualified' THEN 3 WHEN 'proposal' THEN 4 WHEN 'negotiation' THEN 5 WHEN 'won' THEN 6 ELSE 0 END;
$$;

-- Reports for leads received in a period. Only counts what the caller can see.
-- Response time = from the lead arriving to the first status change or note by a team member.
CREATE OR REPLACE FUNCTION public.crm_reports(p_site uuid, p_from timestamptz, p_to timestamptz, p_team uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH members AS (SELECT m.user_id FROM public.crm_team_members m WHERE m.team_id=p_team),
 l AS (
  SELECT x.id,x.site_id,x.type,x.status,x.assigned_to,x.created_at,x.lost_reason,
   (SELECT min(a.created_at) FROM public.crm_lead_activity a WHERE a.lead_id=x.id AND a.actor_id IS NOT NULL AND a.kind IN ('status','note')) AS first_touch,
   greatest(1,public.crm_stage_rank(x.status),coalesce((SELECT max(public.crm_stage_rank(a.detail->>'to')) FROM public.crm_lead_activity a WHERE a.lead_id=x.id AND a.kind='status'),0)) AS reached
  FROM public.leads x
  WHERE x.created_at>=p_from AND x.created_at<p_to AND (p_site IS NULL OR x.site_id=p_site)
   AND (p_team IS NULL OR x.assigned_to IN (SELECT user_id FROM members))
 ), t AS (SELECT l.*, extract(epoch FROM (l.first_touch-l.created_at))/3600.0 AS hours FROM l)
 SELECT jsonb_build_object(
  'summary',(SELECT jsonb_build_object(
    'leads',count(*),'converted',count(*) FILTER (WHERE status='won'),'lost',count(*) FILTER (WHERE status='lost'),
    'open',count(*) FILTER (WHERE status NOT IN ('won','lost','archived')),'responded',count(first_touch),
    'avg_response_hours',round(avg(hours)::numeric,1),'median_response_hours',round((percentile_cont(0.5) WITHIN GROUP (ORDER BY hours))::numeric,1),
    'within_1h',count(*) FILTER (WHERE hours<=1),'within_24h',count(*) FILTER (WHERE hours<=24),
    'no_response',count(*) FILTER (WHERE first_touch IS NULL AND status NOT IN ('won','lost','archived'))) FROM t),
  'funnel',(SELECT jsonb_agg(jsonb_build_object('stage',s.stage,'reached',(SELECT count(*) FROM t WHERE t.reached>=s.rank)) ORDER BY s.rank)
    FROM (VALUES ('new',1),('contacted',2),('qualified',3),('proposal',4),('negotiation',5),('won',6)) s(stage,rank)),
  'lost_reasons',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',q.r,'count',q.n) ORDER BY q.n DESC)
    FROM (SELECT coalesce(nullif(lost_reason,''),'Not recorded') r,count(*) n FROM t WHERE status='lost' GROUP BY 1) q),'[]'::jsonb),
  'sites',coalesce((SELECT jsonb_agg(jsonb_build_object('site_id',s.id,'site_url',s.site_url,'platform',s.platform,
     'leads',(SELECT count(*) FROM t WHERE t.site_id=s.id),
     'forms',(SELECT count(*) FROM t WHERE t.site_id=s.id AND t.type='form'),
     'calls',(SELECT count(*) FROM t WHERE t.site_id=s.id AND t.type='call'),
     'open',(SELECT count(*) FROM t WHERE t.site_id=s.id AND t.status NOT IN ('won','lost','archived')),
     'converted',(SELECT count(*) FROM t WHERE t.site_id=s.id AND t.status='won'),
     'lost',(SELECT count(*) FROM t WHERE t.site_id=s.id AND t.status='lost'),
     'avg_response_hours',(SELECT round(avg(t.hours)::numeric,1) FROM t WHERE t.site_id=s.id)) ORDER BY s.site_url)
    FROM public.site_dashboard s WHERE p_site IS NULL OR s.id=p_site),'[]'::jsonb),
  'people',coalesce((SELECT jsonb_agg(q.j ORDER BY (q.j->>'assigned')::int DESC,q.j->>'name') FROM (
    SELECT jsonb_build_object('user_id',m.id,'name',m.name,'role',m.role,
     'assigned',(SELECT count(*) FROM t WHERE t.assigned_to=m.id),
     'open',(SELECT count(*) FROM t WHERE t.assigned_to=m.id AND t.status NOT IN ('won','lost','archived')),
     'converted',(SELECT count(*) FROM t WHERE t.assigned_to=m.id AND t.status='won'),
     'lost',(SELECT count(*) FROM t WHERE t.assigned_to=m.id AND t.status='lost'),
     'avg_response_hours',(SELECT round(avg(t.hours)::numeric,1) FROM t WHERE t.assigned_to=m.id),
     'tasks_done',(SELECT count(*) FROM public.crm_tasks k WHERE k.assigned_to=m.id AND k.completed_at>=p_from AND k.completed_at<p_to),
     'tasks_overdue',(SELECT count(*) FROM public.crm_tasks k WHERE k.assigned_to=m.id AND k.completed_at IS NULL AND k.due_at<now())) j
    FROM public.crm_team m WHERE m.status='active' AND (p_team IS NULL OR m.id IN (SELECT user_id FROM members))) q
   WHERE p_team IS NOT NULL OR (q.j->>'assigned')::int>0 OR (q.j->>'tasks_done')::int>0 OR (q.j->>'tasks_overdue')::int>0),'[]'::jsonb),
  'teams',coalesce((SELECT jsonb_agg(jsonb_build_object('team_id',tm.id,'name',tm.name,
     'members',(SELECT count(*) FROM public.crm_team_members x WHERE x.team_id=tm.id),
     'leads',(SELECT count(*) FROM t WHERE t.assigned_to IN (SELECT x.user_id FROM public.crm_team_members x WHERE x.team_id=tm.id)),
     'converted',(SELECT count(*) FROM t WHERE t.status='won' AND t.assigned_to IN (SELECT x.user_id FROM public.crm_team_members x WHERE x.team_id=tm.id)),
     'avg_response_hours',(SELECT round(avg(t.hours)::numeric,1) FROM t WHERE t.assigned_to IN (SELECT x.user_id FROM public.crm_team_members x WHERE x.team_id=tm.id))) ORDER BY tm.name)
    FROM public.crm_teams tm WHERE p_team IS NULL OR tm.id=p_team),'[]'::jsonb)
 );
$$;

-- Function permissions: helpers for signed-in staff; trigger functions for nobody.
REVOKE ALL ON FUNCTION public.crm_link_lead(uuid),public.crm_leads_link_contact(),public.crm_contacts_before(),public.crm_teams_guard(),public.crm_tasks_before(),public.crm_tasks_notify(),public.crm_leads_notify() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.crm_i_manage(uuid),public.crm_can_see_contact(uuid),public.crm_contact_duplicates(),public.crm_import_contacts(jsonb),public.crm_transfer_leads(uuid,uuid,boolean,boolean),public.crm_my_alerts(timestamptz),public.crm_reports(uuid,timestamptz,timestamptz,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_i_manage(uuid),public.crm_can_see_contact(uuid),public.crm_contact_duplicates(),public.crm_import_contacts(jsonb),public.crm_transfer_leads(uuid,uuid,boolean,boolean),public.crm_my_alerts(timestamptz),public.crm_reports(uuid,timestamptz,timestamptz,uuid) TO authenticated;

COMMIT;

-- -----------------------------------------------------------------------------
-- Source migration: 20261229_spam_location_customers.sql
-- -----------------------------------------------------------------------------
-- Spam leads, visitor location and the Customers module.
-- Additive only: no column, table or row is removed. The old lead value columns
-- (sites.lead_value, leads.estimated_value) stay in the database; the CRM no longer shows them.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Lead columns: spam flag and the visitor's IP and location
-- ---------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS is_spam boolean NOT NULL DEFAULT false;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS spam_at timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS spam_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS visitor_ip text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geo_country text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geo_country_name text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geo_region text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geo_city text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geo jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='leads_visitor_fields_check' AND conrelid='public.leads'::regclass) THEN
  ALTER TABLE public.leads ADD CONSTRAINT leads_visitor_fields_check CHECK (
   (visitor_ip IS NULL OR length(visitor_ip)<=45) AND (user_agent IS NULL OR length(user_agent)<=500)
   AND (geo_country IS NULL OR geo_country ~ '^[A-Z]{2}$') AND (geo_country_name IS NULL OR length(geo_country_name)<=100)
   AND (geo_region IS NULL OR length(geo_region)<=100) AND (geo_city IS NULL OR length(geo_city)<=100)
   AND jsonb_typeof(geo)='object' AND length(geo::text)<=4000);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_leads_spam_created ON public.leads(is_spam,created_at DESC);

-- Older WordPress leads already carry the visitor IP inside the form data.
UPDATE public.leads SET visitor_ip=data->>'ip_address'
 WHERE visitor_ip IS NULL AND data->>'ip_address' ~ '^[0-9a-fA-F:.]{3,45}$';
UPDATE public.leads SET user_agent=left(data->>'user_agent',500)
 WHERE user_agent IS NULL AND coalesce(data->>'user_agent','')<>'';

-- Only the CRM server records visitor details, and spam marks keep who and when.
CREATE OR REPLACE FUNCTION public.crm_leads_extra() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NOT NULL THEN
  IF TG_OP='INSERT' THEN
   NEW.visitor_ip:=NULL;NEW.user_agent:=NULL;NEW.geo_country:=NULL;NEW.geo_country_name:=NULL;NEW.geo_region:=NULL;NEW.geo_city:=NULL;NEW.geo:='{}'::jsonb;
   NEW.is_spam:=false;
  ELSE
   NEW.visitor_ip:=OLD.visitor_ip;NEW.user_agent:=OLD.user_agent;NEW.geo_country:=OLD.geo_country;NEW.geo_country_name:=OLD.geo_country_name;
   NEW.geo_region:=OLD.geo_region;NEW.geo_city:=OLD.geo_city;NEW.geo:=OLD.geo;
  END IF;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.is_spam THEN NEW.spam_at:=now();NEW.spam_by:=NULL;ELSE NEW.spam_at:=NULL;NEW.spam_by:=NULL;END IF;
 ELSIF NEW.is_spam IS DISTINCT FROM OLD.is_spam THEN
  IF NEW.is_spam THEN NEW.spam_at:=now();NEW.spam_by:=(SELECT p.id FROM public.profiles p WHERE p.id=auth.uid());ELSE NEW.spam_at:=NULL;NEW.spam_by:=NULL;END IF;
 ELSE
  NEW.spam_at:=OLD.spam_at;NEW.spam_by:=OLD.spam_by;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_leads_extra ON public.leads;
CREATE TRIGGER crm_leads_extra BEFORE INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.crm_leads_extra();

-- Lead history learns two new kinds of event.
ALTER TABLE public.crm_lead_activity DROP CONSTRAINT IF EXISTS crm_lead_activity_kind_check;
ALTER TABLE public.crm_lead_activity ADD CONSTRAINT crm_lead_activity_kind_check
 CHECK (kind IN ('created','status','assigned','note','updated','spam','customer'));

CREATE OR REPLACE FUNCTION public.crm_leads_spam_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail)
  VALUES(NEW.id,NEW.site_id,auth.uid(),public.crm_actor_name(),'spam',jsonb_build_object('spam',NEW.is_spam));
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_leads_spam_log ON public.leads;
CREATE TRIGGER crm_leads_spam_log AFTER UPDATE OF is_spam ON public.leads FOR EACH ROW
 WHEN (NEW.is_spam IS DISTINCT FROM OLD.is_spam) EXECUTE FUNCTION public.crm_leads_spam_log();

-- ---------------------------------------------------------------------------
-- 2. Spam stays out of the counts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_unread_leads() RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT count(*)::integer FROM public.leads l WHERE NOT l.is_spam AND l.status NOT IN ('archived','won','lost')
  AND NOT EXISTS(SELECT 1 FROM public.lead_read_receipts r WHERE r.lead_id=l.id AND r.user_id=auth.uid());
$$;

-- The overview leaves spam out. The value fields are still returned only so the screens
-- that are live while this update is reviewed keep working; the new screens never show them.
CREATE OR REPLACE FUNCTION public.crm_overview(p_site uuid, p_from timestamptz, p_to timestamptz) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH l AS (
  SELECT x.*, coalesce(x.estimated_value,s.lead_value,0)::numeric AS value FROM public.leads x
  LEFT JOIN public.site_dashboard s ON s.id=x.site_id
  WHERE NOT x.is_spam AND (p_site IS NULL OR x.site_id=p_site)
 ), r AS (SELECT * FROM l WHERE created_at>=p_from AND created_at<p_to),
 open_l AS (SELECT * FROM l WHERE status NOT IN ('won','lost','archived'))
 SELECT jsonb_build_object(
  'totals',jsonb_build_object(
   'new_leads',(SELECT count(*) FROM r),
   'forms',(SELECT count(*) FROM r WHERE type='form'),
   'calls',(SELECT count(*) FROM r WHERE type='call'),
   'converted',(SELECT count(*) FROM l WHERE status='won' AND status_changed_at>=p_from AND status_changed_at<p_to),
   'lost',(SELECT count(*) FROM l WHERE status='lost' AND status_changed_at>=p_from AND status_changed_at<p_to),
   'open_leads',(SELECT count(*) FROM open_l),
   'unassigned',(SELECT count(*) FROM open_l WHERE assigned_to IS NULL),
   'mine',(SELECT count(*) FROM open_l WHERE assigned_to=auth.uid()),
   'stale_new',(SELECT count(*) FROM l WHERE status='new' AND created_at<now()-interval '1 day'),
   'pipeline_value',(SELECT coalesce(sum(value),0) FROM open_l),
   'range_value',(SELECT coalesce(sum(value),0) FROM r),
   'unread',(SELECT count(*) FROM open_l o WHERE NOT EXISTS(SELECT 1 FROM public.lead_read_receipts rr WHERE rr.lead_id=o.id AND rr.user_id=auth.uid())),
   'spam',(SELECT count(*) FROM public.leads s WHERE s.is_spam AND s.created_at>=p_from AND s.created_at<p_to AND (p_site IS NULL OR s.site_id=p_site)),
   'meetings',(SELECT count(*) FROM public.booking_requests b JOIN public.booking_pages bp ON bp.id=b.page_id
               WHERE b.created_at>=p_from AND b.created_at<p_to AND (p_site IS NULL OR bp.site_id=p_site))
  ),
  'sites',coalesce((SELECT jsonb_agg(jsonb_build_object('site_id',s.id,'site_url',s.site_url,'platform',s.platform,
     'leads',(SELECT count(*) FROM r WHERE r.site_id=s.id),
     'forms',(SELECT count(*) FROM r WHERE r.site_id=s.id AND r.type='form'),
     'calls',(SELECT count(*) FROM r WHERE r.site_id=s.id AND r.type='call'),
     'converted',(SELECT count(*) FROM l WHERE l.site_id=s.id AND l.status='won' AND l.status_changed_at>=p_from AND l.status_changed_at<p_to),
     'open',(SELECT count(*) FROM open_l o WHERE o.site_id=s.id),
     'unassigned',(SELECT count(*) FROM open_l o WHERE o.site_id=s.id AND o.assigned_to IS NULL),
     'value',(SELECT coalesce(sum(value),0) FROM r WHERE r.site_id=s.id)) ORDER BY s.site_url)
   FROM public.site_dashboard s WHERE p_site IS NULL OR s.id=p_site),'[]'::jsonb),
  'team',coalesce((SELECT jsonb_agg(t ORDER BY (t->>'open')::int DESC) FROM (
    SELECT jsonb_build_object('user_id',m.id,'name',m.name,
     'open',(SELECT count(*) FROM open_l o WHERE o.assigned_to=m.id),
     'assigned',(SELECT count(*) FROM r WHERE r.assigned_to=m.id),
     'converted',(SELECT count(*) FROM l WHERE l.assigned_to=m.id AND l.status='won' AND l.status_changed_at>=p_from AND l.status_changed_at<p_to)) t
    FROM public.crm_team m WHERE m.status='active') q
   WHERE (t->>'open')::int>0 OR (t->>'assigned')::int>0 OR (t->>'converted')::int>0),'[]'::jsonb)
 );
$$;

-- The reports function counts the same leads as the Reports page: spam excluded.
DO $$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public.crm_reports(uuid,timestamptz,timestamptz,uuid)'::regprocedure);
 IF position('NOT x.is_spam' IN def)=0 THEN
  IF position('WHERE x.created_at>=p_from' IN def)=0 THEN RAISE EXCEPTION 'crm_reports has an unexpected shape'; END IF;
  EXECUTE replace(def,'WHERE x.created_at>=p_from','WHERE NOT x.is_spam AND x.created_at>=p_from');
 END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Customers and their dated work notes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
 email text CHECK (email IS NULL OR length(email)<=254),
 phone text CHECK (phone IS NULL OR length(phone)<=60),
 platform text NOT NULL DEFAULT 'Direct' CHECK (length(btrim(platform)) BETWEEN 1 AND 60),
 project_name text CHECK (project_name IS NULL OR length(project_name)<=200),
 work_status text NOT NULL DEFAULT 'not_started' CHECK (work_status IN ('not_started','in_progress','in_review','on_hold','completed','cancelled')),
 assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_customers_lead ON public.crm_customers(lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_customers_assigned ON public.crm_customers(assigned_to);
CREATE INDEX IF NOT EXISTS idx_crm_customers_created ON public.crm_customers(created_at DESC);

CREATE TABLE IF NOT EXISTS public.crm_customer_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES public.crm_customers(id) ON DELETE CASCADE,
 note_date date NOT NULL DEFAULT current_date,
 body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
 author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 author_name text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_customer_notes_customer ON public.crm_customer_notes(customer_id,note_date DESC,created_at DESC);

CREATE OR REPLACE FUNCTION public.crm_customers_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 NEW.name:=btrim(NEW.name);NEW.platform:=btrim(NEW.platform);
 NEW.email:=lower(nullif(btrim(NEW.email),''));NEW.phone:=nullif(btrim(NEW.phone),'');NEW.project_name:=nullif(btrim(NEW.project_name),'');
 IF TG_OP='INSERT' THEN
  NEW.created_by:=coalesce(auth.uid(),NEW.created_by);NEW.created_at:=now();
 ELSE
  NEW.created_by:=OLD.created_by;NEW.created_at:=OLD.created_at;
 END IF;
 NEW.updated_at:=now();
 IF NEW.assigned_to IS NOT NULL AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to)
  AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.assigned_to AND status='active' AND role<>'user') THEN
  RAISE EXCEPTION 'Customers can only be assigned to an active team member.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_customers_before ON public.crm_customers;
CREATE TRIGGER crm_customers_before BEFORE INSERT OR UPDATE ON public.crm_customers FOR EACH ROW EXECUTE FUNCTION public.crm_customers_before();

-- Converting a lead is recorded in the lead's history.
CREATE OR REPLACE FUNCTION public.crm_customers_after() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.lead_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.lead_id IS DISTINCT FROM OLD.lead_id) THEN
  INSERT INTO public.crm_lead_activity(lead_id,site_id,actor_id,actor_name,kind,detail)
   SELECT l.id,l.site_id,auth.uid(),public.crm_actor_name(),'customer',jsonb_build_object('customer_id',NEW.id,'name',NEW.name)
   FROM public.leads l WHERE l.id=NEW.lead_id;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS crm_customers_after ON public.crm_customers;
CREATE TRIGGER crm_customers_after AFTER INSERT OR UPDATE OF lead_id ON public.crm_customers FOR EACH ROW EXECUTE FUNCTION public.crm_customers_after();

CREATE OR REPLACE FUNCTION public.crm_customer_notes_before() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 NEW.body:=btrim(NEW.body);
 IF TG_OP='INSERT' THEN
  NEW.author_id:=coalesce(auth.uid(),NEW.author_id);NEW.author_name:=public.crm_actor_name();NEW.created_at:=now();
 ELSE
  NEW.author_id:=OLD.author_id;NEW.author_name:=OLD.author_name;NEW.created_at:=OLD.created_at;NEW.customer_id:=OLD.customer_id;
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_customer_notes_before ON public.crm_customer_notes;
CREATE TRIGGER crm_customer_notes_before BEFORE INSERT OR UPDATE ON public.crm_customer_notes FOR EACH ROW EXECUTE FUNCTION public.crm_customer_notes_before();

-- Who sees a customer follows their lead access: everyone (scope all), or only their own
-- (assigned to them or added by them), plus the people of the teams they manage.
CREATE OR REPLACE FUNCTION public.crm_can_see_customer(p_assigned uuid, p_created uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.crm_can('customers','view') AND coalesce((
  SELECT p.is_super_admin
   OR coalesce(p.permissions->'leads'->>'scope','all')='all'
   OR p_assigned=p.id OR p_created=p.id
   OR (p.permissions->'leads'->>'scope'='team' AND public.crm_i_manage(p_assigned))
  FROM public.profiles p WHERE p.id=auth.uid()),false);
$$;
REVOKE ALL ON FUNCTION public.crm_can_see_customer(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_can_see_customer(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.crm_leads_extra(),public.crm_leads_spam_log(),public.crm_customers_before(),public.crm_customers_after(),public.crm_customer_notes_before() FROM PUBLIC,anon,authenticated;

ALTER TABLE public.crm_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_customer_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_customers,public.crm_customer_notes FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.crm_customers,public.crm_customer_notes TO authenticated;
GRANT ALL ON public.crm_customers,public.crm_customer_notes TO service_role;

DROP POLICY IF EXISTS crm_customers_read ON public.crm_customers;
DROP POLICY IF EXISTS crm_customers_add ON public.crm_customers;
DROP POLICY IF EXISTS crm_customers_edit ON public.crm_customers;
DROP POLICY IF EXISTS crm_customers_remove ON public.crm_customers;
CREATE POLICY crm_customers_read ON public.crm_customers FOR SELECT TO authenticated USING(public.crm_can_see_customer(assigned_to,created_by));
CREATE POLICY crm_customers_add ON public.crm_customers FOR INSERT TO authenticated WITH CHECK(public.crm_can('customers','create')
 AND (lead_id IS NULL OR EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id)));
CREATE POLICY crm_customers_edit ON public.crm_customers FOR UPDATE TO authenticated
 USING(public.crm_can('customers','edit') AND public.crm_can_see_customer(assigned_to,created_by))
 WITH CHECK(public.crm_can('customers','edit') AND (lead_id IS NULL OR EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id)));
CREATE POLICY crm_customers_remove ON public.crm_customers FOR DELETE TO authenticated
 USING(public.crm_can('customers','delete') AND public.crm_can_see_customer(assigned_to,created_by));

DROP POLICY IF EXISTS crm_customer_notes_read ON public.crm_customer_notes;
DROP POLICY IF EXISTS crm_customer_notes_add ON public.crm_customer_notes;
DROP POLICY IF EXISTS crm_customer_notes_edit ON public.crm_customer_notes;
DROP POLICY IF EXISTS crm_customer_notes_remove ON public.crm_customer_notes;
CREATE POLICY crm_customer_notes_read ON public.crm_customer_notes FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.crm_customers c WHERE c.id=customer_id));
CREATE POLICY crm_customer_notes_add ON public.crm_customer_notes FOR INSERT TO authenticated
 WITH CHECK(public.crm_can('customers','edit') AND EXISTS(SELECT 1 FROM public.crm_customers c WHERE c.id=customer_id));
CREATE POLICY crm_customer_notes_edit ON public.crm_customer_notes FOR UPDATE TO authenticated
 USING(public.crm_can('customers','edit') AND (author_id=auth.uid() OR public.crm_is_super_admin()) AND EXISTS(SELECT 1 FROM public.crm_customers c WHERE c.id=customer_id))
 WITH CHECK(public.crm_can('customers','edit'));
CREATE POLICY crm_customer_notes_remove ON public.crm_customer_notes FOR DELETE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.crm_customers c WHERE c.id=customer_id) AND (
  (public.crm_can('customers','edit') AND author_id=auth.uid()) OR public.crm_can('customers','delete')));

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['crm_customers','crm_customer_notes'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS secure_require_mfa ON public.%I',t);
  EXECUTE format('CREATE POLICY secure_require_mfa ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select auth.jwt()->>''aal'') = ''aal2'') WITH CHECK ((select auth.jwt()->>''aal'') = ''aal2'')',t);
 END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Permissions: a new Customers module. Admins get it in full; everyone else
--    gets it only when someone switches it on for them.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_full_permissions() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT '{"sites":"all","leads":{"scope":"all","unassigned":true,"tags":[]},"modules":{"overview":["view"],"leads":["view","create","edit","delete","assign","export"],"customers":["view","create","edit","delete"],"meetings":["view","manage"],"websites":["view","manage"],"users":["view","manage"],"social":["access"],"activity":["view"]}}'::jsonb;
$$;
UPDATE public.profiles SET permissions=jsonb_set(coalesce(permissions,'{}'::jsonb),'{modules,customers}','["view","create","edit","delete"]'::jsonb,true)
 WHERE role='admin' AND jsonb_typeof(permissions->'modules')='object' AND NOT (permissions->'modules' ? 'customers');

COMMIT;

-- -----------------------------------------------------------------------------
-- Source migration: 20261104_social_posting.sql
-- -----------------------------------------------------------------------------
-- Social Posting module: database tables + media storage bucket.
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> Run. Run it once. It only CREATES new things; it does not change or
-- read any existing CRM table.
--
-- WHY a separate "social" schema: every Social Posting table lives in its own
-- namespace, so names like "User" or "Post" can never clash with CRM tables.
-- The schema is NOT exposed through Supabase's public API (only the server
-- reaches it, through SOCIAL_DATABASE_URL), so browsers can't read it directly.

begin;

create schema if not exists social;
set local search_path to social;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'X');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('CONNECTED', 'NEEDS_RECONNECT');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'REJECTED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'PARTIALLY_PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "TargetStatus" AS ENUM ('WAITING', 'QUEUED', 'PUBLISHING', 'RETRY_WAIT', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'EDITOR',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "crmUserId" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "editorsCanPublish" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandMember" (
    "userId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,

    CONSTRAINT "BrandMember_pkey" PRIMARY KEY ("userId","brandId")
);

-- CreateTable
CREATE TABLE "SocialAccount" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "accountType" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "status" "AccountStatus" NOT NULL DEFAULT 'CONNECTED',
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "accessTokenEnc" TEXT NOT NULL,
    "refreshTokenEnc" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "meta" JSONB NOT NULL DEFAULT '{}',
    "lastError" TEXT,
    "lastPublishAt" TIMESTAMP(3),
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostingSlot" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "time" TEXT NOT NULL,

    CONSTRAINT "PostingSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSec" DOUBLE PRECISION,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "authorId" TEXT,
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "text" TEXT NOT NULL DEFAULT '',
    "platformText" JSONB NOT NULL DEFAULT '{}',
    "firstComment" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "rejectionComment" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostMedia" (
    "postId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PostMedia_pkey" PRIMARY KEY ("postId","mediaId")
);

-- CreateTable
CREATE TABLE "PostTarget" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "status" "TargetStatus" NOT NULL DEFAULT 'WAITING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "platformPostId" TEXT,
    "permalink" TEXT,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "firstCommentError" TEXT,
    "platformState" JSONB,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "brandId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "appName" TEXT NOT NULL DEFAULT 'Social Posting',
    "defaultTimezone" TEXT NOT NULL DEFAULT 'UTC',
    "managersCanCreateBrands" BOOLEAN NOT NULL DEFAULT false,
    "privacyPolicy" TEXT NOT NULL DEFAULT '',
    "termsOfService" TEXT NOT NULL DEFAULT '',
    "dataDeletion" TEXT NOT NULL DEFAULT '',
    "cronSecret" TEXT,
    "lastTickAt" TIMESTAMP(3),

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthState" (
    "state" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "codeVerifier" TEXT,
    "mode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthState_pkey" PRIMARY KEY ("state")
);

-- CreateTable
CREATE TABLE "PendingConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "payloadEnc" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeletionRequest" (
    "id" TEXT NOT NULL,
    "confirmationCode" TEXT NOT NULL,
    "platformUserId" TEXT NOT NULL,
    "deletedAccounts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_crmUserId_key" ON "User"("crmUserId");

-- CreateIndex
CREATE INDEX "BrandMember_brandId_idx" ON "BrandMember"("brandId");

-- CreateIndex
CREATE INDEX "SocialAccount_brandId_idx" ON "SocialAccount"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAccount_brandId_platform_externalId_key" ON "SocialAccount"("brandId", "platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "PostingSlot_accountId_dayOfWeek_time_key" ON "PostingSlot"("accountId", "dayOfWeek", "time");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");

-- CreateIndex
CREATE INDEX "MediaAsset_brandId_createdAt_idx" ON "MediaAsset"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "Post_brandId_status_idx" ON "Post"("brandId", "status");

-- CreateIndex
CREATE INDEX "Post_status_scheduledAt_idx" ON "Post"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "PostTarget_status_nextAttemptAt_idx" ON "PostTarget"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "PostTarget_postId_accountId_key" ON "PostTarget"("postId", "accountId");

-- CreateIndex
CREATE INDEX "Notification_userId_read_createdAt_idx" ON "Notification"("userId", "read", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_brandId_createdAt_idx" ON "ActivityLog"("brandId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeletionRequest_confirmationCode_key" ON "DeletionRequest"("confirmationCode");

-- AddForeignKey
ALTER TABLE "BrandMember" ADD CONSTRAINT "BrandMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandMember" ADD CONSTRAINT "BrandMember_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostingSlot" ADD CONSTRAINT "PostingSlot_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostTarget" ADD CONSTRAINT "PostTarget_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostTarget" ADD CONSTRAINT "PostTarget_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Nobody but the server (database owner) may use this schema.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema social from anon, authenticated';
  end if;
end $$;

-- Public bucket for post images/videos (Instagram and Facebook download media
-- from a public URL). File names are random and unguessable. 50 MB per file
-- matches Supabase's free-plan upload limit.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('social-media', 'social-media', true, 52428800, array['image/jpeg', 'image/png', 'video/mp4'])
    on conflict (id) do nothing;
  end if;
end $$;

commit;

-- -----------------------------------------------------------------------------
-- Source migration: 20261105_social_posting_v2.sql
-- -----------------------------------------------------------------------------
-- Social Posting v2: Pinterest + client connect links.
-- You do NOT need to run this: the app applies it automatically the first time
-- Social Posting is opened after the update. It is kept here for the record.
-- Safe to run more than once.

ALTER TYPE social."Platform" ADD VALUE IF NOT EXISTS 'PINTEREST';

ALTER TABLE social."OAuthState" ADD COLUMN IF NOT EXISTS "inviteId" TEXT;

ALTER TABLE social."OAuthState" ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE social."PendingConnection" ADD COLUMN IF NOT EXISTS "inviteId" TEXT;

ALTER TABLE social."PendingConnection" ALTER COLUMN "userId" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS social."ConnectInvite" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConnectInvite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConnectInvite_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES social."Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE
  );

CREATE UNIQUE INDEX IF NOT EXISTS "ConnectInvite_tokenHash_key" ON social."ConnectInvite"("tokenHash");

CREATE INDEX IF NOT EXISTS "ConnectInvite_brandId_idx" ON social."ConnectInvite"("brandId");

ALTER TABLE social."AppSettings" ADD COLUMN IF NOT EXISTS "lastCronAt" TIMESTAMP(3);

-- -----------------------------------------------------------------------------
-- Source migration: 20261230_attendance_clock.sql
-- -----------------------------------------------------------------------------
-- Seller clock-in/out and attendance history. Safe to run more than once.
BEGIN;

CREATE TABLE IF NOT EXISTS public.crm_attendance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 user_name text NOT NULL,
 user_email text NOT NULL,
 clock_in_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 clock_out_at timestamptz,
 CONSTRAINT crm_attendance_clock_order CHECK (clock_out_at IS NULL OR clock_out_at > clock_in_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS crm_attendance_one_open_per_user
 ON public.crm_attendance(user_id) WHERE clock_out_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_attendance_clock_in_idx
 ON public.crm_attendance(clock_in_at DESC);

ALTER TABLE public.crm_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_attendance_read ON public.crm_attendance;
CREATE POLICY crm_attendance_read ON public.crm_attendance FOR SELECT TO authenticated
 USING ((SELECT auth.jwt()->>'aal')='aal2' AND
  (user_id=auth.uid() OR public.crm_can('attendance','manage')));

REVOKE ALL ON TABLE public.crm_attendance FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.crm_attendance TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.crm_full_permissions()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT '{"sites":"all","leads":{"scope":"all","unassigned":true,"tags":[]},"modules":{"overview":["view"],"leads":["view","create","edit","delete","assign","export"],"meetings":["view","manage"],"websites":["view","manage"],"users":["view","manage"],"social":["access"],"activity":["view"],"attendance":["view","manage"]}}'::jsonb;
$$;
REVOKE ALL ON FUNCTION public.crm_full_permissions() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_full_permissions() TO service_role;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.crm_schema_versions WHERE version='20261230_attendance_clock_access') THEN
  UPDATE public.profiles
   SET permissions=jsonb_set(
    coalesce(permissions,'{}'::jsonb),
    '{modules}',
    CASE WHEN jsonb_typeof(permissions->'modules')='object' THEN permissions->'modules' ELSE '{}'::jsonb END ||
     jsonb_build_object('attendance',CASE WHEN role IN ('admin','manager') THEN '["view","manage"]'::jsonb ELSE '["view"]'::jsonb END),
    true)
   WHERE role IN ('admin','manager','sales');
  INSERT INTO public.crm_schema_versions(version) VALUES('20261230_attendance_clock_access');
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.crm_clock_in(p_user_id uuid)
RETURNS public.crm_attendance
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entry public.crm_attendance%ROWTYPE;
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.profiles p WHERE p.id=p_user_id AND p.status='active' AND p.role<>'user'
   AND (p.is_super_admin OR coalesce(p.permissions->'modules'->'attendance' ? 'view',false))
 ) THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Attendance access required.';
 END IF;

 INSERT INTO public.crm_attendance(user_id,user_name,user_email)
 SELECT p.id,coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1)),p.email
 FROM public.profiles p WHERE p.id=p_user_id
 RETURNING * INTO entry;
 RETURN entry;
END $$;

CREATE OR REPLACE FUNCTION public.crm_clock_out(p_user_id uuid)
RETURNS public.crm_attendance
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entry public.crm_attendance%ROWTYPE;
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.profiles p WHERE p.id=p_user_id AND p.status='active' AND p.role<>'user'
   AND (p.is_super_admin OR coalesce(p.permissions->'modules'->'attendance' ? 'view',false))
 ) THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Attendance access required.';
 END IF;

 UPDATE public.crm_attendance SET clock_out_at=clock_timestamp()
  WHERE id=(SELECT a.id FROM public.crm_attendance a
   WHERE a.user_id=p_user_id AND a.clock_out_at IS NULL
   ORDER BY a.clock_in_at DESC LIMIT 1)
  RETURNING * INTO entry;
 IF NOT FOUND THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='No active clock-in found.';
 END IF;
 RETURN entry;
END $$;

REVOKE ALL ON FUNCTION public.crm_clock_in(uuid),public.crm_clock_out(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_clock_in(uuid),public.crm_clock_out(uuid) TO service_role;

COMMIT;
