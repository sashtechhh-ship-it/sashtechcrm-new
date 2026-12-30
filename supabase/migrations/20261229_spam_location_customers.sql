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
