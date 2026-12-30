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
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE is_super_admin) THEN
  RAISE NOTICE 'No Super Admin yet: sign in once with the Super Admin email, then run this migration again.';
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
