-- Seller clock-in/out and attendance history.
-- Run once after the Phase 1 access migration. Safe to run more than once.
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

-- Keep existing grants while making future full-access users aware of Attendance.
CREATE OR REPLACE FUNCTION public.crm_full_permissions()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT '{"sites":"all","leads":{"scope":"all","unassigned":true,"tags":[]},"modules":{"overview":["view"],"leads":["view","create","edit","delete","assign","export"],"meetings":["view","manage"],"websites":["view","manage"],"users":["view","manage"],"social":["access"],"activity":["view"],"attendance":["view","manage"]}}'::jsonb;
$$;
REVOKE ALL ON FUNCTION public.crm_full_permissions() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_full_permissions() TO service_role;

-- Apply the new defaults once without overwriting later admin customizations.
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
