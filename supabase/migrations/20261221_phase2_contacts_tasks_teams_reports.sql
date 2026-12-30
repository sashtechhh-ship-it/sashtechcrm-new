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
